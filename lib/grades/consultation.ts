/**
 * Consultation des notes : mise en forme des résultats du SERVEUR (GET /api/results).
 *
 * Fonctions pures, sans fetch ni React. Aucune moyenne n'est calculée ici (ADR-007 : le serveur
 * calcule, le frontend affiche) : moyenne d'élève, moyenne de classe et moyenne de matière sont celles
 * que le bulletin imprime, avec les mêmes composants retenus (classes d'examen), les mêmes dispenses et
 * la même population (élèves partis après l'étape compris, dispensés de l'étape exclus).
 *
 * Reste local, faute de champ dans /api/results : le rang, le statut et l'état des cases, selon les
 * règles du rapport de classe (D-107) ; et la mise au barème d'une moyenne de matière sur 10.
 */
import Decimal from 'decimal.js'
import { formatAverage } from '@/lib/bulletin/compute'
import type { ResultStep, ResultSubject, RoomResults } from '@/lib/api/results'

/** Ce que l'écran sait d'un élève (fetchEnrollments). */
export interface EleveConsulte {
  id: string
  trackId?: string | null
  track?: { code?: string | null } | null
  student: { studentCode: string; user: { firstname: string; lastname: string } }
}

export type EtatCase = 'NOTEE' | 'PARTIELLE' | 'MANQUANTE' | 'DISPENSEE'
export type StatutLigne = 'COMPLET' | 'INCOMPLET' | 'NON_EVALUE' | 'DISPENSE_ETAPE'

export interface CaseNote {
  etat: EtatCase
  /** Note dans le barème de la case ; null si manquante ou dispensée. */
  note: Decimal | null
  bareme: Decimal
}

export interface LigneConsultation {
  enrollmentId: string
  lastname: string
  firstname: string
  /** Code de la filière, null sans filière. */
  filiere: string | null
  /** Par affectation ; absente : la matière ne concerne pas l'élève à cette étape. */
  cases: Record<string, CaseNote>
  /** Moyenne d'étape exacte du serveur, sur 10. */
  moyenne: Decimal | null
  statut: StatutLigne
  rang: number | null
}

export interface MoyenneColonne {
  valeur: Decimal
  /** false : barèmes différents selon les élèves, moyenne donnée sur 10. */
  auBareme: boolean
}

export interface GrilleConsultation {
  lignes: LigneConsultation[]
  /** Affectations présentes dans les résultats d'au moins un élève affiché. */
  matieres: Set<string>
  moyennesColonnes: Record<string, MoyenneColonne | null>
  moyenneClasse: Decimal | null
  /** Le rang est donné dans la filière (au moins un élève affiché en a une). */
  rangParFiliere: boolean
  /** Élèves comptés (moyenne de classe, rang) mais non affichés : diplômés, ou partis après l'étape. */
  comptesNonAffiches: number
}

const dec = (v: string | null | undefined): Decimal | null => (v === null || v === undefined ? null : new Decimal(v))

/** Une case sans note au moins : même règle que le serveur (src/lib/results/missing.ts). */
function aUneNoteManquante(s: ResultSubject): boolean {
  if (s.state === 'exempted') return false
  return s.mode === 'global' ? s.state === 'missing' : s.sections.some((x) => x.state === 'missing')
}

function caseDe(s: ResultSubject): CaseNote {
  const bareme = new Decimal(s.denominator)
  if (s.state === 'exempted') return { etat: 'DISPENSEE', note: null, bareme }
  if (s.state === 'missing') return { etat: 'MANQUANTE', note: null, bareme }
  return { etat: aUneNoteManquante(s) ? 'PARTIELLE' : 'NOTEE', note: new Decimal(s.numerator), bareme }
}

/** Mêmes priorités que le rapport de classe : dispensé de l'étape, non évalué, incomplet, complet. */
export function statutDe(etape: ResultStep | undefined): StatutLigne {
  if (!etape) return 'NON_EVALUE'
  if (etape.exempted) return 'DISPENSE_ETAPE'
  if (etape.averageOrNull === null || !etape.subjects.some((s) => s.state === 'noted')) return 'NON_EVALUE'
  return etape.subjects.some(aUneNoteManquante) ? 'INCOMPLET' : 'COMPLET'
}

/**
 * Décimales gardées après la mise au barème. Le serveur rend une moyenne sur 10 à 15 décimales :
 * 1.208333333333333 × 30 / 10 = 3.624999999999999, qui s'imprimerait 3.62 au lieu de 3.63.
 */
