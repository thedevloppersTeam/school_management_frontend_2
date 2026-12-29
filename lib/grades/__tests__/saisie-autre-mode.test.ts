/**
 * Lot C, complément Q1 (décision d'Edy du 2026-12-28) : grille par matière, la
 * saisie en attente dans le mode NON affiché (« Note globale » ou « Par
 * sections », libellés de l'écran) n'est jamais envoyée, est conservée après la
 * relecture (succès comme échec, valeurs invalides comprises) et est signalée
 * dans le compte rendu. Données fictives.
 */
import { describe, expect, it } from 'vitest'
import {
  casesModifiees,
  cleParMatiere,
  compteRendu,
  nombreNonEnregistrees,
  reprendreApresRelecture,
  saisieApresRelecture,
  type CaseConservee,
  type NoteEnBase,
} from '@/lib/grades/saisie-conservee'

const GLOBAL = 'Note globale'
const SECTIONS = 'Par sections'
const note = (id: string, score: number): NoteEnBase => ({ id, score })

describe('mode affiché enregistré, saisie en attente dans l’autre mode', () => {
  it('affiché Note globale, attente en Par sections : conservée et signalée', () => {
    const envoyees = [{ cle: cleParMatiere('e1'), valeur: '8' }]
    const conservees: CaseConservee[] = [{ cle: cleParMatiere('e1', 's1'), value: '2,5', isValid: true }]
    const relue = new Map([[cleParMatiere('e1'), note('g1', 8)]])
    const reprise = reprendreApresRelecture(envoyees, relue)

    const saisie = saisieApresRelecture(relue, reprise, conservees)
    expect(saisie.get('e1')).toEqual({ value: '8', isValid: true })
    expect(saisie.get('e1::s1')).toEqual({ value: '2,5', isValid: true })

    const n = nombreNonEnregistrees(conservees, relue)
    expect(n).toBe(1)
    const c = compteRendu({ relue: true, restantes: reprise.restantes }, [], {
      modes: { affiche: GLOBAL, autre: SECTIONS, nonEnregistrees: n },
    })
    expect(c.succes).toBe(true)
    expect(c.texte).toBe('Les notes saisies en mode Note globale sont bien enregistrées.')
    expect(c.texte).not.toMatch(/Toutes/)
    expect(c.avertissement).toBe(
      "1 note saisie en mode Par sections n'est pas enregistrée. Changez de mode pour la vérifier.",
    )
    expect(c.causes).toEqual([])
  })

  it('affiché Par sections, attente en Note globale : conservée et signalée (pluriel)', () => {
    const envoyees = [{ cle: cleParMatiere('e1', 's1'), valeur: '3' }]
    const conservees: CaseConservee[] = [
      { cle: cleParMatiere('e1'), value: '7,25', isValid: true },
      { cle: cleParMatiere('e2'), value: '', isValid: true }, // suppression non envoyée
    ]
    const relue = new Map([[cleParMatiere('e1', 's1'), note('g1', 3)], [cleParMatiere('e2'), note('g2', 6)]])
    const reprise = reprendreApresRelecture(envoyees, relue)

    const saisie = saisieApresRelecture(relue, reprise, conservees)
    expect(saisie.get('e1')?.value).toBe('7,25')
    expect(saisie.get('e2')?.value).toBe('')
    expect(saisie.get('e1::s1')?.value).toBe('3')

    const c = compteRendu({ relue: true, restantes: 0 }, [], {
      modes: { affiche: SECTIONS, autre: GLOBAL, nonEnregistrees: nombreNonEnregistrees(conservees, relue) },
    })
    expect(c.texte).toBe('Les notes saisies en mode Par sections sont bien enregistrées.')
    expect(c.avertissement).toBe(
      '2 notes saisies en mode Note globale ne sont pas enregistrées. Changez de mode pour les vérifier.',
    )
  })
})

describe('échec du mode affiché, saisie en attente dans l’autre mode', () => {
  it('les deux saisies restent, le compte rendu nomme les deux', () => {
    const envoyees = [{ cle: cleParMatiere('e1'), valeur: '9' }]
    const conservees: CaseConservee[] = [{ cle: cleParMatiere('e1', 's1'), value: '1', isValid: true }]
    const relue = new Map<string, NoteEnBase>()
    const reprise = reprendreApresRelecture(envoyees, relue)

    const saisie = saisieApresRelecture(relue, reprise, conservees)
    expect(saisie.get('e1')?.value).toBe('9')
    expect(saisie.get('e1::s1')?.value).toBe('1')

    const c = compteRendu({ relue: true, restantes: reprise.restantes }, ['Serveur injoignable'], {
      modes: { affiche: GLOBAL, autre: SECTIONS, nonEnregistrees: nombreNonEnregistrees(conservees, relue) },
    })
    expect(c.succes).toBe(false)
    expect(c.texte).toMatch(/^1 note n'est pas enregistrée/)
    expect(c.avertissement).toMatch(/^1 note saisie en mode Par sections/)
  })

  it('relecture en échec : toutes les cases conservées sont signalées', () => {
    const conservees: CaseConservee[] = [
      { cle: 'e1::s1', value: '1', isValid: true },
      { cle: 'e2::s1', value: '2', isValid: true },
    ]
    const c = compteRendu({ relue: false }, [], {
      raisonRelecture: 'réseau coupé',
      modes: { affiche: GLOBAL, autre: SECTIONS, nonEnregistrees: nombreNonEnregistrees(conservees, null) },
    })
    expect(c.avertissement).toMatch(/^2 notes saisies en mode Par sections/)
  })
})

describe('valeur invalide conservée dans l’autre mode', () => {
  it('garde sa valeur, son erreur, et compte comme non enregistrée', () => {
    const conservees: CaseConservee[] = [
      { cle: 'e1::s1', value: '25', isValid: false, error: 'La note dépasse le barème' },
    ]
    const relue = new Map([['e1', note('g1', 8)]])
    const saisie = saisieApresRelecture(relue, { remises: new Map() }, conservees)
    expect(saisie.get('e1::s1')).toEqual({ value: '25', isValid: false, error: 'La note dépasse le barème' })
    expect(nombreNonEnregistrees(conservees, relue)).toBe(1)
  })
})

describe('casesModifiees : ce qui est conservé du mode non affiché', () => {
  it('valeur invalide, création, modification, suppression ; pas une case égale à la base', () => {
    const base = new Map([['a', note('ga', 5)], ['b', note('gb', 5)], ['c', note('gc', 5)]])
    const cases = casesModifiees(
      [
        ['a', { value: '5,0', isValid: true }],   // égale à la base
        ['b', { value: '6', isValid: true }],     // modification
        ['c', { value: '', isValid: true }],      // suppression
        ['d', { value: '', isValid: true }],      // vide, rien en base
        ['e', { value: '4', isValid: true }],     // création
        ['f', { value: '1,3', isValid: false, error: 'pas de 0,25' }],
      ],
      base,
    )
    expect(cases.map((c) => c.cle)).toEqual(['b', 'c', 'e', 'f'])
    expect(cases[3]).toEqual({ cle: 'f', value: '1,3', isValid: false, error: 'pas de 0,25' })
  })
})

describe('Q4 : succès après une réponse perdue', () => {
  it('« Toutes les notes sont bien enregistrées. », sans raison', () => {
    const c = compteRendu({ relue: true, restantes: 0 }, ['Serveur injoignable'])
    expect(c.texte).toBe('Toutes les notes sont bien enregistrées.')
    expect(c.causes).toEqual([])
    expect(c.avertissement).toBeNull()
  })
})
