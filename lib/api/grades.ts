import { parseDecimal } from '@/lib/decimal'
import { assertStorableScore } from '@/lib/grades/score-input'
import { readBulkCreateCounts, type BulkCreateCounts } from '@/lib/grades/save-summary'
import { normaliserAccepteNotes } from '@/lib/grades/accepte-notes'
import { ApiError } from '@/lib/client-fetch'
// Lot A : un 401 de ces appels directs verrouille l'onglet (fenêtre de
// reconnexion) ; la saisie de la grille reste en mémoire.
import { signalerSiExpiree } from '@/lib/session/gestionnaire'

export interface ApiSubjectSection {
  id: string
  name: string
  code: string
  maxScore: number
  displayOrder: number
}

export interface ApiSubject {
  id: string
  name: string
  code: string
  maxScore: number
  coefficient: number
  hasSections: boolean
  sections: ApiSubjectSection[]
  rubric?: { id: string; name: string; code: string } | null
}

export interface ApiTrack {
  id: string
  code: string
  name: string
}

export interface ApiClassSubject {
  id: string
  subjectId: string
  classSessionId: string
  coefficientOverride: number | null
  /** Note max propre à cette affectation (par filière). null = celle de la matière. */
  maxScoreOverride: number | null
  /** null = matière du tronc commun ; sinon matière d'examen officiel de cette filière */
  trackId: string | null
  track?: ApiTrack | null
  subject: ApiSubject
  /**
   * Décidé par le SERVEUR : une note peut-elle compter pour un élève de la
   * portée de cette affectation. Toujours renseigné après fetchClassSubjects
   * (absent dans la réponse d'un ancien serveur = true). Lire avec
   * `accepteNotes()` de lib/grades/accepte-notes.ts ; ne jamais le recalculer
   * depuis le type de classe ou la filière (ADR-007).
   */
  accepteNotes?: boolean
}

/** Note max effective d'une affectation : l'override s'il existe, sinon celle de la matière. */
export function effectiveMaxScore(cs: ApiClassSubject): number {
  return cs.maxScoreOverride != null ? cs.maxScoreOverride : cs.subject.maxScore
}

export interface ApiEnrollmentStudent {
  id: string
  studentCode: string
  nisu?: string | null
  user: { id: string; firstname: string; lastname: string }
}

export interface ApiEnrollment {
  id: string
  status: string
  /** Départ (D-22) : date, dernière étape suivie. Renseignés pour une inscription DROPPED complète. */
  leftAt?: string | null
  lastAttendedStepId?: string | null
  /** Filière de l'élève (obligatoire en classe terminale, null sinon) */
  trackId?: string | null
  track?: ApiTrack | null
  student: ApiEnrollmentStudent
}

export interface ApiGrade {
  id: string
  enrollmentId: string
  classSubjectId: string
  sectionId: string | null
  stepId: string
  studentScore: number
  gradeType: 'EXAM' | 'HOMEWORK' | 'ORAL'
  comment?: string | null
}

export interface CreateGradePayload {
  enrollmentId: string
  classSubjectId: string
  sectionId?: string
  stepId: string
  studentScore: number
  gradeType: 'EXAM' | 'HOMEWORK' | 'ORAL'
  comment?: string
}

// ── Portée des matières (filière) ─────────────────────────────────────────────
// 'common' = tronc commun (trackId null) — concerne TOUS les élèves de la salle.
// 'exam'   = examen officiel — uniquement les matières de la filière de l'élève.
// 'all'    = les deux (vue de saisie).
export type SubjectScope = 'common' | 'exam' | 'all'

/**
 * Matières visibles pour un élève selon la portée.
 * Un élève ne voit JAMAIS les matières d'examen d'une autre filière que la sienne.
 */
export function filterSubjectsByScope(
  classSubjects: ApiClassSubject[],
  scope: SubjectScope,
  studentTrackId: string | null | undefined,
): ApiClassSubject[] {
  return classSubjects.filter((cs) => {
    const isCommon = cs.trackId == null
    if (scope === 'common') return isCommon
    const isOwnExam = !isCommon && !!studentTrackId && cs.trackId === studentTrackId
    if (scope === 'exam') return isOwnExam
    return isCommon || isOwnExam // 'all'
  })
}

// ── Fetch class subjects — normalise les Decimal Prisma ───────────────────────

