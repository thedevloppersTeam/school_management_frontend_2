/** Consultation des notes : mise en forme des résultats du serveur. Données fictives. */
import { describe, expect, it } from 'vitest'
import Decimal from 'decimal.js'
import type { ResultStep, ResultStudent, ResultSubject, RoomResults } from '@/lib/api/results'
import { afficherMoyenne } from '@/lib/bulletin/grades-view'
import { auBareme, construireGrille, type EleveConsulte } from '../consultation'

type Etat = ResultSubject['state']
const matiere = (id: string, etat: Etat, note = '0', bareme = '20', sections: Etat[] = []): ResultSubject => ({
  classSubjectId: id, subjectId: `s-${id}`, trackId: null, name: id, rubrique: 'R1', isExam: false,
  mode: sections.length ? 'sections' : 'global',
  numerator: note, denominator: etat === 'exempted' ? '0' : bareme, average: null, state: etat,
  sections: sections.map((state, i) => ({ sectionId: `${id}-${i}`, name: `x${i}`, isExam: false, maxScore: '10', score: null, state })),
})
const resultat = (id: string, moyenne: string | null, subjects: ResultSubject[], plus: Partial<ResultStudent> & { exempted?: boolean } = {}): ResultStudent => {
  const { exempted = false, ...reste } = plus
  return {
    enrollmentId: id, studentId: `st-${id}`, trackId: null, status: 'ACTIVE', departure: null,
    countedInClassAverage: !exempted, unavailable: null, annual: null,
    steps: [{ stepId: 'e1', stepNumber: 1, isExamBlanc: false, exempted, examMode: false, subjects, averageOrNull: moyenne, average: moyenne ?? '0' } as unknown as ResultStep],
    ...reste,
  }
}
const eleve = (id: string, filiere?: string): EleveConsulte => ({
  id, trackId: filiere ? `t-${filiere}` : null, track: filiere ? { code: filiere } : null,
  student: { studentCode: id, user: { lastname: id, firstname: 'Fictif' } },
})
const salle = (students: ResultStudent[], step: string | null, subjects: Record<string, string | null> = {}): RoomResults => ({
  classSessionId: 'salle', stepId: 'e1', scope: null, students, warnings: [],
  classAverages: { all: { enrollmentCount: students.length, subjects, rubriques: { R1: null, R2: null, R3: null }, step, annual: null }, byTrack: {} },
})
const ligne = (g: ReturnType<typeof construireGrille>, id: string) => g.lignes.find((l) => l.enrollmentId === id)!

