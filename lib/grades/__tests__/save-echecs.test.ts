/**
 * Q10 (décision d'Edy du 2026-12-28) : le compte rendu d'un enregistrement de
 * notes ne dit que d'autres notes sont enregistrées que si c'est vrai.
 *
 * Lot C (E85) : `messagesEchecEnregistrement` déduisait le résultat des seules
 * réponses HTTP (« Aucune note n'a été enregistrée » quand toutes les réponses
 * étaient en échec, même si l'écriture avait eu lieu). Son remplaçant,
 * `compteRendu`, se fonde sur ce qui reste en attente après relecture.
 */
import { describe, expect, it } from 'vitest'
import { compteRendu } from '@/lib/grades/saisie-conservee'

describe('compte rendu après échec (Q10, lot C)', () => {
  it('toutes les réponses en échec mais la relecture trouve tout en base : succès', () => {
    expect(compteRendu({ relue: true, restantes: 0 }, ['a', 'b', 'c']).succes).toBe(true)
  })

  it('échec partiel : nomme ce qui reste, sans affirmer que le reste est enregistré', () => {
    const c = compteRendu({ relue: true, restantes: 2 }, ['Serveur injoignable', 'Serveur injoignable'])
    expect(c.texte).toMatch(/^2 notes ne sont pas enregistrées/)
    expect(c.texte).not.toMatch(/autres notes/)
  })

  it('jamais « Aucune note n’a été enregistrée »', () => {
    for (const c of [
      compteRendu({ relue: true, restantes: 3 }, ['x', 'x', 'x']),
      compteRendu({ relue: false }, ['x', 'x', 'x'], { raisonRelecture: 'y' }),
    ]) {
      expect(c.texte).not.toMatch(/Aucune note/)
    }
  })
})
