/**
 * Rapport de classe, lot B — présentation (lib/rapport-classe/present.ts).
 *
 * Données : les deux exemples fictifs du § 5 du rapport du lot A
 * (fixtures/*.json, élèves « Eleve-NN Fictif »), et des variantes construites
 * à partir d'eux. Aucune donnée réelle.
 */
import { describe, expect, it } from 'vitest'
import sansFiliere from './fixtures/salle-sans-filiere.json'
import deuxFilieres from './fixtures/salle-deux-filieres.json'
import { GetApiRapportsClasse200Response } from '@/lib/api/menfp/contract.gen'
import type { CaseRapport, GroupeRapport, RapportClasse } from '@/lib/api/rapports-classe'
import {
  colonnesDuGroupe,
  construireVue,
  ECOLE_PAR_DEFAUT,
  formatCase,
  formatJour,
  formatMoyenne,
  formatNote,
  formatTaux,
  legende,
  ligneDeleve,
  LIBELLES_MENTION,
  nomDeFichierRapport,
  TONS_MENTION,
  titresDesGroupes,
} from '../present'

const A = GetApiRapportsClasse200Response.parse(sansFiliere) as RapportClasse
const B = GetApiRapportsClasse200Response.parse(deuxFilieres) as RapportClasse
const clone = <T,>(x: T): T => structuredClone(x)
const NBSP = ' '

const kase = (etat: CaseRapport['etat'], note: string | null, bareme: string | null = '20'): CaseRapport => ({
  classSubjectId: 'fb0c0004-0000-4000-8000-000000000301',
  etat,
  note,
  bareme,
})

describe('cases (B4)', () => {
  it('NOTEE : la note exacte, 2 décimales au plus', () => {
    expect(formatCase(kase('NOTEE', '15.75'))).toBe('15.75')
    expect(formatCase(kase('NOTEE', '16'))).toBe('16')
    expect(formatCase(kase('NOTEE', '7.5'))).toBe('7.5')
    expect(formatNote('15.75')).not.toBe('15.8')
  })
  it('MANQUANTE sans note : —, avec note partielle : note suivie de *', () => {
    expect(formatCase(kase('MANQUANTE', null))).toBe('—')
    expect(formatCase(kase('MANQUANTE', '2'))).toBe('2*')
  })
  it('DISPENSEE : Disp. ; NON_CONCERNEE : vide', () => {
    expect(formatCase(kase('DISPENSEE', null))).toBe('Disp.')
    expect(formatCase(kase('NON_CONCERNEE', null, null))).toBe('')
  })
  it('colonne hétérogène : la note est suivie de SON barème, jamais ramenée sur 10', () => {
    const col = { bareme: null, baremeHeterogene: true }
    expect(formatCase(kase('NOTEE', '16', '20'), col)).toBe('16/20')
    expect(formatCase(kase('MANQUANTE', '4', '20'), col)).toBe('4/20*')
    expect(formatCase(kase('NOTEE', '8', '10'), { bareme: '10', baremeHeterogene: false })).toBe('8')
    expect(formatCase(kase('NOTEE', '8', '10'), { bareme: '10.00', baremeHeterogene: false })).toBe('8')
  })
})

describe('nombres (B7)', () => {
  it('null → —, jamais 0', () => {
    expect(formatMoyenne(null)).toBe('—')
    expect(formatTaux(null)).toBe('—')
  })
  it('moyennes à 2 décimales, sur Decimal', () => {
    expect(formatMoyenne('9.9999999999999999999')).toBe('10.00')
    expect(formatMoyenne('5.8333333333333333333')).toBe('5.83')
    expect(formatMoyenne('6.995')).toBe('7.00')
    expect(formatMoyenne('8')).toBe('8.00')
  })
  it('taux en pourcentage entier', () => {
    expect(formatTaux('0.33333333333333333333')).toBe(`33${NBSP}%`)
    expect(formatTaux('0.5')).toBe(`50${NBSP}%`)
    expect(formatTaux('0')).toBe(`0${NBSP}%`)
    expect(formatTaux('1')).toBe(`100${NBSP}%`)
    expect(formatTaux('0.125')).toBe(`13${NBSP}%`)
  })
  it('jour du serveur sans fuseau', () => {
    expect(formatJour('2026-12-30')).toBe('30/12/2026')
  })
})