const DECIMALES_MISE_AU_BAREME = 12

/** Moyenne sur 10 ramenée au barème de la colonne. */
export function auBareme(moyenneSur10: Decimal, bareme: Decimal): Decimal {
  return moyenneSur10.times(bareme).dividedBy(10).toDecimalPlaces(DECIMALES_MISE_AU_BAREME, Decimal.ROUND_HALF_UP)
}

/**
 * Rangs de la salle : sur la moyenne IMPRIMÉE, ex aequo 1, 1, 3, par filière ; élèves au statut
 * « complet » seulement. Population du SERVEUR, celle de la moyenne de classe et du rapport de classe :
 * un élève diplômé, ou parti après l'étape, garde son rang même s'il n'est pas affiché.
 */
function rangsDeLaSalle(resultats: RoomResults): Map<string, number> {
  const classes = resultats.students.flatMap((s) => {
    const etape = s.steps.find((st) => st.stepId === resultats.stepId)
    const moyenne = dec(etape?.averageOrNull)
    if (!s.countedInClassAverage || moyenne === null || statutDe(etape) !== 'COMPLET') return []
    return [{ id: s.enrollmentId, filiere: s.trackId, imprimee: new Decimal(formatAverage(moyenne)) }]
  })
  return new Map(
    classes.map((e) => [e.id, 1 + classes.filter((x) => x.filiere === e.filiere && x.imprimee.gt(e.imprimee)).length]),
  )
}

export function construireGrille(resultats: RoomResults, eleves: readonly EleveConsulte[]): GrilleConsultation {
  const parInscription = new Map(resultats.students.map((s) => [s.enrollmentId, s]))
  const etapeDe = (enrollmentId: string) =>
    parInscription.get(enrollmentId)?.steps.find((st) => st.stepId === resultats.stepId)

  const rangs = rangsDeLaSalle(resultats)
  const matieres = new Set<string>()
  const lignes: LigneConsultation[] = eleves.map((e) => {
    const etape = etapeDe(e.id)
    const cases: Record<string, CaseNote> = {}
    for (const s of etape?.subjects ?? []) {
      cases[s.classSubjectId] = caseDe(s)
      matieres.add(s.classSubjectId)
    }
    return {
      enrollmentId: e.id,
      lastname: e.student.user.lastname,
      firstname: e.student.user.firstname,
      filiere: e.trackId ? (e.track?.code ?? null) : null,
      cases,
      moyenne: dec(etape?.averageOrNull),
      statut: statutDe(etape),
      rang: rangs.get(e.id) ?? null,
    }
  })
  lignes.sort((a, b) => `${a.lastname} ${a.firstname}`.localeCompare(`${b.lastname} ${b.firstname}`, 'fr'))

  const classe = resultats.classAverages.all
  const comptes = resultats.students.filter((s) => s.countedInClassAverage)
  const moyennesColonnes: GrilleConsultation['moyennesColonnes'] = {}
  for (const id of matieres) {
    const surDix = dec(classe.subjects[id])
    if (surDix === null) {
      moyennesColonnes[id] = null
      continue
    }
    const baremes = new Set<string>()
    for (const s of comptes) {
      const m = etapeDe(s.enrollmentId)?.subjects.find((x) => x.classSubjectId === id)
      if (m && m.state !== 'exempted') baremes.add(new Decimal(m.denominator).toFixed())
    }
    const unique = baremes.size === 1 ? new Decimal([...baremes][0]) : null
    moyennesColonnes[id] = unique ? { valeur: auBareme(surDix, unique), auBareme: true } : { valeur: surDix, auBareme: false }
  }

  const affiches = new Set(eleves.map((e) => e.id))
  return {
    lignes,
    matieres,
    moyennesColonnes,
    moyenneClasse: dec(classe.step),
    rangParFiliere: eleves.some((e) => Boolean(e.trackId)),
    comptesNonAffiches: comptes.filter((s) => !affiches.has(s.enrollmentId)).length,
  }
}

/** Libellés du statut, ceux du rapport de classe. */
export const LIBELLE_STATUT: Record<StatutLigne, string> = {
  COMPLET: 'Complet',
  INCOMPLET: 'Incomplet',
  NON_EVALUE: 'Non évalué',
  DISPENSE_ETAPE: 'Dispensé de l’étape',
}
