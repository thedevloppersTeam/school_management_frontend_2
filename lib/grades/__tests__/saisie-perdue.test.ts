/**
 * Lot C (E85) : reproduction de la perte de saisie. L'envoi échoue (503), la
 * relecture réussit et la base n'a pas changé : la note tapée doit rester à
 * l'écran, toujours en attente. Données fictives.
 */
import { describe, expect, it } from 'vitest'
import { reprendreApresRelecture, type NoteEnBase } from '@/lib/grades/saisie-conservee'

describe('perte de saisie après un envoi en échec', () => {
  it('la note tapée survit à la relecture quand la base ne la contient pas', () => {
    const base = new Map<string, NoteEnBase>([['eleve-fictif-2', { id: 'g-2', score: 7 }]])
    const r = reprendreApresRelecture([{ cle: 'eleve-fictif-1', valeur: '8,5' }], base)
    expect(r.remises.get('eleve-fictif-1')).toBe('8,5')
    expect(r.restantes).toBe(1)
  })
})