describe('mentions (B5)', () => {
  it('les 5 libellés', () => {
    expect(LIBELLES_MENTION).toEqual({
      REUSSI: 'Réussi',
      ECHEC: 'Échec',
      INCOMPLET: 'Incomplet',
      NON_EVALUE: 'Non évalué',
      DISPENSE_ETAPE: 'Dispensé de l’étape',
    })
  })
  it('la couleur suit la mention, pas la moyenne', () => {
    const g = A.groupes[0]
    const cols = colonnesDuGroupe(g.matieres, null)
    // Même moyenne 8, mention différente : le ton suit la mention.
    for (const mention of ['REUSSI', 'ECHEC', 'INCOMPLET', 'NON_EVALUE', 'DISPENSE_ETAPE'] as const) {
      const e = { ...clone(g.eleves[0]), mention }
      expect(ligneDeleve(e, cols).ton).toBe(TONS_MENTION[mention])
      expect(ligneDeleve(e, cols).mention).toBe(LIBELLES_MENTION[mention])
    }
    const echecHaut = { ...clone(g.eleves[0]), mention: 'ECHEC' as const, moyenneArrondie: '9.00' }
    expect(ligneDeleve(echecHaut, cols).ton).toBe('erreur')
  })
  it('incomplet : moyenne affichée, rang —', () => {
    const l = ligneDeleve(A.groupes[0].eleves[2], colonnesDuGroupe(A.groupes[0].matieres, null))
    expect(l).toMatchObject({ rang: '—', moyenne: '3.50', lettre: 'E', mention: 'Incomplet', cases: ['8', '2*', '4'] })
  })
  it('lettre null → —', () => {
    const e = { ...clone(A.groupes[0].eleves[0]), lettre: null, mention: 'DISPENSE_ETAPE' as const, rang: null }
    expect(ligneDeleve(e, colonnesDuGroupe(A.groupes[0].matieres, null)).lettre).toBe('—')
  })
})

describe('colonnes (B3)', () => {
  const codes = new Map([
    ['fb0c0004-0000-4000-8000-000000000301', 'M1'],
    ['fb0c0004-0000-4000-8000-000000000302', 'M2'],
  ])
  it('code de la matière, nom si le code est absent', () => {
    const cols = colonnesDuGroupe(A.groupes[0].matieres, codes)
    expect(cols.map((c) => c.libelle)).toEqual(['M1', 'M2', 'VT-RC4 Matiere 3'])
    expect(colonnesDuGroupe(A.groupes[0].matieres, null).map((c) => c.libelle)).toEqual([
      'VT-RC4 Matiere 1',
      'VT-RC4 Matiere 2',
      'VT-RC4 Matiere 3',
    ])
  })
  it('barème et moyenne de colonne au barème retenu', () => {
    const cols = colonnesDuGroupe(A.groupes[0].matieres, null)
    expect(cols.map((c) => [c.bareme, c.moyenne])).toEqual([
      ['/20', '12.00'],
      ['/10', '5.33'],
      ['/10', '6.00'],
    ])
  })
  it('barème hétérogène : « /10 » et la moyenne sur 10', () => {
    const m = { ...clone(A.groupes[0].matieres[0]), baremeHeterogene: true, bareme: '20', moyenneClasse: '6.5', moyenneAuBareme: '9.9999999999999999999' }
    const [col] = colonnesDuGroupe([m], null)
    expect(col.bareme).toBe('/10')
    expect(col.moyenne).toBe('6.50')
    expect(legende(true).some((t) => t.startsWith('/10'))).toBe(true)
    expect(legende(false).some((t) => t.startsWith('/10'))).toBe(false)
  })
  it('regroupées R1, R2, R3, ordre du serveur dans chaque rubrique', () => {
    const [m1, m2, m3] = A.groupes[0].matieres
    const desordre = [
      { ...m3, classSubjectId: 'c', rubrique: 'R3' as const },
      { ...m1, classSubjectId: 'b', rubrique: 'R1' as const },
      { ...m2, classSubjectId: 'x', rubrique: 'R2' as const },
      { ...m1, classSubjectId: 'a', rubrique: 'R1' as const },
    ]
    expect(colonnesDuGroupe(desordre, null).map((c) => c.classSubjectId)).toEqual(['b', 'a', 'x', 'c'])
  })
})

describe('groupes (B2)', () => {
  const groupe = (filiere: GroupeRapport['filiere'], cle: string): GroupeRapport => ({ ...clone(A.groupes[0]), filiere, cle })
  it('aucun groupe', () => {
    expect(titresDesGroupes([])).toEqual([])
  })
  it('un seul groupe « none » : aucun titre', () => {
    expect(titresDesGroupes(A.groupes)).toEqual([null])
  })
  it('un seul groupe de filière : titre avec son code', () => {
    expect(titresDesGroupes([groupe({ trackId: 'fb0c0004-0000-4000-8000-000000000016', code: 'VRC4A' }, 't')])).toEqual(['Filière VRC4A'])
  })
  it('deux filières et « Sans filière », ordre du serveur', () => {
    expect(titresDesGroupes(B.groupes)).toEqual(['Filière VRC4A', 'Filière VRC4B', 'Sans filière'])
  })
  it('deux filières sans groupe « none »', () => {
    expect(titresDesGroupes(B.groupes.slice(0, 2))).toEqual(['Filière VRC4A', 'Filière VRC4B'])
  })
})

