/**
 * Relais Next.js des lectures de photos (chantier 3, lot B, R1).
 *
 * Même motif que les relais existants : backendFetch, chemin du serveur,
 * cookie et requête transmis par backendFetch lui-même. Ici on vérifie le
 * chemin appelé et l'encodage du paramètre ; backendFetch est simulé.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const appels: Array<{ path: string; method: string }> = []
vi.mock('@/lib/backend', () => ({
  backendFetch: vi.fn(async (_req: unknown, path: string, method: string) => {
    appels.push({ path, method })
    return new Response('{}', { status: 200 })
  }),
}))

beforeEach(() => { appels.length = 0 })

describe('R1 — relais des photos par année', () => {
  it('GET /api/promotion-photos/eleves/[studentId] → serveur, identifiant encodé', async () => {
    const { GET } = await import('@/app/api/promotion-photos/eleves/[studentId]/route')
    await GET({} as never, { params: Promise.resolve({ studentId: 'eleve fictif/1' }) })
    expect(appels).toEqual([{ path: '/api/promotion-photos/eleves/eleve%20fictif%2F1', method: 'GET' }])
  })

  it('GET /api/promotion-photos/renouvellements → serveur', async () => {
    const { GET } = await import('@/app/api/promotion-photos/renouvellements/route')
    await GET({} as never)
    expect(appels).toEqual([{ path: '/api/promotion-photos/renouvellements', method: 'GET' }])
  })
})
