/**
 * Lot C (E85) : saisie conservée après un enregistrement en échec
 * (lib/grades/saisie-conservee.ts). Règles R1 à R7 et R10 de la mission.
 * Données fictives seulement.
 */
import { describe, expect, it } from 'vitest'
import {
  RAISON_BASE_DIFFERENTE,
  baseParCle,
  cleParEleve,
  cleParMatiere,
  compteRendu,
  envoyerPuisRelire,
  estEnAttente,
  memeContexte,
  regrouperCauses,
  reprendreApresRelecture,
  repriseApplicable,
  valeursApresRelecture,
  type NoteEnBase,
} from '@/lib/grades/saisie-conservee'

const note = (id: string, score: number): NoteEnBase => ({ id, score })
const base = (entrees: Array<[string, NoteEnBase]>) => new Map(entrees)

describe('estEnAttente', () => {
  it('création : en attente tant que la base est vide', () => {
    expect(estEnAttente('8', undefined)).toBe(true)
  })
  it('valeur égale en base : plus en attente (R3)', () => {
    expect(estEnAttente('8', note('g', 8))).toBe(false)
  })
  it('virgule décimale : « 12,5 » égale 12,5 en base', () => {
    expect(estEnAttente('12,5', note('g', 12.5))).toBe(false)
    expect(estEnAttente('12,25', note('g', 12.5))).toBe(true)
  })
  it('case vidée : en attente tant que la note existe en base (R4)', () => {
    expect(estEnAttente('', note('g', 8))).toBe(true)
    expect(estEnAttente('  ', undefined)).toBe(false)
  })
  it('valeur différente en base : en attente (R5)', () => {
    expect(estEnAttente('8', note('g', 9))).toBe(true)
  })
})

describe('reprendreApresRelecture', () => {
  it('création échouée : la saisie est remise, en attente (R1)', () => {
    const r = reprendreApresRelecture([{ cle: 'e1', valeur: '7,75' }], base([]))
    expect([...r.remises]).toEqual([['e1', '7,75']])
    expect(r.restantes).toBe(1)
  })

  it('modification échouée : la saisie est remise par-dessus l’ancienne valeur', () => {
    const r = reprendreApresRelecture([{ cle: 'e1', valeur: '9' }], base([['e1', note('g1', 6)]]))
    expect(r.remises.get('e1')).toBe('9')
  })

  it('réponse perdue après écriture : la base porte la saisie, plus rien en attente (R3)', () => {
    const r = reprendreApresRelecture(
      [{ cle: 'e1', valeur: '9' }, { cle: 'e2', valeur: '4,5' }],
      base([['e1', note('g1', 9)], ['e2', note('g2', 4.5)]]),
    )
    expect(r.restantes).toBe(0)
    expect(r.remises.size).toBe(0)
  })

  it('suppression échouée : la case reste vide et en attente (R4)', () => {
    const r = reprendreApresRelecture([{ cle: 'e1', valeur: '' }], base([['e1', note('g1', 6)]]))
    expect(r.remises.get('e1')).toBe('')
    expect(r.restantes).toBe(1)
  })

  it('suppression faite mais réponse perdue : plus en attente (R4)', () => {
    const r = reprendreApresRelecture([{ cle: 'e1', valeur: '' }], base([]))
    expect(r.restantes).toBe(0)
  })

  it('même case modifiée ailleurs entre-temps : la saisie reste affichée et en attente (R5)', () => {
    const r = reprendreApresRelecture([{ cle: 'e1', valeur: '8' }], base([['e1', note('g-autre', 5)]]))
    expect(r.remises.get('e1')).toBe('8')
    expect(r.restantes).toBe(1)
  })

  it('échec partiel : seules les cases encore en attente sont remises (R2)', () => {
    const envoyees = [
      { cle: 'e1', valeur: '8' },   // création passée
      { cle: 'e2', valeur: '6' },   // modification en échec
      { cle: 'e3', valeur: '' },    // suppression passée
      { cle: 'e4', valeur: '' },    // suppression en échec
    ]
    const relue = base([['e1', note('g1', 8)], ['e2', note('g2', 3)], ['e4', note('g4', 2)], ['e5', note('g5', 10)]])
    const r = reprendreApresRelecture(envoyees, relue)
    expect([...r.remises].sort()).toEqual([['e2', '6'], ['e4', '']])
    expect(r.restantes).toBe(2)
  })

  it('sous-matières : chaque case est jugée seule', () => {
    const envoyees = [
      { cle: cleParMatiere('e1', 's1'), valeur: '3' },
      { cle: cleParMatiere('e1', 's2'), valeur: '2,25' },
    ]
    const relue = base([[cleParMatiere('e1', 's1'), note('g1', 3)]])
    const r = reprendreApresRelecture(envoyees, relue)
    expect([...r.remises]).toEqual([['e1::s2', '2,25']])
  })
})

