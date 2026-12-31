/**
 * Libellés et phrases du journal pour les gestes photo (chantier 3, lot B,
 * R12 ; valeurs STUDENT_PHOTO_ADDED et STUDENT_PHOTO_CORRECTED du lot A).
 */
import { describe, expect, it } from 'vitest'
import { AUDIT_ACTION_LABELS } from '@/lib/api/enrollment-corrections'
import { phrasePhoto } from '@/lib/photos/journal'

const annee = { id: 'a1', yearString: '2025-2026' }

describe('R12 — journal des photos', () => {
  it('libellés français, sans point final', () => {
    expect(AUDIT_ACTION_LABELS.STUDENT_PHOTO_ADDED).toBe("Photo de l'année ajoutée")
    expect(AUDIT_ACTION_LABELS.STUDENT_PHOTO_CORRECTED).toBe("Photo de l'année corrigée")
  })

  it('aucun libellé partagé entre deux actions', () => {
    const tous = Object.values(AUDIT_ACTION_LABELS)
    expect(new Set(tous).size).toBe(tous.length)
  })

  it('phrase avec l’année : ajout', () => {
    expect(phrasePhoto({ action: 'STUDENT_PHOTO_ADDED', details: null, academicYear: annee })).toBe('Photo 2025-2026 ajoutée.')
  })

  it('phrase avec l’année et la date de la photo remplacée : correction', () => {
    expect(phrasePhoto({ action: 'STUDENT_PHOTO_CORRECTED', details: { ancienneDate: '2026-10-12T12:00:00.000Z' }, academicYear: annee }))
      .toBe('Photo 2025-2026 corrigée ; la photo remplacée avait été envoyée le 12 octobre 2026.')
    expect(phrasePhoto({ action: 'STUDENT_PHOTO_CORRECTED', details: null, academicYear: annee })).toBe('Photo 2025-2026 corrigée.')
  })

  it('autres gestes : aucune phrase photo', () => {
    expect(phrasePhoto({ action: 'STUDENT_PROFILE_UPDATED', details: null, academicYear: annee })).toBeNull()
  })
})
