/**
 * lib/connexion/messages.ts : le message d'un refus de connexion, commun à
 * /login et à la fenêtre de reconnexion.
 */
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/client-fetch'
import { messageDeConnexion } from '@/lib/connexion/messages'
import { CODE_LIMITE_INTERFACE, texteLimiteInterface } from '@/lib/connexion/limite'

describe('messageDeConnexion', () => {
  it('401 : « Connexion impossible » et le texte exact du point 7', () => {
    const err = new ApiError(401, '/api/auth/login', 'Identifiants invalides', { message: 'Identifiants invalides' })
    expect(messageDeConnexion(err)).toEqual({
      titre: 'Connexion impossible',
      texte: "Le nom d'utilisateur ou le mot de passe est incorrect. Vérifiez-les, puis réessayez.",
    })
  })

  it('401 : ne parle jamais de session expirée', () => {
    const err = new ApiError(401, '/api/auth/login', 'Unauthorized', null)
    expect(messageDeConnexion(err).texte).not.toMatch(/session/i)
  })

  it("429 de l'interface : titre « Connexion momentanément bloquée », texte reçu", () => {
    const texte = texteLimiteInterface(15)
    const err = new ApiError(429, '/api/auth/login', texte, { code: CODE_LIMITE_INTERFACE, message: texte })
    expect(messageDeConnexion(err)).toEqual({ titre: 'Connexion momentanément bloquée', texte })
  })

  it('429 du serveur : son message, titre « Trop de tentatives »', () => {
    const corps = { code: 'IDENTITE_TROP_DE_TENTATIVES', message: 'Trop de tentatives de connexion. Réessayez dans 15 minute(s).' }
    const err = new ApiError(429, '/api/auth/login', corps.message, corps)
    expect(messageDeConnexion(err)).toEqual({ titre: 'Trop de tentatives', texte: corps.message })
  })

  it('403 compte désactivé, 403 type non admis', () => {
    expect(messageDeConnexion(new ApiError(403, '/api/auth/login', 'x', {})).titre).toBe('Compte inactif')
    expect(
      messageDeConnexion(new ApiError(403, '/api/auth/login', 'x', { code: 'IDENTITE_CONNEXION_TYPE_NON_ADMIS' })).titre,
    ).toBe('Accès non ouvert')
  })

  it('réseau coupé (TypeError) : « Erreur réseau »', () => {
    expect(messageDeConnexion(new TypeError('Failed to fetch')).titre).toBe('Erreur réseau')
  })

  it('503 : « Service indisponible »', () => {
    expect(messageDeConnexion(new ApiError(503, '/api/auth/login', 'x', null)).titre).toBe('Service indisponible')
  })
})

describe('texteLimiteInterface', () => {
  it("n'accuse pas d'erreurs un utilisateur qui n'en a pas fait", () => {
    expect(texteLimiteInterface(3)).toBe(
      'Trop de mots de passe incorrects ont été saisis depuis ce réseau. Réessayez dans 3 minute(s).',
    )
  })
})