describe('saisie par élève (défaut 5 : notes périmées après Promise.all)', () => {
  it('une suppression déjà faite n’est plus en attente : elle ne sera pas renvoyée', () => {
    const maths = cleParEleve('cs-maths')
    const dictee = cleParEleve('cs-francais', 's-dictee')
    const envoyees = [
      { cle: maths, valeur: '' },        // suppression passée avant l'échec
      { cle: dictee, valeur: '4,75' },   // modification en échec
    ]
    const relue = base([[dictee, note('g-d', 3)]])
    const r = reprendreApresRelecture(envoyees, relue)
    expect([...r.remises]).toEqual([[dictee, '4,75']])
    expect(Object.fromEntries(valeursApresRelecture(relue, r))).toEqual({ [dictee]: '4,75' })
  })
})

describe('valeursApresRelecture', () => {
  it('toute case non remise montre la valeur de la base (R2)', () => {
    const relue = base([['e1', note('g1', 8)], ['e2', note('g2', 3)], ['e4', note('g4', 2)]])
    const reprise = reprendreApresRelecture([{ cle: 'e2', valeur: '6,5' }, { cle: 'e4', valeur: '' }, { cle: 'e9', valeur: '1' }], relue)
    const v = valeursApresRelecture(relue, reprise)
    expect(Object.fromEntries(v)).toEqual({ e1: '8', e2: '6,5', e4: '', e9: '1' })
  })
})

describe('clés et base', () => {
  it('par matière : élève, ou élève::sous-matière', () => {
    expect(cleParMatiere('e1', null)).toBe('e1')
    expect(cleParMatiere('e1', 's1')).toBe('e1::s1')
  })
  it('par élève : matière, ou matière::sous-matière', () => {
    expect(cleParEleve('cs1')).toBe('cs1')
    expect(cleParEleve('cs1', 's1')).toBe('cs1::s1')
  })
  it('baseParCle indexe les notes relues', () => {
    const b = baseParCle(
      [{ id: 'g1', studentScore: 8, sectionId: null, enrollmentId: 'e1' }, { id: 'g2', studentScore: 2.5, sectionId: 's1', enrollmentId: 'e1' }],
      (g) => cleParMatiere(g.enrollmentId, g.sectionId),
    )
    expect(b.get('e1')).toEqual({ id: 'g1', score: 8 })
    expect(b.get('e1::s1')).toEqual({ id: 'g2', score: 2.5 })
  })
})

describe('memeContexte (R10)', () => {
  it('même salle, matière, étape : oui', () => {
    expect(memeContexte({ salle: 'a', matiere: 'm', etape: 'p' }, { salle: 'a', matiere: 'm', etape: 'p' })).toBe(true)
  })
  it('une seule différence : non', () => {
    expect(memeContexte({ salle: 'a', matiere: 'm', etape: 'p' }, { salle: 'a', matiere: 'm', etape: 'q' })).toBe(false)
    expect(memeContexte({ eleve: 'e1', etape: 'p' }, { eleve: 'e2', etape: 'p' })).toBe(false)
  })
  it('null et absent se valent', () => {
    expect(memeContexte({ salle: null }, {})).toBe(true)
  })
})

describe('repriseApplicable (R9, R10)', () => {
  const ctx = { salle: 'a', matiere: 'm', etape: 'p' }
  const relue: unknown[] = []

  it('la relecture de l’enregistrement, même contexte : appliquée, mode gardé (R9)', () => {
    expect(repriseApplicable({ notes: relue, contexte: ctx }, relue, { ...ctx })).toBe(true)
  })
  it('réponse tardive : un autre chargement (autre tableau) la périme (R10)', () => {
    expect(repriseApplicable({ notes: relue, contexte: ctx }, [], ctx)).toBe(false)
  })
  it('autre matière ou autre étape : jamais remise (R10)', () => {
    expect(repriseApplicable({ notes: relue, contexte: ctx }, relue, { ...ctx, matiere: 'm2' })).toBe(false)
    expect(repriseApplicable({ notes: relue, contexte: ctx }, relue, { ...ctx, etape: 'p2' })).toBe(false)
  })
  it('pas de reprise : rien à appliquer, mode recalculé', () => {
    expect(repriseApplicable(null, relue, ctx)).toBe(false)
  })
})

