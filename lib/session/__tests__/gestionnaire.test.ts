/**
 * lib/session/gestionnaire.ts : un onglet, son horloge, son canal.
 *
 * Les dépendances du navigateur sont remplacées : horloge et minuteries de
 * vitest, canal en mémoire (livraison en microtâche, un onglet « endormi » ne
 * reçoit rien), lecture de /me et fermeture de session simulées.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  creerGestionnaireDeSession,
  ouvrirCanalNavigateur,
  type Canal,
  type Dependances,
} from '@/lib/session/gestionnaire'
import type { LectureMoi } from '@/lib/data/auth-data'

const T0 = Date.UTC(2026, 11, 28, 8, 0, 0)
const MIN = 60_000

function compte(id: string): LectureMoi {
  return {
    statut: 'connecte',
    compte: { id, firstname: 'Prénom', lastname: 'Fictif', username: `${id}.test`, type: 'ADMIN', isActive: true },
  }
}

/** Canal en mémoire : chaque onglet reçoit les messages des autres, pas les siens. */
function creerBus() {
  const abonnes = new Map<symbol, { recevoir: (m: unknown) => void; endormi: boolean }>()
  return {
    ouvrir(recevoir: (m: unknown) => void, cle = Symbol('onglet')): Canal {
      abonnes.set(cle, { recevoir, endormi: false })
      return {
        publier(m) {
          for (const [autre, a] of abonnes) {
            if (autre !== cle && !a.endormi) queueMicrotask(() => a.recevoir(m))
          }
        },
        fermer() {
          abonnes.delete(cle)
        },
      }
    },
    endormir(cle: symbol, oui: boolean) {
      const a = abonnes.get(cle)
      if (a) a.endormi = oui
    },
  }
}

type Bus = ReturnType<typeof creerBus>

function onglet(userId: string, bus: Bus | null, lecture: () => Promise<LectureMoi> = async () => compte(userId)) {
  const cle = Symbol(userId)
  const espions = {
    lireMoi: vi.fn(lecture),
    fermerSessionServeur: vi.fn(async () => {}),
    quitter: vi.fn<(vers: string) => void>(),
  }
  const d: Dependances = {
    maintenant: () => Date.now(),
    planifier: (fn, ms) => setTimeout(fn, ms),
    annuler: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    ouvrirCanal: (recevoir) => (bus ? bus.ouvrir(recevoir, cle) : null),
    lireMoi: espions.lireMoi,
    fermerSessionServeur: espions.fermerSessionServeur,
    quitter: espions.quitter,
    accueil: '/admin/dashboard',
  }
  const g = creerGestionnaireDeSession(userId, d)
  return { g, cle, ...espions }
}

/** Laisse passer les microtâches (canal, promesses de lireMoi). */
async function vider() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

