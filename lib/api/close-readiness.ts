/**
 * État de chaque salle avant la clôture d'une étape (fenêtre de clôture).
 *
 *  - notes attendues, saisies et statut : calculés par le SERVEUR
 *    (lib/api/avancement-saisie.ts), les mêmes que l'onglet Avancement ;
 *  - NISU mal formés (DR-001) et matières sans rubrique (DR-003) : comptés ici,
 *    sur les inscriptions et les affectations de la salle.
 *
 * Une lecture en échec lève une erreur : la clôture verrouille les notes, elle
 * ne doit pas se décider sur des zéros qui remplacent une panne.
 */
import type { ApiClassSubject, ApiEnrollment } from './grades'
import { avancementDeLaSalle, fetchAvancementSaisie } from './avancement-saisie'
import { clientFetch } from '@/lib/client-fetch'
import type { StatutAvancement } from '@/lib/classes/avancement'
import { isNisuValid } from '@/lib/nisu'

/** Salle de l'année (class_sessions). */
export interface InputClassroom {
  id:      string  // = classSessionId
  name:    string
  levelId: string  // = classTypeId (pour déduire className)
}

export interface InputLevel {
  id:   string  // = classTypeId
  name: string
}

/** Une ligne de `ClosePeriodModal`. */
export interface ClassroomStatus {
  className:           string
  classroomName:       string
  sessionId:           string
  gradesEntered:       number
  totalGrades:         number
  studentsWithoutNisu: number
  unmappedSubjects:    number
  status:              StatutAvancement
}

/** Inscriptions hors des contrôles : annulées, transférées, parties. */
const HORS_CONTROLE = new Set(['CANCELLED', 'TRANSFERRED', 'DROPPED'])

/** Statut de toutes les salles pour une étape, trié par classe puis salle. */
export async function computeClassroomStatuses(
  classrooms: InputClassroom[],
  levels:     InputLevel[],
  yearId:     string,
  stepId:     string,
): Promise<ClassroomStatus[]> {
  if (!stepId || classrooms.length === 0) return []
  const levelById = new Map(levels.map(l => [l.id, l]))
  const avancements = await fetchAvancementSaisie(yearId, stepId)

  const statuses = await Promise.all(
    classrooms.map(async (c): Promise<ClassroomStatus> => {
      const { attendues, saisies, statut } = avancementDeLaSalle(avancements, c.id)
      const [subjects, enrollments] = await Promise.all([
        clientFetch<ApiClassSubject[]>(`/api/class-subjects?classSessionId=${c.id}`),
        clientFetch<ApiEnrollment[]>(`/api/enrollments?classSessionId=${c.id}`),
      ])
      return {
        className:     levelById.get(c.levelId)?.name ?? '—',
        classroomName: c.name,
        sessionId:     c.id,
        gradesEntered: saisies,
        totalGrades:   attendues,
        // NISU optionnel : seuls les NISU présents mais mal formés sont comptés.
        studentsWithoutNisu: enrollments.filter(
          e => !HORS_CONTROLE.has((e.status ?? '').toUpperCase()) && !isNisuValid(e.student.nisu)
        ).length,
        unmappedSubjects: subjects.filter(cs => !cs.subject.rubric).length,
        status: statut,
      }
    })
  )

  return statuses.sort(
    (a, b) => a.className.localeCompare(b.className) || a.classroomName.localeCompare(b.classroomName)
  )
}
