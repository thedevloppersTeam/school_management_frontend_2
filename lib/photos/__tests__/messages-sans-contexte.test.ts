/**
 * Messages d'échec de l'envoi de la photo et des suites de l'inscription,
 * sans contexte d'écran accolé (correction C2 du lot B photo, 2026-12-30).
 *
 * Avant : « Connexion impossible. Vérifiez votre accès internet lors de
 * l'envoi de la photo. » pour l'envoi, et le texte brut du navigateur
 * (« Failed to fetch ») pour les raisons affichées après l'inscription.
 * L'échec de l'inscription elle-même garde son contexte (inscription.test.ts).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { envoyerPhotoDAnnee } from '@/lib/photos/envoi'
import { inscrireEleve } from '@/lib/photos/inscription'

const CONNEXION = 'Connexion impossible. Vérifiez votre accès internet.'
const ID = '00000000-0000-4000-8000-00000000e010'
const coupure = () => new TypeError('Failed to fetch')
const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

describe('C2 — envoi de la photo, réseau coupé', () => {
  it('message de toMessage, sans « lors de l’envoi de la photo »', async () => {
    globalThis.fetch = (async () => { throw coupure() }) as typeof fetch
    const issue = await envoyerPhotoDAnnee({ fichier: new Blob(['x'], { type: 'image/jpeg' }), studentId: ID, academicYearId: 'a1' })
    expect(issue).toEqual({ ok: false, sessionExpiree: false, message: CONNEXION })
  })
})

describe('C2 — raisons affichées après l’inscription', () => {
  it('photo : réseau coupé', async () => {
    const issue = await inscrireEleve({
      inscrire: async () => ID,
      envoyerPhoto: async () => { throw coupure() },
      enregistrerChamps: async () => {},
    })
    expect(issue).toMatchObject({ etat: 'INSCRIT', photo: { echec: CONNEXION } })
  })

  it('champs personnalisés : réseau coupé', async () => {
    const issue = await inscrireEleve({
      inscrire: async () => ID,
      envoyerPhoto: null,
      enregistrerChamps: async () => { throw coupure() },
    })
    expect(issue).toMatchObject({ etat: 'INSCRIT', champs: { echec: CONNEXION } })
  })

  it('photo : message déjà rédigé pour l’écran, gardé tel quel', async () => {
    const issue = await inscrireEleve({
      inscrire: async () => ID,
      envoyerPhoto: async () => { throw new Error('Image trop volumineuse : JPG, PNG ou WEBP, 5 Mo au maximum.') },
      enregistrerChamps: async () => {},
    })
    expect(issue).toMatchObject({ photo: { echec: 'Image trop volumineuse : JPG, PNG ou WEBP, 5 Mo au maximum.' } })
  })
})
