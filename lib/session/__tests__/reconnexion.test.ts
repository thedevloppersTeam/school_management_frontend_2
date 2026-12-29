/**
 * lib/session/reconnexion.ts : même compte, la saisie est rendue ; autre
 * compte, elle est effacée (décision 5 d'Edy).
 */
import { describe, it, expect } from 'vitest'
import { issueDeReconnexion } from '@/lib/session/reconnexion'

describe('issueDeReconnexion', () => {
  it('même identifiant : restituer', () => {
    expect(issueDeReconnexion('compte-a', 'compte-a')).toBe('restituer')
  })
  it('identifiant différent : effacer', () => {
    expect(issueDeReconnexion('compte-a', 'compte-b')).toBe('effacer')
  })
  it('ancien identifiant inconnu : effacer', () => {
    expect(issueDeReconnexion(null, 'compte-a')).toBe('effacer')
  })
})
