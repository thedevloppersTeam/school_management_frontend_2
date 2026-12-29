/**
 * lib/client-fetch.ts avec la garde de session montée : un 401 d'une route
 * métier verrouille l'onglet au lieu de quitter la page, et la saisie reste en
 * mémoire. Données fictives.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, clientFetch } from '@/lib/client-fetch'
import { arreterSession, demarrerSession, type Dependances } from '@/lib/session/gestionnaire'

afterEach(() => {
  vi.unstubAllGlobals()
})

function dependances(fermerSessionServeur = vi.fn(async () => {})): Dependances {
  return {
    maintenant: () => Date.now(),
    planifier: (fn, ms) => setTimeout(fn, ms),
    annuler: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
    ouvrirCanal: () => null,
    lireMoi: async () => ({ statut: 'injoignable' }),
    fermerSessionServeur,
    quitter: vi.fn(),
    accueil: '/admin/dashboard',
  }
}

describe('clientFetch — 401 sous la garde de session', () => {
  it('trois 401 simultanés : un seul verrouillage, aucune déconnexion, aucun changement de page', async () => {
    const location = { pathname: '/admin/notes', href: 'http://front.test/admin/notes' }
    vi.stubGlobal('window', { location })
    const fetch = vi.fn(async () =>
      new Response(JSON.stringify({ message: 'Non authentifié' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetch)
    const g = demarrerSession('compte-a', dependances())
    try {
      const resultats = await Promise.allSettled([
        clientFetch('/api/grades/bulk-create', { method: 'POST' }),
        clientFetch('/api/grades/update/note-1', { method: 'POST' }),
        clientFetch('/api/grades/delete/note-2', { method: 'POST' }),
      ])
      await new Promise((r) => setTimeout(r, 0))
      for (const r of resultats) {
        expect(r.status).toBe('rejected')
        expect((r as PromiseRejectedResult).reason).toBeInstanceOf(ApiError)
        expect(((r as PromiseRejectedResult).reason as ApiError).status).toBe(401)
      }
      expect(g.instantane().phase).toBe('expiree')
      expect(fetch).toHaveBeenCalledTimes(3)
      expect(location.href).toBe('http://front.test/admin/notes')
    } finally {
      arreterSession(g)
    }
  })

  it('503 (serveur injoignable) : pas de verrouillage', async () => {
    vi.stubGlobal('window', { location: { pathname: '/admin/notes', href: 'http://front.test/admin/notes' } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: 'x' }), { status: 503 })))
    const g = demarrerSession('compte-a', dependances())
    try {
      await expect(clientFetch('/api/grades/bulk-create', { method: 'POST' })).rejects.toBeInstanceOf(ApiError)
      expect(g.instantane().phase).toBe('active')
    } finally {
      arreterSession(g)
    }
  })
})