describe('envoyerPuisRelire (R1)', () => {
  it('relit seulement après la fin de TOUTES les opérations, même après un échec rapide', async () => {
    const journal: string[] = []
    let finirLente: () => void = () => {}
    const lente = () => new Promise<void>((res) => { finirLente = () => { journal.push('lente'); res() } })
    const rapideEnEchec = () => { journal.push('échec'); return Promise.reject(new Error('503')) }
    const promesse = envoyerPuisRelire(
      [rapideEnEchec, lente],
      async () => { journal.push('relecture'); return [] },
      (e) => (e as Error).message,
    )
    await Promise.resolve()
    await Promise.resolve()
    expect(journal).toEqual(['échec'])
    finirLente()
    const r = await promesse
    expect(journal).toEqual(['échec', 'lente', 'relecture'])
    expect(r.raisonsEchec).toEqual(['503'])
    expect(r.reussies).toBe(1)
    expect(r.relecture).toEqual({ ok: true, notes: [] })
  })

  it('relecture en échec : rapportée, sans lever', async () => {
    const r = await envoyerPuisRelire(
      [() => Promise.reject(new Error('504'))],
      () => Promise.reject(new Error('réseau coupé')),
      (e) => (e as Error).message,
    )
    expect(r.relecture).toEqual({ ok: false, raison: 'réseau coupé' })
    expect(r.raisonsEchec).toEqual(['504'])
    expect(r.reussies).toBe(0)
  })
})

describe('compteRendu (R6, R7)', () => {
  it('reste 0 après relecture : succès, même avec des réponses en échec', () => {
    const c = compteRendu({ relue: true, restantes: 0 }, ['réponse perdue'])
    expect(c.succes).toBe(true)
    expect(c.causes).toEqual([])
  })

  it('reste N : pluriel et raison de l’échec', () => {
    const c = compteRendu({ relue: true, restantes: 3 }, ['Serveur injoignable', 'Serveur injoignable', 'Note hors barème'])
    expect(c.succes).toBe(false)
    expect(c.texte).toBe("3 notes ne sont pas enregistrées. Elles sont toujours à l'écran. Enregistrez à nouveau.")
    expect(c.causes).toEqual([
      { raison: 'Serveur injoignable', nombre: 2 },
      { raison: 'Note hors barème', nombre: 1 },
    ])
  })

  it('reste 1 : singulier', () => {
    const c = compteRendu({ relue: true, restantes: 1 }, ['Serveur injoignable'])
    expect(c.texte).toBe("1 note n'est pas enregistrée. Elle est toujours à l'écran. Enregistrez à nouveau.")
  })

  it('reste N sans opération refusée : la raison dit que la base diffère', () => {
    expect(compteRendu({ relue: true, restantes: 1 }, []).causes).toEqual([{ raison: RAISON_BASE_DIFFERENTE, nombre: 1 }])
  })

  it('relecture en échec : ni « aucune note enregistrée » ni « écran à jour » (R6)', () => {
    const c = compteRendu({ relue: false }, ['Serveur injoignable'], { raisonRelecture: 'Impossible de charger les notes' })
    expect(c.succes).toBe(false)
    expect(c.texte).toMatch(/n'a pas pu être vérifié/)
    expect(c.texte).not.toMatch(/Aucune note/i)
    expect(c.texte).not.toMatch(/recharg/i)
    expect(c.causes.map((x) => x.raison)).toEqual(['Impossible de charger les notes', 'Serveur injoignable'])
  })

  it('aucun message ne dit « Aucune note n’a été enregistrée » ni que la grille a été rechargée', () => {
    for (const c of [
      compteRendu({ relue: true, restantes: 2 }, ['x', 'x']),
      compteRendu({ relue: false }, ['x']),
    ]) {
      expect(`${c.titre} ${c.texte}`).not.toMatch(/Aucune note|rechargée|bien enregistrées/)
    }
  })
})

describe('regrouperCauses', () => {
  it('raisons distinctes, ordre d’apparition', () => {
    expect(regrouperCauses(['b', 'a', 'b'])).toEqual([{ raison: 'b', nombre: 2 }, { raison: 'a', nombre: 1 }])
  })
})