async function avancer(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await vider()
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(T0)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('activité et signal', () => {
  it('sans activité : aucun signal en 27 minutes', async () => {
    const a = onglet('compte-a', null)
    await avancer(27 * MIN)
    expect(a.lireMoi).not.toHaveBeenCalled()
    expect(a.g.instantane().phase).toBe('active')
  })

  it('deux activités à moins de 5 minutes : un seul signal', async () => {
    const a = onglet('compte-a', null)
    await avancer(6 * MIN)
    a.g.notifierActivite()
    await avancer(MIN)
    a.g.notifierActivite()
    await vider()
    expect(a.lireMoi).toHaveBeenCalledTimes(1)
  })

  it('clic 4 minutes après le signal, puis 26 minutes de lecture : la session reste ouverte (signal différé)', async () => {
    const a = onglet('compte-a', null)
    await avancer(4 * MIN)
    a.g.notifierActivite()
    await vider()
    expect(a.lireMoi).not.toHaveBeenCalled()
    await avancer(MIN)
    expect(a.lireMoi).toHaveBeenCalledTimes(1)
    await avancer(25 * MIN)
    expect(a.g.instantane().phase).toBe('active')
    expect(a.lireMoi).toHaveBeenCalledTimes(1)
  })

  it("retour sur l'onglet sans activité : /me relu, échéance inchangée", async () => {
    const a = onglet('compte-a', null)
    await avancer(20 * MIN)
    const avant = a.g.instantane().echeance
    await a.g.surRetourVisible()
    await vider()
    expect(a.lireMoi).toHaveBeenCalledTimes(1)
    expect(a.g.instantane().echeance).toBe(avant)
  })

  it("avertissement à 28 minutes, « Rester connecté » le ferme", async () => {
    const a = onglet('compte-a', null)
    await avancer(28 * MIN)
    expect(a.g.instantane().phase).toBe('avertissement')
    await a.g.resterConnecte()
    await vider()
    expect(a.lireMoi).toHaveBeenCalledTimes(1)
    expect(a.g.instantane().phase).toBe('active')
  })
})

describe('401 et coupure réseau', () => {
  it('signal en 401 : verrouillé, sans appel à la déconnexion', async () => {
    const a = onglet('compte-a', null, async () => ({ statut: 'expiree' }))
    await avancer(6 * MIN)
    a.g.notifierActivite()
    await vider()
    expect(a.g.instantane().phase).toBe('expiree')
    expect(a.fermerSessionServeur).not.toHaveBeenCalled()
  })

  it('signal injoignable : la page reste ouverte, le réseau est signalé', async () => {
    const a = onglet('compte-a', null, async () => ({ statut: 'injoignable' }))
    await avancer(6 * MIN)
    a.g.notifierActivite()
    await vider()
    expect(a.g.instantane().phase).toBe('active')
    expect(a.g.instantane().reseauIndisponible).toBe(true)
  })

  it('plusieurs 401 en même temps : un seul verrouillage, un seul message', async () => {
    const bus = creerBus()
    const a = onglet('compte-a', bus)
    const b = onglet('compte-a', bus)
    const recus: unknown[] = []
    bus.ouvrir((m) => recus.push(m))
    a.g.signalerExpiration()
    a.g.signalerExpiration()
    a.g.signalerExpiration()
    await vider()
    expect(a.g.instantane().phase).toBe('expiree')
    expect(b.g.instantane().phase).toBe('expiree')
    expect(recus.filter((m) => (m as { type: string }).type === 'expiree')).toHaveLength(1)
  })
})

describe("onglet endormi (expiration calculée localement)", () => {
  it("sans réponse d'un autre onglet : masqué tout de suite, déconnexion après 1 seconde", async () => {
    const bus = creerBus()
    const a = onglet('compte-a', bus)
    await avancer(30 * MIN)
    expect(a.g.instantane().phase).toBe('verification')
    expect(a.fermerSessionServeur).not.toHaveBeenCalled()
    await avancer(1000)
    expect(a.g.instantane().phase).toBe('expiree')
    expect(a.fermerSessionServeur).toHaveBeenCalledTimes(1)
  })

  it("un onglet du même compte a un signal de moins de 30 minutes : déverrouillé, pas de déconnexion", async () => {
    const bus = creerBus()
    const a = onglet('compte-a', bus)
    const b = onglet('compte-a', bus)
    bus.endormir(a.cle, true)
    await avancer(20 * MIN)
    b.g.notifierActivite()
    await vider()
    expect(b.lireMoi).toHaveBeenCalledTimes(1)
    bus.endormir(a.cle, false)
    await avancer(10 * MIN)
    expect(a.g.instantane().phase).toBe('active')
    await avancer(2000)
    expect(a.fermerSessionServeur).not.toHaveBeenCalled()
    expect(a.g.instantane().phase).toBe('active')
  })

  it("activité au réveil après l'échéance : aucun signal, vérification d'abord", async () => {
    const a = onglet('compte-a', null)
    vi.setSystemTime(T0 + 3 * 60 * MIN)
    a.g.notifierActivite()
    await vider()
    expect(a.lireMoi).not.toHaveBeenCalled()
    expect(a.g.instantane().phase).toBe('verification')
  })
})

describe('sans BroadcastChannel', () => {
  it("l'onglet fonctionne seul : expiration, déconnexion, aucune erreur", async () => {
    const a = onglet('compte-a', null)
    await avancer(30 * MIN + 1000)
    expect(a.g.instantane().phase).toBe('expiree')
    expect(a.fermerSessionServeur).toHaveBeenCalledTimes(1)
    expect(() => a.g.signalerExpiration()).not.toThrow()
  })

  it("ouvrirCanalNavigateur rend null quand BroadcastChannel n'existe pas", () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    try {
      expect(ouvrirCanalNavigateur(() => {})).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('changement de compte', () => {
  it('le signal rend un autre compte : la saisie est effacée (sortie volontaire)', async () => {
    const a = onglet('compte-a', null, async () => compte('compte-b'))
    await avancer(6 * MIN)
    a.g.notifierActivite()
    await vider()
    expect(a.quitter).toHaveBeenCalledWith('/admin/dashboard')
    expect(a.g.sortieVolontaire()).toBe(true)
  })

  it("retour sur l'onglet : /me est relu", async () => {
    const a = onglet('compte-a', null, async () => compte('compte-b'))
    await a.g.surRetourVisible()
    await vider()
    expect(a.lireMoi).toHaveBeenCalledTimes(1)
    expect(a.quitter).toHaveBeenCalled()
  })

  it("connexion d'un autre compte dans un autre onglet : effacé", async () => {
    const bus = creerBus()
    const a = onglet('compte-a', bus)
    const b = onglet('compte-a', bus)
    b.g.annoncer({ type: 'connexion', userId: 'compte-b' })
    await vider()
    expect(a.quitter).toHaveBeenCalledWith('/admin/dashboard')
  })
})

describe('reconnexion', () => {
  it("même compte : déverrouillé et les autres onglets aussi", async () => {
    const bus = creerBus()
    const a = onglet('compte-a', bus)
    const b = onglet('compte-a', bus)
    a.g.signalerExpiration()
    await vider()
    expect(b.g.instantane().phase).toBe('expiree')
    expect(a.g.reconnecte('compte-a', '/admin/dashboard')).toBe('restituer')
    await vider()
    expect(a.g.instantane().phase).toBe('active')
    expect(b.g.instantane().phase).toBe('active')
    expect(a.quitter).not.toHaveBeenCalled()
  })

  it('autre compte : effacé, vers l’accueil de son rôle', async () => {
    const a = onglet('compte-a', null)
    a.g.signalerExpiration()
    expect(a.g.reconnecte('compte-b', '/teacher/dashboard')).toBe('effacer')
    expect(a.quitter).toHaveBeenCalledWith('/teacher/dashboard')
    expect(a.g.sortieVolontaire()).toBe(true)
  })
})