export async function fetchClassSubjects(classSessionId: string): Promise<ApiClassSubject[]> {
  const res = await fetch(`/api/class-subjects?classSessionId=${classSessionId}`, {
    credentials: 'include',
  })
  signalerSiExpiree(res.status)
  if (!res.ok) throw new Error('Impossible de charger les matières')
  const data = await res.json()

  return data.map((cs: ApiClassSubject) => ({
    ...cs,
    // Lecteur tolérant : seul un `false` explicite ferme la saisie (voir
    // normaliserAccepteNotes pour le traitement d'une valeur non booléenne).
    accepteNotes: normaliserAccepteNotes((cs as { accepteNotes?: unknown }).accepteNotes),
    coefficientOverride: cs.coefficientOverride != null ? parseDecimal(cs.coefficientOverride) : null,
    maxScoreOverride: cs.maxScoreOverride != null ? parseDecimal(cs.maxScoreOverride) : null,
    subject: {
      ...cs.subject,
      maxScore:    parseDecimal(cs.subject.maxScore) ?? 0,
      coefficient: parseDecimal(cs.subject.coefficient) ?? 1,
      sections: (cs.subject.sections || []).map(sec => ({
        ...sec,
        maxScore: parseDecimal(sec.maxScore) ?? 0,
      }))
    }
  }))
}

// ── Fetch enrollments ─────────────────────────────────────────────────────────

export async function fetchEnrollments(classSessionId: string): Promise<ApiEnrollment[]> {
  const res = await fetch(`/api/enrollments?classSessionId=${classSessionId}&status=ACTIVE`, {
    credentials: 'include',
  })
  signalerSiExpiree(res.status)
  if (!res.ok) throw new Error('Impossible de charger les élèves')
  return res.json()
}

/**
 * Inscriptions proposées en SAISIE (notes, comportement — D-22) : ACTIVE et
 * DROPPED. Un élève parti n'est ensuite proposé qu'aux étapes ≤ sa dernière
 * étape suivie (lib/departures/presence.ts, presentAtStep). La consultation, la
 * progression et les effectifs gardent fetchEnrollments (ACTIVE seulement).
 */
export async function fetchEntryEnrollments(classSessionId: string): Promise<ApiEnrollment[]> {
  const res = await fetch(`/api/enrollments?classSessionId=${classSessionId}`, {
    credentials: 'include',
  })
  signalerSiExpiree(res.status)
  if (!res.ok) throw new Error('Impossible de charger les élèves')
  const rows = (await res.json()) as ApiEnrollment[]
  return rows.filter((e) => e.status === 'ACTIVE' || e.status === 'DROPPED')
}

// ── Fetch grades — normalise studentScore ─────────────────────────────────────

export async function fetchGradesForClassSubjectStep(
  classSubjectId: string,
  stepId: string
): Promise<ApiGrade[]> {
  const res = await fetch(`/api/grades/class-subject/${classSubjectId}/step/${stepId}`, {
    credentials: 'include',
  })
  signalerSiExpiree(res.status)
  if (!res.ok) throw new Error('Impossible de charger les notes')
  const data = await res.json()

  return data.map((g: ApiGrade) => ({
    ...g,
    studentScore: parseDecimal(g.studentScore) ?? 0,
  }))
}

// ── Bulk create grades ────────────────────────────────────────────────────────

// Les erreurs sont levées en ApiError avec le corps JSON : son `code` (règle
// enfreinte, ex. LOT_CASE_EN_DOUBLE, NOTE_HORS_BAREME) est traduit par
// toMessage (lib/errors.ts). Succès : compteurs `created` / `replaced` du
// serveur, ou null si le serveur ne les fournit pas.

export async function bulkCreateGrades(grades: CreateGradePayload[]): Promise<BulkCreateCounts | null> {
  grades.forEach((g, i) =>
    assertStorableScore(g.studentScore, `grades[${i}]`),
  )

  const res = await fetch('/api/grades/bulk-create', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grades }),
  })
  const data = await res.json().catch(() => null)
  signalerSiExpiree(res.status)
  if (!res.ok) {
    throw new ApiError(res.status, '/api/grades/bulk-create', data?.message ?? "Erreur lors de l'enregistrement des notes", data)
  }
  return readBulkCreateCounts(data)
}

// ── Delete an existing grade ──────────────────────────────────────────────────
// Effacer une note déjà enregistrée = la retirer complètement (pas un 0) :
// elle ne doit plus exister, comme si elle n'avait jamais été saisie.

export async function deleteGrade(gradeId: string): Promise<void> {
  const res = await fetch(`/api/grades/delete/${gradeId}`, {
    method: 'POST',
    credentials: 'include',
  })
  signalerSiExpiree(res.status)
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, `/api/grades/delete/${gradeId}`, data?.message ?? 'Erreur lors de la suppression de la note', data)
  }
}

// ── Update an existing grade ──────────────────────────────────────────────────

export async function updateGrade(
  gradeId: string,
  studentScore: number,
  gradeType: 'EXAM' | 'HOMEWORK' | 'ORAL' = 'EXAM'
): Promise<void> {
  assertStorableScore(studentScore, `note ${gradeId}`)

  const res = await fetch(`/api/grades/update/${gradeId}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ studentScore, gradeType }),
  })
  signalerSiExpiree(res.status)
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, `/api/grades/update/${gradeId}`, data?.message ?? "Erreur lors de la mise à jour de la note", data)
  }
}