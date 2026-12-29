/**
 * Reconnexion après expiration (décision 5 d'Edy) : avec le même compte, la
 * saisie gardée en mémoire est rendue ; avec un autre compte, elle est
 * effacée.
 *
 * Fonction pure.
 */

export type IssueDeReconnexion = "restituer" | "effacer"

export function issueDeReconnexion(ancienId: string | null, nouveauId: string): IssueDeReconnexion {
  return ancienId !== null && ancienId === nouveauId ? "restituer" : "effacer"
}
