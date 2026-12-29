/**
 * lib/rate-limit.ts : la limite de connexion de l'interface (RATE_LIMITS.login).
 *
 * Vérifie que la limite laisse passer RATE_LIMITS.login.max connexions par
 * adresse, bloque la suivante, et ne touche pas une autre adresse.
 * Adresses de documentation (RFC 5737).
 */
import { describe, it, expect } from 'vitest'
import { checkRateLimit, consulterLimite, enregistrerTentative, RATE_LIMITS } from '@/lib/rate-limit'

describe('consulterLimite et enregistrerTentative — seuls les échecs comptent', () => {
  it('consulter ne compte rien', () => {
    for (let i = 0; i < RATE_LIMITS.login.max + 5; i++) {
      expect(consulterLimite('203.0.113.70', RATE_LIMITS.login).allowed).toBe(true)
    }
  })

  it('max échecs enregistrés : la consultation suivante est refusée, avec un délai', () => {
    for (let i = 0; i < RATE_LIMITS.login.max; i++) enregistrerTentative('203.0.113.71', RATE_LIMITS.login)
    const r = consulterLimite('203.0.113.71', RATE_LIMITS.login)
    expect(r.allowed).toBe(false)
    expect(r.retryAfterSec).toBeGreaterThan(0)
  })

  it('max - 1 échecs : encore permis, une tentative restante', () => {
    for (let i = 0; i < RATE_LIMITS.login.max - 1; i++) enregistrerTentative('203.0.113.72', RATE_LIMITS.login)
    const r = consulterLimite('203.0.113.72', RATE_LIMITS.login)
    expect(r.allowed).toBe(true)
    expect(r.remaining).toBe(1)
  })
})

describe('checkRateLimit — limite de connexion', () => {
  it('laisse passer max connexions par adresse, puis bloque la suivante', () => {
    const { max } = RATE_LIMITS.login
    for (let i = 0; i < max; i++) {
      expect(checkRateLimit('203.0.113.50', RATE_LIMITS.login).allowed).toBe(true)
    }
    const blocked = checkRateLimit('203.0.113.50', RATE_LIMITS.login)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSec).toBeGreaterThan(0)
  })

  it("une autre adresse n'est pas touchée", () => {
    const r = checkRateLimit('203.0.113.51', RATE_LIMITS.login)
    expect(r.allowed).toBe(true)
    expect(r.remaining).toBe(RATE_LIMITS.login.max - 1)
  })
})