describe('vue complète (exemples du § 5)', () => {
  it('salle sans filière', () => {
    const v = construireVue(A, null)
    expect(v.ecole).toBe(ECOLE_PAR_DEFAUT)
    expect(v.classe).toBe('VT-RC4 Niveau A')
    expect(v.date).toBe('30/12/2026')
    expect(v.provisoire).toBe(false)
    expect(v.eleves).toBe(3)
    expect(v.groupes).toHaveLength(1)
    expect(v.groupes[0].synthese).toBeNull()
    expect(v.groupes[0].moyenne).toBe('5.83')
    expect(v.groupes[0].taux).toBe(`50${NBSP}%`)
    expect(v.groupes[0].lignes.map((l) => [l.rang, l.nom, l.moyenne, l.lettre, l.mention])).toEqual([
      ['1', 'Eleve-01', '8.00', 'B+', 'Réussi'],
      ['2', 'Eleve-02', '6.00', 'C', 'Échec'],
      ['—', 'Eleve-03', '3.50', 'E', 'Incomplet'],
    ])
    expect(Object.fromEntries(v.salle.chiffres.map((c) => [c.libelle, c.valeur]))).toEqual({
      Inscrits: '3',
      Évalués: '2',
      Réussis: '1',
      Échecs: '1',
      Incomplets: '1',
      'Non évalués': '0',
      'Dispensés de l’étape': '0',
      'Taux de réussite': `50${NBSP}%`,
      Moyenne: '5.83/10',
      Médiane: '6.00/10',
      Minimum: '3.50/10',
      Maximum: '8.00/10',
    })
    expect(v.salle.repartition.map((r) => `${r.libelle}=${r.valeur}`).join(' ')).toBe('A+=0 A=0 B+=1 B=0 C+=0 C=1 D=0 E=1')
    expect(v.salle.resume).toBe(`1/2 réussis (50${NBSP}%)`)
    expect(v.nomFichier).toBe('rapport_VT-RC4_Niveau_A_Etape_1_2026-12-30.pdf')
  })
  it('salle à deux filières : un tableau et une synthèse par groupe', () => {
    const v = construireVue(B, null)
    expect(v.groupes.map((g) => g.titre)).toEqual(['Filière VRC4A', 'Filière VRC4B', 'Sans filière'])
    expect(v.groupes.map((g) => g.synthese?.chiffres.find((c) => c.libelle === 'Moyenne')?.valeur)).toEqual([
      '4.89/10',
      '6.40/10',
      '5.25/10',
    ])
    expect(v.groupes[0].lignes.map((l) => l.moyenne)).toEqual(['5.63', '4.15'])
    expect(v.salle.chiffres.find((c) => c.libelle === 'Moyenne')?.valeur).toBe('5.36/10')
    expect(v.eleves).toBe(4)
  })
  it('PROVISOIRE, école renseignée, départs', () => {
    const r = clone(A)
    r.entete.statut = 'PROVISOIRE'
    r.entete.ecole = 'École fictive'
    r.departsACompleter = [
      { enrollmentId: 'fb0c0004-0000-4000-8000-000000009999', nom: 'Eleve-99', prenom: 'Fictif', codeFiliere: null, dateDepart: '2026-11-03' },
    ]
    const v = construireVue(r, null)
    expect(v.provisoire).toBe(true)
    expect(v.ecole).toBe('École fictive')
    expect(v.departs[0].texte).toBe('Eleve-99 Fictif (parti le 03/11/2026) : Départ à compléter, non compté')
  })
  it('statistiques null → —', () => {
    const r = clone(A)
    Object.assign(r.salle.statistiques, { moyenne: null, mediane: null, minimum: null, maximum: null, tauxReussite: null })
    const v = construireVue(r, null)
    expect(v.salle.chiffres.slice(7).map((c) => c.valeur)).toEqual(['—', '—', '—', '—', '—'])
  })
})

describe('nom de fichier (C5)', () => {
  it('aucun caractère interdit sous Windows', () => {
    const nom = nomDeFichierRapport('NS3 / A', 'Étape 1 : "blanc"?', '2026-12-30')
    expect(nom).toBe('rapport_NS3_A_Étape_1_blanc_2026-12-30.pdf')
    expect(nom).not.toMatch(/[<>:"/\\|?*]/)
  })
})
