/**
 * Classement d'une réponse du point de vue de la session (décision 6 d'Edy) :
 * une session expirée est un 401 ; une coupure réseau (TypeError, 502, 503,
 * 504) ne verrouille jamais la page.
 *
 * Fonctions pures.
 */

export type ClasseDeReponse = "ok" | "expiree" | "reseau" | "autre"

const STATUTS_RESEAU = new Set([502, 503, 504])

export function classerStatut(status: number): ClasseDeReponse {
  if (status >= 200 && status < 300) return "ok"
  if (status === 401) return "expiree"
  if (STATUTS_RESEAU.has(status)) return "reseau"
  return "autre"
}

/** Rejet de fetch : réseau coupé (TypeError) ou requête interrompue. */
export function classerErreurDeTransport(err: unknown): ClasseDeReponse {
  if (err instanceof TypeError) return "reseau"
  if (err instanceof Error && err.name === "AbortError") return "reseau"
  return "autre"
}
