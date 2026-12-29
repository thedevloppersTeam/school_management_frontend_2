/**
 * lib/session/canal.ts : effet d'un message reçu d'un autre onglet.
 */
import { describe, it, expect } from 'vitest'
import { appliquerMessage, estMessageCanal, type EtatOnglet } from '@/lib/session/canal'

const T0 = 1_800_000_000_000
const MIN = 60_000

const actif: EtatOnglet = { userId: 'compte-a', dernierSignalOk: T0, verrou: 'aucun' }
const enVerification: EtatOnglet = { ...actif, verrou: 'verification' }
const expire: EtatOnglet = { ...actif, verrou: 'expiree' }

describe('signal-ok', () => {
  it("même compte : l'échéance est recalée sur le signal le plus récent", () => {
    const r = appliquerMessage(actif, { type: 'signal-ok', userId: 'compte-a', at: T0 + 10 * MIN }, T0 + 10 * MIN)
    expect(r.etat.dernierSignalOk).toBe(T0 + 10 * MIN)
    expect(r.reaction.type).toBe('aucune')
  })
  it("un signal plus ancien ne recule pas l'échéance", () => {
    const r = appliquerMessage(
      { ...actif, dernierSignalOk: T0 + 10 * MIN },
      { type: 'signal-ok', userId: 'compte-a', at: T0 },
      T0 + 10 * MIN,
    )
    expect(r.etat.dernierSignalOk).toBe(T0 + 10 * MIN)
  })
  it('autre compte : effacer', () => {
    const r = appliquerMessage(actif, { type: 'signal-ok', userId: 'compte-b', at: T0 }, T0)
    expect(r.reaction.type).toBe('effacer')
  })
  it('en vérification, un signal récent du même compte déverrouille', () => {
    const r = appliquerMessage(enVerification, { type: 'signal-ok', userId: 'compte-a', at: T0 + 20 * MIN }, T0 + 31 * MIN)
    expect(r.etat.verrou).toBe('aucun')
  })
})

describe('connexion', () => {
  it('même compte : déverrouille un onglet expiré', () => {
    const r = appliquerMessage(expire, { type: 'connexion', userId: 'compte-a' }, T0 + 40 * MIN)
    expect(r.etat.verrou).toBe('aucun')
    expect(r.etat.dernierSignalOk).toBe(T0 + 40 * MIN)
    expect(r.reaction.type).toBe('aucune')
  })
  it('autre compte : effacer', () => {
    expect(appliquerMessage(expire, { type: 'connexion', userId: 'compte-b' }, T0).reaction.type).toBe('effacer')
    expect(appliquerMessage(actif, { type: 'connexion', userId: 'compte-b' }, T0).reaction.type).toBe('effacer')
  })
})

describe('expiree et deconnexion', () => {
  it('verrouillent un onglet actif ou en vérification', () => {
    expect(appliquerMessage(actif, { type: 'expiree' }, T0).etat.verrou).toBe('expiree')
    expect(appliquerMessage(enVerification, { type: 'deconnexion' }, T0).etat.verrou).toBe('expiree')
  })
})

describe('demande-etat et etat', () => {
  it('un onglet actif répond avec son dernier signal', () => {
    const r = appliquerMessage({ ...actif, dernierSignalOk: T0 + 20 * MIN }, { type: 'demande-etat' }, T0 + 31 * MIN)
    expect(r.reaction).toEqual({
      type: 'repondre',
      message: { type: 'etat', userId: 'compte-a', dernierSignalOk: T0 + 20 * MIN },
    })
  })
  it('un onglet verrouillé ne répond pas', () => {
    expect(appliquerMessage(enVerification, { type: 'demande-etat' }, T0).reaction.type).toBe('aucune')
    expect(appliquerMessage(expire, { type: 'demande-etat' }, T0).reaction.type).toBe('aucune')
  })
  it('réponse du même compte avec un signal de moins de 30 minutes : déverrouille', () => {
    const r = appliquerMessage(
      enVerification,
      { type: 'etat', userId: 'compte-a', dernierSignalOk: T0 + 20 * MIN },
      T0 + 31 * MIN,
    )
    expect(r.etat.verrou).toBe('aucun')
    expect(r.etat.dernierSignalOk).toBe(T0 + 20 * MIN)
  })
  it('réponse avec un signal de 30 minutes ou plus : reste en vérification', () => {
    const r = appliquerMessage(enVerification, { type: 'etat', userId: 'compte-a', dernierSignalOk: T0 }, T0 + 31 * MIN)
    expect(r.etat.verrou).toBe('verification')
  })
  it("réponse d'un autre compte : effacer", () => {
    const r = appliquerMessage(enVerification, { type: 'etat', userId: 'compte-b', dernierSignalOk: T0 }, T0)
    expect(r.reaction.type).toBe('effacer')
  })
})

describe('estMessageCanal', () => {
  it('accepte les messages connus, refuse le reste', () => {
    expect(estMessageCanal({ type: 'expiree' })).toBe(true)
    expect(estMessageCanal({ type: 'signal-ok', userId: 'a', at: 1 })).toBe(true)
    expect(estMessageCanal({ type: 'signal-ok', userId: 'a' })).toBe(false)
    expect(estMessageCanal({ type: 'inconnu' })).toBe(false)
    expect(estMessageCanal(null)).toBe(false)
    expect(estMessageCanal('expiree')).toBe(false)
  })
})
