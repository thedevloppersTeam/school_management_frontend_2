/**
 * Rapport de classe — titres de colonnes (lib/rapport-classe/nom-court.ts),
 * décision d'Edy du 2026-12-31 (T1 à T6). Noms de matières fournis par la
 * mission (8e AF, NS4) ; aucune donnée d'élève.
 */
import { describe, expect, it } from 'vitest'
import sansFiliere from './fixtures/salle-sans-filiere.json'
import { GetApiRapportsClasse200Response } from '@/lib/api/menfp/contract.gen'
import type { RapportClasse } from '@/lib/api/rapports-classe'
import { MOT_MAX, nomCourt, titresDeColonnes } from '../nom-court'
import { colonnesDuGroupe } from '../present'

const A = GetApiRapportsClasse200Response.parse(sansFiliere) as RapportClasse

const HUITIEME_AF: ReadonlyArray<[string, string]> = [
  ['Autres', 'Autres'],
  ['Communication Créole', 'Com. créole'],
  ['Communication Française', 'Com. française'],
  ['Enseignement moral et civique', 'Ens. moral et civique'],
  ['Enseignements Artistiques', 'Ens. artistiques'],
  ['Langues étrangères ou culture', 'Langues étr. ou culture'],
  ['Littérature/Création', 'Littérature / création'],
  ['Mathématiques', 'Maths'],
  ['Sciences de la vie et de la terre (SVT)', 'SVT'],
  ['Sciences Expérimentales', 'Sciences expér.'],
  ['Sciences Sociales', 'Sciences sociales'],
  ['TIC', 'TIC'],
]

const NS4: ReadonlyArray<[string, string]> = [
  ['Anglais', 'Anglais'],
  ['Arts', 'Arts'],
  ['Chimie', 'Chimie'],
  ['Créole', 'Créole'],
  ['Économie', 'Économie'],
  ['Espagnol', 'Espagnol'],
  ['Histoire et Géographie', 'Hist. et géo.'],
  ['Langues', 'Langues'],
  ['Philosophie', 'Philosophie'],
  ['Physique', 'Physique'],
  ['Sciences', 'Sciences'],
  ['SVT', 'SVT'],
]

const mots = (t: string) => t.match(/\p{L}+/gu) ?? []

describe.each([
  ['8e AF', HUITIEME_AF],
  ['NS4', NS4],
] as const)('noms courts, %s (12 colonnes)', (_salle, noms) => {
  it.each(noms)('%s → %s', (nom, court) => {
    expect(nomCourt(nom)).toBe(court)
  })
  it('aucun doublon : chaque colonne garde son nom court (T5)', () => {
    expect(titresDeColonnes(noms.map(([n]) => n))).toEqual(noms.map(([, c]) => c))
  })
  it(`aucun mot de plus de ${MOT_MAX} lettres, jamais tout en majuscules sauf les sigles (T4)`, () => {
    for (const [, court] of noms) {
      for (const m of mots(court)) expect(m.length).toBeLessThanOrEqual(MOT_MAX)
      if (!['SVT', 'TIC'].includes(court)) expect(court).not.toBe(court.toUpperCase())
    }
  })
})

describe('nomCourt, règles (T3)', () => {
  it('sans tenir compte de la casse ni des accents', () => {
    expect(nomCourt('MATHEMATIQUES')).toBe('Maths')
    expect(nomCourt('Mathématique')).toBe('Maths')
    expect(nomCourt('mathematique appliquée')).toBe('Maths appliquée')
    expect(nomCourt('histoire et geographie')).toBe('Hist. et géo.')
    expect(nomCourt('Langue Étrangère')).toBe('Langue étr.')
    expect(nomCourt('Informatique')).toBe('Info.')
    expect(nomCourt('sciences de la VIE et de la Terre (svt)')).toBe('SVT')
  })
  it('sigles gardés dans un nom abrégé', () => {
    expect(nomCourt('Enseignement EPS')).toBe('Ens. EPS')
    expect(nomCourt('Communication TIC')).toBe('Com. TIC')
  })
  it('« / » entouré d’espaces', () => {
    expect(nomCourt('Littérature /Création')).toBe('Littérature / création')
    expect(nomCourt('Histoire/Géographie')).toBe('Hist. / géo.')
  })
  it('nom inconnu : aucun mot abrégé, casse de phrase, sigles gardés, espaces en trop retirés (R2)', () => {
    expect(nomCourt('Kreyòl ayisyen')).toBe('Kreyòl ayisyen')
    expect(nomCourt('Sciences Sociales')).toBe('Sciences sociales')
    expect(nomCourt('éducation Physique EPS')).toBe('Éducation physique EPS')
    expect(nomCourt('  VT-RC4   Matiere 1 ')).toBe('VT-RC4 matiere 1')
  })
  it('mot de plus de 12 lettres abrégé à 9 lettres suivies d’un point', () => {
    expect(nomCourt('Anticonstitutionnellement')).toBe('Anticonst.')
    expect(nomCourt('Électromagnétisme Appliqué')).toBe('Électroma. appliqué')
    expect(nomCourt('Technologies')).toBe('Technologies')
  })
  it('nom vide : « »', () => {
    expect(nomCourt('')).toBe('')
    expect(nomCourt('   ')).toBe('')
  })
})

describe('titres de colonnes d’un tableau (T5)', () => {
  it('doublon de nom court : nom complet pour les deux, les autres inchangés', () => {
    expect(nomCourt('Enseignement artistique')).toBe(nomCourt('ENSEIGNEMENT Artistique'))
    expect(titresDeColonnes(['Enseignement artistique', 'ENSEIGNEMENT Artistique', 'Mathématiques'])).toEqual([
      'Enseignement artistique',
      'ENSEIGNEMENT Artistique',
      'Maths',
    ])
  })
  it('dans colonnesDuGroupe : doublon et nom vide', () => {
    const [m1, m2, m3] = A.groupes[0].matieres
    const cols = colonnesDuGroupe([
      { ...m1, nom: 'Mathématiques' },
      { ...m2, nom: 'MATHÉMATIQUES' },
      { ...m3, nom: ' ' },
    ])
    expect(cols.map((c) => c.libelle)).toEqual(['Mathématiques', 'MATHÉMATIQUES', '—'])
    expect(cols.map((c) => c.nom)).toEqual(['Mathématiques', 'MATHÉMATIQUES', ' '])
  })
})
