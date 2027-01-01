/**
 * Avancement de la saisie des notes, calculé par le SERVEUR (ADR-007 : il
 * calcule, l'écran affiche). Source unique de la fenêtre de clôture d'étape et
 * de l'onglet Avancement : filières, dispenses, sous-matières et départs y sont
 * traités comme sur le bulletin.
 *
 * Une « note » est ici une paire (élève, matière) : elle est saisie quand plus
 * aucune case de la matière ne manque.
 */
import { clientFetch } from '@/lib/client-fetch'
import type { StatutAvancement } from '@/lib/classes/avancement'

export interface AvancementSalle {
  attendues: number
  saisies: number
  statut: StatutAvancement
}

const STATUTS: Record<string, StatutAvancement> = {
  SANS_OBJET: 'not-applicable',
  NON_COMMENCEE: 'not-started',
  EN_COURS: 'in-progress',
  COMPLETE: 'complete',
}

const MESSAGE_ILLISIBLE = "L'avancement de la saisie n'a pas pu être lu. Réessayez."

/**
 * Avancement par salle (clé : classSessionId). Toute erreur est levée : un
 * échec ne doit jamais s'afficher comme « 0 note ».
 */
export async function fetchAvancementSaisie(
  academicYearId: string,
  stepId: string,
): Promise<Map<string, AvancementSalle>> {
  const params = new URLSearchParams({ academicYearId, stepId })
  const data = await clientFetch<{
    salles?: Array<{ classSessionId: string; attendues: number; saisies: number; statut: string }>
  }>(`/api/avancements-saisie?${params}`)
  if (!Array.isArray(data?.salles)) throw new Error(MESSAGE_ILLISIBLE)
  return new Map(
    data.salles.map((s) => {
      const statut = STATUTS[s.statut]
      if (!statut || !Number.isInteger(s.attendues) || !Number.isInteger(s.saisies)) throw new Error(MESSAGE_ILLISIBLE)
      return [s.classSessionId, { attendues: s.attendues, saisies: s.saisies, statut }]
    }),
  )
}

/** Ligne d'une salle ; une salle absente de la réponse est une erreur, pas un zéro. */
export function avancementDeLaSalle(avancements: Map<string, AvancementSalle>, sessionId: string): AvancementSalle {
  const ligne = avancements.get(sessionId)
  if (!ligne) throw new Error(MESSAGE_ILLISIBLE)
  return ligne
}

/** Pourcentage entier, arrondi vers le BAS : 100 seulement quand tout est saisi (299 / 300 → 99). */
export function pourcentageSaisi(saisies: number, attendues: number): number {
  return attendues > 0 ? Math.floor((saisies * 100) / attendues) : 0
}
