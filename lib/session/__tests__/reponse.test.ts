/**
 * lib/session/reponse.ts : une session expirée est un 401 ; une coupure réseau
 * (TypeError, 502, 503, 504) n'en est jamais une.
 */
import { describe, it, expect } from 'vitest'
import { classerErreurDeTransport, classerStatut } from '@/lib/session/reponse'

describe('classerStatut', () => {
  it('2xx : ok', () => {
    expect(classerStatut(200)).toBe('ok')
    expect(classerStatut(204)).toBe('ok')
  })
  it('401 : expirée', () => {
    expect(classerStatut(401)).toBe('expiree')
  })
  it('502, 503, 504 : réseau', () => {
    expect(classerStatut(502)).toBe('reseau')
    expect(classerStatut(503)).toBe('reseau')
    expect(classerStatut(504)).toBe('reseau')
  })
  it('403, 429, 500 : autre', () => {
    expect(classerStatut(403)).toBe('autre')
    expect(classerStatut(429)).toBe('autre')
    expect(classerStatut(500)).toBe('autre')
  })
})

describe('classerErreurDeTransport', () => {
  it('TypeError (fetch rejeté) : réseau', () => {
    expect(classerErreurDeTransport(new TypeError('Failed to fetch'))).toBe('reseau')
  })
  it('AbortError : réseau', () => {
    const err = new Error('aborted')
    err.name = 'AbortError'
    expect(classerErreurDeTransport(err)).toBe('reseau')
  })
  it('autre erreur : autre', () => {
    expect(classerErreurDeTransport(new Error('x'))).toBe('autre')
  })
})
