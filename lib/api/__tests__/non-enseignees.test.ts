/** Fenêtre « Sous-matières enseignées » : préparation des lignes. Données fictives. */
import { describe, expect, it } from 'vitest'
import { aEnregistrer, lignesFenetre, type NonEnseignees } from '@/lib/api/non-enseignees'

const sm = (sectionId: string, o = {}) => ({ sectionId, nonEnseignee: false, elevesExclus: 0, elevesNotes: 0, elevesNotesNonComptees: 0, elevesACompleter: 0, ...o })
const etat = (o: Partial<NonEnseignees> = {}): NonEnseignees => ({
  eleves: 30,
  elevesNotesGlobalement: 0,
  sousMatieres: [sm('num', { elevesNotes: 30 }), sm('prob')],
  ...o,
})

describe('lignesFenetre', () => {
  it('une sous-matière notée ne peut pas être déclarée non enseignée ; une vide, oui', () => {
    const [num, prob] = lignesFenetre(etat(), new Set(['prob']))
    expect(num).toMatchObject({ enseignee: true, bloquee: true, note: "30 élèves déjà notés. Effacez ces notes si elle n'a pas été enseignée." })
    expect(prob).toEqual({ sectionId: 'prob', enseignee: false, bloquee: false, note: null })
  })
  it('matière notée globalement : tout est bloqué', () => {
    expect(lignesFenetre(etat({ elevesNotesGlobalement: 1 }), new Set()).every((l) => l.bloquee)).toBe(true)
  })
  it('déjà déclarée : toujours réversible, et signale un élève arrivé depuis', () => {
    const e = etat({ elevesNotesGlobalement: 1, sousMatieres: [sm('prob', { nonEnseignee: true, elevesExclus: 29, elevesACompleter: 1 })] })
    expect(lignesFenetre(e, new Set(['prob']))[0]).toMatchObject({ bloquee: false, note: '1 élève sans exclusion : enregistrez pour compléter.' })
  })
  it('une note écartée du calcul est toujours signalée', () => {
    const e = etat({ sousMatieres: [sm('prob', { nonEnseignee: true, elevesExclus: 30, elevesNotes: 1, elevesNotesNonComptees: 1 })] })
    expect(lignesFenetre(e, new Set(['prob']))[0].note).toBe('Attention : 1 élève a ici une note qui ne compte pas.')
  })
  it('dispense individuelle : signalée, pas confondue', () => {
    const e = etat({ sousMatieres: [sm('prob', { elevesExclus: 2 })] })
    expect(lignesFenetre(e, new Set())[0]).toMatchObject({ enseignee: true, note: '2 élèves dispensés individuellement.' })
  })
})

describe('aEnregistrer', () => {
  it('rien de changé : non ; choix différent ou exclusion incomplète : oui', () => {
    const pose = etat({ sousMatieres: [sm('prob', { nonEnseignee: true, elevesExclus: 30 })] })
    expect(aEnregistrer(etat(), new Set())).toBe(false)
    expect(aEnregistrer(etat(), new Set(['prob']))).toBe(true)
    expect(aEnregistrer(pose, new Set(['prob']))).toBe(false)
    expect(aEnregistrer(pose, new Set())).toBe(true)
    expect(aEnregistrer(etat({ sousMatieres: [sm('prob', { nonEnseignee: true, elevesExclus: 29, elevesACompleter: 1 })] }), new Set(['prob']))).toBe(true)
  })
})
