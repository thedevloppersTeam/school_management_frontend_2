/**
 * Rapport statistique de classe — client (chantier 4, lot B).
 *
 * GET /api/rapports-classe?classSessionId=&stepId= renvoie, pour une salle à
 * une étape, tous les chiffres du rapport, calculés par le serveur (D-107) :
 * le navigateur n'en recalcule aucun, il affiche.
 *
 * Chaque réponse est validée contre le contrat épinglé (ADR-007 § 2,
 * GetApiRapportsClasse200Response). Une réponse non conforme lève
 * RapportClasseInvalideError : jamais un rapport partiel à l'écran.
 * Pas de cache : une note saisie entre deux lectures doit apparaître.
 */
import type { z } from 'zod'
import { clientFetch } from '@/lib/client-fetch'
import { GetApiRapportsClasse200Response } from '@/lib/api/menfp/contract.gen'

export type RapportClasse = z.infer<typeof GetApiRapportsClasse200Response>
export type GroupeRapport = RapportClasse['groupes'][number]
export type MatiereRapport = GroupeRapport['matieres'][number]
export type EleveRapport = GroupeRapport['eleves'][number]
export type CaseRapport = EleveRapport['cases'][number]
export type StatistiquesRapport = GroupeRapport['statistiques']
export type RepartitionRapport = GroupeRapport['repartition']
export type MentionRapport = EleveRapport['mention']
export type DepartACompleter = RapportClasse['departsACompleter'][number]

export const MESSAGE_RAPPORT_INVALIDE =
  "La réponse du serveur pour le rapport de classe ne correspond pas au contrat attendu : " +
  "l'application et le serveur ne sont probablement pas à la même version. Aucun chiffre n'est affiché."

/** Réponse 2xx qui ne respecte pas le contrat. Son message est rendu tel quel. */
export class RapportClasseInvalideError extends Error {
  constructor() {
    super(MESSAGE_RAPPORT_INVALIDE)
    this.name = 'RapportClasseInvalideError'
  }
}

/** Rapport d'une salle à une étape. Lève ApiError (refus) ou RapportClasseInvalideError. */
export async function fetchRapportClasse(
  classSessionId: string,
  stepId: string,
  init?: { signal?: AbortSignal },
): Promise<RapportClasse> {
  const query = new URLSearchParams({ classSessionId, stepId })
  const data = await clientFetch<unknown>(`/api/rapports-classe?${query.toString()}`, {
    cache: 'no-store',
    signal: init?.signal,
  })
  const result = GetApiRapportsClasse200Response.safeParse(data)
  if (!result.success || !casesCoherentes(result.data) || !decimauxValides(result.data)) {
    throw new RapportClasseInvalideError()
  }
  return result.data
}

/** Nombre décimal en chaîne à point, comme le décrit le contrat (« 6 », « 6.995 », « -0.5 »). */
const DECIMAL = /^-?\d+(\.\d+)?$/

/**
 * Le schéma généré ne porte pas de motif sur les chaînes décimales : une
 * chaîne non numérique y passerait, puis interromprait le rendu. Elle est
 * refusée ici, comme toute réponse non conforme (avis bulletin-auditor, lot B).
 */
export function decimauxValides(rapport: RapportClasse): boolean {
  const ok = (v: string | null) => v === null || DECIMAL.test(v)
  const stats = (s: StatistiquesRapport) =>
    [s.tauxReussite, s.moyenne, s.mediane, s.minimum, s.maximum].every(ok)
  return (
    stats(rapport.salle.statistiques) &&
    rapport.groupes.every(
      (g) =>
        stats(g.statistiques) &&
        g.matieres.every((m) => [m.moyenneClasse, m.bareme, m.moyenneAuBareme].every(ok)) &&
        g.eleves.every(
          (e) => ok(e.moyenne) && ok(e.moyenneArrondie) && e.cases.every((c) => ok(c.note) && ok(c.bareme)),
        ),
    )
  )
}

/**
 * Le schéma ne peut pas l'exprimer : chaque élève a exactement une case par
 * colonne de son groupe. Une case absente ferait une case vide, lue comme
 * « matière non concernée » : la réponse est refusée.
 */
export function casesCoherentes(rapport: RapportClasse): boolean {
  return rapport.groupes.every((g) => {
    const colonnes = new Set(g.matieres.map((m) => m.classSubjectId))
    if (colonnes.size !== g.matieres.length) return false
    return g.eleves.every(
      (e) => e.cases.length === colonnes.size && new Set(e.cases.map((c) => c.classSubjectId)).size === colonnes.size &&
        e.cases.every((c) => colonnes.has(c.classSubjectId)),
    )
  })
}
