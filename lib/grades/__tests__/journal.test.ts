import { describe, expect, it } from 'vitest'
import { AUDIT_ACTION_LABELS } from '@/lib/api/enrollment-corrections'
import { phraseNote } from '../journal'

const lieu = { matiere: 'Français', sousMatiere: 'Dictée', etape: '1ère Étape', bareme: '10' }

describe('phraseNote', () => {
  it('note modifiée : ancienne et nouvelle valeur, zéro compris', () => {
    expect(phraseNote({ action: 'GRADE_CORRECTED_AFTER_CLOSURE', details: { ...lieu, avant: '6', apres: '8.25' } }))
      .toBe('Français › Dictée › 1ère Étape : note 6 → 8,25 sur 10.')
    expect(phraseNote({ action: 'GRADE_CORRECTED_AFTER_CLOSURE', details: { ...lieu, avant: '0', apres: '0.25' } }))
      .toBe('Français › Dictée › 1ère Étape : note 0 → 0,25 sur 10.')
  })
  it('note ajoutée, matière sans sous-matière', () => {
    expect(phraseNote({ action: 'GRADE_CORRECTED_AFTER_CLOSURE', details: { ...lieu, sousMatiere: null, avant: null, apres: '7' } }))
      .toBe('Français › 1ère Étape : note 7 sur 10 ajoutée (la case était vide).')
  })
  it('note supprimée, avec ou sans libellés (anciennes lignes)', () => {
    expect(phraseNote({ action: 'GRADE_DELETED', details: { ...lieu, valeur: '6.5' } }))
      .toBe('Français › Dictée › 1ère Étape : note 6,5 sur 10 supprimée.')
    expect(phraseNote({ action: 'GRADE_DELETED', details: { valeur: '6.5', bareme: null } })).toBe('note 6,5 supprimée (matière non enregistrée).')
  })
  it('rien pour un autre geste ou une ligne incomplète', () => {
    expect(phraseNote({ action: 'STUDENT_PROMOTED', details: { avant: '1', apres: '2' } })).toBeNull()
    expect(phraseNote({ action: 'GRADE_CORRECTED_AFTER_CLOSURE', details: {} })).toBeNull()
    expect(phraseNote({ action: 'GRADE_DELETED', details: null })).toBeNull()
  })
  it('les deux gestes ont un libellé dans le filtre du journal', () => {
    expect(AUDIT_ACTION_LABELS.GRADE_CORRECTED_AFTER_CLOSURE).toBe('Note ajoutée ou modifiée après clôture')
    expect(AUDIT_ACTION_LABELS.GRADE_DELETED).toBe('Note supprimée')
  })
})
