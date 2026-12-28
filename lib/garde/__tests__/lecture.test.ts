/**
 * Q9 (décision d'Edy du 2026-12-28) : la garde des coques ne confond plus un
 * réseau coupé avec une session expirée. Réponses de /me fictives.
 */
import { describe, expect, it } from 'vitest'
import { CONNEXION_EXPIREE, decisionApresLecture } from '@/lib/garde/espace'

const admin = {
  statut: 'connecte' as const,
  compte: {
    id: 'compte-1',
    firstname: 'Alpha',
    lastname: 'Essai',
    username: 'essai.fictif',
    type: 'ADMIN' as const,
    isActive: true,
  },
}

describe('decisionApresLecture', () => {
  it('réseau coupé au premier chargement : réessayer, pas de redirection', () => {
    expect(decisionApresLecture('admin', { statut: 'injoignable' }, false)).toEqual({ action: 'reessayer' })
  })
  it('réseau coupé, coque déjà affichée : garder la page', () => {
    expect(decisionApresLecture('enseignant', { statut: 'injoignable' }, true)).toEqual({ action: 'garder' })
  })
  it('session expirée, coque déjà affichée : verrouiller (fenêtre de reconnexion)', () => {
    expect(decisionApresLecture('enseignant', { statut: 'expiree' }, true)).toEqual({ action: 'verrouiller' })
  })
  it('session expirée au premier chargement : /login?expired=1, comme avant', () => {
    expect(decisionApresLecture('admin', { statut: 'expiree' }, false)).toEqual({
      action: 'rediriger',
      vers: CONNEXION_EXPIREE,
      fermerLaSession: false,
    })
  })
  it('compte connecté : la décision de garde habituelle', () => {
    expect(decisionApresLecture('admin', admin, false)).toEqual({ action: 'afficher' })
  })
  it('refus autre (403) : comme une absence de réponse, /login?expired=1', () => {
    expect(decisionApresLecture('admin', { statut: 'refuse', status: 403 }, false)).toEqual({
      action: 'rediriger',
      vers: CONNEXION_EXPIREE,
      fermerLaSession: false,
    })
  })
})
