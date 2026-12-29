/**
 * lib/client-fetch.ts : un 401 d'une route d'authentification (mot de passe
 * faux à la connexion) n'est pas une session expirée.
 *
 * Le rejet doit porter la réponse du serveur, sans déconnexion ni changement
 * d'adresse. Identifiants fictifs.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, clientFetch } from '@/lib/client-fetch'

const REFUS = { code: 'IDENTITE_IDENTIFIANTS_INVALIDES', message: 'Identifiants invalides' }

afterEach(() => {
  vi.unstubAllGlobals()
})

function navigateur(pathname: string) {
  const location = { pathname, href: `http://front.test${pathname}` }
  vi.stubGlobal('window', { location })
  const fetch = vi.fn(async (url: string) =>
    url === '/api/auth/login'
      ? new Response(JSON.stringify(REFUS), { status: 401, headers: { 'content-type': 'application/json' } })
      : new Response(null, { status: 200 }),
  )
  vi.stubGlobal('fetch', fetch)
  return { location, fetch }
}

async function connexionRefusee(): Promise<ApiError> {
  try {
    await clientFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'vt-admin', password: 'x' }) })
  } catch (err) {
    return err as ApiError
  }
  throw new Error('la connexion aurait dû être refusée')
}

describe('clientFetch — 401 de /api/auth/login', () => {
  it('le rejet porte le statut et le corps du serveur', async () => {
    navigateur('/login')
    const err = await connexionRefusee()
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(401)
    expect(err.body).toEqual(REFUS)
    expect(err.message).toBe('Identifiants invalides')
  })

  it('depuis une page protégée (fenêtre de reconnexion) : ni déconnexion, ni changement de page', async () => {
    const { location, fetch } = navigateur('/admin/academic-year/annee-fictive/grades')
    await connexionRefusee()
    await new Promise((r) => setTimeout(r, 0))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(location.href).toBe('http://front.test/admin/academic-year/annee-fictive/grades')
  })
})
