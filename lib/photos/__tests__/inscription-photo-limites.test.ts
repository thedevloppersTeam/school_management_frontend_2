/**
 * Photo de l'élève à l'inscription : mêmes limites que la photo d'année
 * (réponse Q3 d'Edy au lot B, 2026-12-30 ; E97). 5 Mo, JPG, PNG ou WEBP.
 * Ne concerne pas les images des champs personnalisés ni les logos.
 */
import { describe, expect, it } from 'vitest'
import { refusPhotoInscription } from '@/lib/photos/inscription'
import { PHOTO_TAILLE_MAX_OCTETS, refusLocal } from '@/lib/photos/envoi'

const MO = 1024 * 1024

describe('Q3 — limites de la photo à l’inscription', () => {
  it('photo JPEG de 3 Mo acceptée', () => {
    expect(refusPhotoInscription({ type: 'image/jpeg', size: 3 * MO })).toBeNull()
  })

  it('WEBP accepté', () => {
    expect(refusPhotoInscription({ type: 'image/webp', size: 100 * 1024 })).toBeNull()
  })

  it('5 Mo + 1 octet refusé, avec le message attendu', () => {
    expect(refusPhotoInscription({ type: 'image/png', size: 5 * MO + 1 })).toBe('Image trop volumineuse : JPG, PNG ou WEBP, 5 Mo au maximum.')
  })

  it('5 Mo exactement accepté', () => {
    expect(refusPhotoInscription({ type: 'image/png', size: 5 * MO })).toBeNull()
  })

  it('format refusé, avec le message attendu', () => {
    expect(refusPhotoInscription({ type: 'image/gif', size: 10 })).toBe('Format refusé : JPG, PNG ou WEBP, 5 Mo au maximum.')
  })

  it('même contrôle que la photo d’année, sans copie', () => {
    expect(refusPhotoInscription).toBe(refusLocal)
    expect(PHOTO_TAILLE_MAX_OCTETS).toBe(5 * MO)
  })
})
