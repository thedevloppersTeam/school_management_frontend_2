/**
 * Q10 (décision d'Edy du 2026-12-28) : le compte rendu d'un enregistrement de
 * notes ne dit que d'autres notes sont enregistrées que si au moins une
 * opération a réussi.
 */
import { describe, expect, it } from 'vitest'
import { messagesEchecEnregistrement } from '@/lib/grades/save-summary'

describe('messagesEchecEnregistrement', () => {
  it('échec partiel : « Les autres notes sont bien enregistrées »', () => {
    const m = messagesEchecEnregistrement(5, 2)
    expect(m.titre).toBe('Enregistrement incomplet — 2 opérations en échec')
    expect(m.descriptionToast).toMatch(/Les autres notes sont bien enregistrées/)
    expect(m.texteBandeau).toMatch(/Les autres notes sont bien enregistrées/)
  })

  it('échec total : rien ne dit que des notes sont enregistrées', () => {
    const m = messagesEchecEnregistrement(3, 3)
    expect(m.titre).toBe('Enregistrement impossible — 3 opérations en échec')
    expect(m.descriptionToast).not.toMatch(/enregistrées/)
    expect(m.texteBandeau).not.toMatch(/enregistrées/)
    expect(m.descriptionToast).toMatch(/Aucune note n'a été enregistrée/)
  })

  it('une seule opération, en échec : singulier', () => {
    expect(messagesEchecEnregistrement(1, 1).titre).toBe('Enregistrement impossible — 1 opération en échec')
  })
})