describe('construireGrille', () => {
  it('moyennes du serveur reprises telles quelles, jamais recalculées', () => {
    // Moyenne de classe volontairement différente de la moyenne des élèves affichés.
    const g = construireGrille(salle([resultat('A', '6.995', [matiere('m', 'noted', '14')])], '5.25', { m: '7' }), [eleve('A')])
    expect(afficherMoyenne(ligne(g, 'A').moyenne)).toBe('7.00')
    expect(afficherMoyenne(g.moyenneClasse)).toBe('5.25')
    expect(afficherMoyenne(g.moyennesColonnes.m!.valeur)).toBe('14.00')
  })

  it('rang sur la moyenne imprimée, ex aequo 1, 1, 3 ; aucun pour incomplet, non évalué et dispensé', () => {
    const ok = [matiere('m', 'noted', '14')]
    const g = construireGrille(salle([
      resultat('A', '6.995', ok), resultat('B', '7', ok), resultat('C', '6', ok),
      resultat('D', '9', [matiere('m', 'noted', '18'), matiere('n', 'missing')]),
      resultat('E', '0', [matiere('m', 'missing')]),
      resultat('F', '9.5', ok, { exempted: true }),
    ], '6'), ['A', 'B', 'C', 'D', 'E', 'F'].map((x) => eleve(x)))
    expect(g.lignes.map((l) => [l.enrollmentId, l.statut, l.rang])).toEqual([
      ['A', 'COMPLET', 1], ['B', 'COMPLET', 1], ['C', 'COMPLET', 3],
      ['D', 'INCOMPLET', null], ['E', 'NON_EVALUE', null], ['F', 'DISPENSE_ETAPE', null],
    ])
    expect(g.rangParFiliere).toBe(false)
  })

  it('salle à filières : rang dans la filière', () => {
    const ok = [matiere('m', 'noted', '14')]
    const g = construireGrille(salle([resultat('A', '8', ok, { trackId: 't-SVT' }), resultat('B', '7', ok, { trackId: 't-SES' }), resultat('C', '6', ok, { trackId: 't-SVT' })], '7'),
      [eleve('A', 'SVT'), eleve('B', 'SES'), eleve('C', 'SVT')])
    expect(g.rangParFiliere).toBe(true)
    expect(g.lignes.map((l) => [l.filiere, l.rang])).toEqual([['SVT', 1], ['SES', 1], ['SVT', 2]])
  })

  it.each([['DROPPED', 'parti après l’étape'], ['GRADUATED', 'diplômé']] as const)(
    'un élève %s (%s) mieux classé garde son rang, même non affiché', (status, _cas) => {
      const ok = [matiere('m', 'noted', '14')]
      const g = construireGrille(salle([resultat('A', '8', ok), resultat('P', '9', ok, { status })], '8.5'), [eleve('A')])
      expect(ligne(g, 'A').rang).toBe(2)
    })

  it('états des cases : notée, partielle, manquante, dispensée, absente', () => {
    const g = construireGrille(salle([
      resultat('A', '5', [matiere('m', 'noted', '15.75'), matiere('p', 'noted', '4', '20', ['noted', 'missing']), matiere('q', 'missing'), matiere('x', 'exempted')]),
      resultat('B', '5', [matiere('m', 'noted', '10'), matiere('z', 'noted', '10')]),
    ], '5'), [eleve('A'), eleve('B')])
    const c = ligne(g, 'A').cases
    expect([c.m.etat, c.p.etat, c.q.etat, c.x.etat, c.z]).toEqual(['NOTEE', 'PARTIELLE', 'MANQUANTE', 'DISPENSEE', undefined])
    expect(c.m.note!.toFixed()).toBe('15.75')
    expect([...g.matieres].sort()).toEqual(['m', 'p', 'q', 'x', 'z'])
  })

  it('moyenne de colonne : 3,75 ×5 et 3 sur /30 → 3.63 ; barèmes différents → sur 10', () => {
    expect(afficherMoyenne(auBareme(new Decimal('1.208333333333333'), new Decimal(30)))).toBe('3.63')
    const g = construireGrille(salle([
      resultat('A', '5', [matiere('m', 'noted', '10', '20')]), resultat('B', '5', [matiere('m', 'noted', '5', '10')]),
    ], '5', { m: '5' }), [eleve('A'), eleve('B')])
    expect(g.moyennesColonnes.m).toMatchObject({ auBareme: false })
    expect(afficherMoyenne(g.moyennesColonnes.m!.valeur)).toBe('5.00')
  })

  it('élève parti après l’étape : compté par le serveur, signalé, non affiché', () => {
    const ok = [matiere('m', 'noted', '14')]
    const g = construireGrille(salle([resultat('A', '8', ok), resultat('P', '4', ok, { status: 'DROPPED' })], '6'), [eleve('A')])
    expect(g.lignes).toHaveLength(1)
    expect(g.comptesNonAffiches).toBe(1)
    expect(afficherMoyenne(g.moyenneClasse)).toBe('6.00')
  })

  it('aucune moyenne : null, jamais 0 ; élève absent des résultats : non évalué', () => {
    const g = construireGrille(salle([resultat('A', null, [matiere('m', 'exempted')])], null, { m: null }), [eleve('A'), eleve('B')])
    expect(afficherMoyenne(g.moyenneClasse)).toBe('—')
    expect(g.moyennesColonnes.m).toBeNull()
    expect(ligne(g, 'B')).toMatchObject({ statut: 'NON_EVALUE', moyenne: null, rang: null, cases: {} })
  })
})
