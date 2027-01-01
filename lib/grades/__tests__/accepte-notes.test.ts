/**
 * Saisissabilité d'une affectation : champ `accepteNotes` fourni par le serveur.
 * Données entièrement fictives.
 */
import { describe, expect, it } from 'vitest'
import {
  MESSAGE_FILIERE_HORS_CLASSE,
  accepteNotes,
  normaliserAccepteNotes,
} from '@/lib/grades/accepte-notes'
import { diffSaisieEleve, type SaisieCase } from '@/lib/grades/student-diff'

describe('normaliserAccepteNotes (lecteur tolérant)', () => {
  it('absent (ancien serveur) ou null : saisissable', () => {
    expect(normaliserAccepteNotes(undefined)).toBe(true)
    expect(normaliserAccepteNotes(null)).toBe(true)
    expect(accepteNotes({})).toBe(true)
  })
  it('booléens : tels quels', () => {
    expect(normaliserAccepteNotes(true)).toBe(true)
    expect(normaliserAccepteNotes(false)).toBe(false)
  })
  it('valeur non booléenne : saisissable, le serveur reste le garde', () => {
    expect(normaliserAccepteNotes('false')).toBe(true)
    expect(normaliserAccepteNotes(0)).toBe(true)
    expect(normaliserAccepteNotes({})).toBe(true)
  })
  it('message exact de l’infobulle', () => {
    expect(MESSAGE_FILIERE_HORS_CLASSE).toBe('Matière de filière : ne compte pas dans cette classe')
  })
})

describe('diffSaisieEleve (saisie par élève)', () => {
  const subject = (id: string, sections: Array<{ id: string }> = []) => ({
    id,
    name: id,
    code: id,
    maxScore: 10,
    coefficient: 1,
    hasSections: sections.length > 0,
    sections: sections.map((s, i) => ({ id: s.id, name: s.id, code: s.id, maxScore: 5, displayOrder: i })),
  })
  const ok = (value: string): SaisieCase => ({ value, isValid: true })
  const base = {
    excludedSections: new Set<string>(),
    dispensedSubjects: new Set<string>(),
    enrollmentId: 'insc-1',
    stepId: 'st-1',
  }

  it('accepteNotes absent : saisissable (create, update, delete comme avant)', () => {
    const r = diffSaisieEleve({
      ...base,
      subjects: [{ id: 'cs-a', subject: subject('s-a') }, { id: 'cs-b', subject: subject('s-b') }, { id: 'cs-c', subject: subject('s-c') }],
      entries: new Map([['cs-a', ok('7,5')], ['cs-b', ok('6')], ['cs-c', ok('')]]),
      existingGrades: [
        { id: 'g-b', classSubjectId: 'cs-b', sectionId: null, studentScore: 4 },
        { id: 'g-c', classSubjectId: 'cs-c', sectionId: null, studentScore: 3 },
      ],
    })
    expect(r.toCreate).toEqual([
      { enrollmentId: 'insc-1', classSubjectId: 'cs-a', stepId: 'st-1', studentScore: 7.5, gradeType: 'EXAM' },
    ])
    expect(r.toUpdate).toEqual([{ gradeId: 'g-b', studentScore: 6 }])
    expect(r.toDelete).toEqual(['g-c'])
    // Cases envoyées, avec le texte tapé : reprises si l'envoi échoue (E85).
    expect(r.envoyees).toEqual([
      { cle: 'cs-a', valeur: '7,5' },
      { cle: 'cs-b', valeur: '6' },
      { cle: 'cs-c', valeur: '' },
    ])
  })

  it('accepteNotes true : identique au champ absent', () => {
    const r = diffSaisieEleve({
      ...base,
      subjects: [{ id: 'cs-a', subject: subject('s-a'), accepteNotes: true }],
      entries: new Map([['cs-a', ok('7')]]),
      existingGrades: [],
    })
    expect(r.toCreate).toHaveLength(1)
  })

  it('accepteNotes false : rien n’est envoyé, note globale ni sous-matières', () => {
    const r = diffSaisieEleve({
      ...base,
      subjects: [
        { id: 'cs-f', subject: subject('s-f'), accepteNotes: false },
        { id: 'cs-fs', subject: subject('s-fs', [{ id: 'sec-1' }, { id: 'sec-2' }]), accepteNotes: false },
        { id: 'cs-o', subject: subject('s-o'), accepteNotes: true },
      ],
      entries: new Map([
        ['cs-f', ok('8')],          // création ignorée
        ['cs-fs::sec-1', ok('4')],  // modification ignorée
        ['cs-fs::sec-2', ok('')],   // suppression ignorée
        ['cs-o', ok('9')],
      ]),
      existingGrades: [
        { id: 'g-fs-1', classSubjectId: 'cs-fs', sectionId: 'sec-1', studentScore: 2 },
        { id: 'g-fs-2', classSubjectId: 'cs-fs', sectionId: 'sec-2', studentScore: 3 },
      ],
    })
    expect(r.toCreate.map((c) => c.classSubjectId)).toEqual(['cs-o'])
    expect(r.toUpdate).toEqual([])
    expect(r.toDelete).toEqual([])
    expect(r.envoyees.map((e) => e.cle)).toEqual(['cs-o'])
  })

  it('matière dispensée entière et sous-matière dispensée : rien n’est envoyé', () => {
    const r = diffSaisieEleve({
      ...base,
      dispensedSubjects: new Set(['cs-d']),
      excludedSections: new Set(['sec-1']),
      subjects: [
        { id: 'cs-d', subject: subject('s-d') },
        { id: 'cs-s', subject: subject('s-s', [{ id: 'sec-1' }, { id: 'sec-2' }]) },
      ],
      entries: new Map([['cs-d', ok('')], ['cs-s::sec-1', ok('1')], ['cs-s::sec-2', ok('4')]]),
      existingGrades: [{ id: 'g-d', classSubjectId: 'cs-d', sectionId: null, studentScore: 5 }],
    })
    expect(r.toDelete).toEqual([])
    expect(r.toUpdate).toEqual([])
    expect(r.toCreate.map((c) => c.sectionId)).toEqual(['sec-2'])
    expect(r.envoyees).toEqual([{ cle: 'cs-s::sec-2', valeur: '4' }])
  })
})
