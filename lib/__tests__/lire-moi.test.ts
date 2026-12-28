/**
 * lib/data/auth-data.tsx, lireMoi : la lecture de /me distingue la session
 * expirée (401) du réseau coupé (TypeError, 502, 503, 504). Compte fictif.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireMoi } from '@/lib/data/auth-data'

const COMPTE = { id: 'compte-1', firstname: 'Alpha', lastname: 'Essai', username: 'essai.fictif', type: 'ADMIN', isActive: true }

afterEach(() => {
  vi.unstubAllGlobals()
})

function repondre(r: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(r))
}

describe('lireMoi', () => {
  it('200 : connecté, avec le compte', async () => {
    repondre(async () => new Response(JSON.stringify(COMPTE), { status: 200 }))
    expect(await lireMoi()).toEqual({ statut: 'connecte', compte: COMPTE })
  })
  it('401 : expirée', async () => {
    repondre(async () => new Response(JSON.stringify({ message: 'x' }), { status: 401 }))
    expect(await lireMoi()).toEqual({ statut: 'expiree' })
  })
  it('TypeError : injoignable', async () => {
    repondre(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await lireMoi()).toEqual({ statut: 'injoignable' })
  })
  it('503 et 504 : injoignable', async () => {
    repondre(async () => new Response(null, { status: 503 }))
    expect(await lireMoi()).toEqual({ statut: 'injoignable' })
    repondre(async () => new Response(null, { status: 504 }))
    expect(await lireMoi()).toEqual({ statut: 'injoignable' })
  })
  it('403 : refusé, avec le statut', async () => {
    repondre(async () => new Response(JSON.stringify({ message: 'x' }), { status: 403 }))
    expect(await lireMoi()).toEqual({ statut: 'refuse', status: 403 })
  })
})
