/**
 * Échéance de session calculée par l'interface (lot A, décisions d'Edy du
 * 2026-12-28).
 *
 *  - la session se ferme après 30 minutes sans signal réussi ;
 *  - l'avertissement s'ouvre 2 minutes avant ;
 *  - un signal part au plus toutes les 5 minutes, et seulement après une
 *    activité (clic, touche, molette). Sans activité, aucun signal.
 *
 * L'échéance part du dernier signal RÉUSSI, pas de la dernière activité : le
 * serveur ne voit que les requêtes, il ne peut pas fermer plus tard que ça.
 *
 * Fonctions pures, sans React ni DOM : l'heure est toujours passée en entrée,
 * pour qu'un réveil de veille se calcule comme n'importe quel instant.
 */

export const INACTIVITE_MS = 30 * 60_000
export const AVERTISSEMENT_MS = 2 * 60_000
export const INTERVALLE_SIGNAL_MS = 5 * 60_000
/** Attente des réponses des autres onglets avant de fermer la session. */
export const ATTENTE_REPONSE_ONGLETS_MS = 1000

export type EtatSession = "active" | "avertissement" | "expiree"

export function echeance(dernierSignalOk: number): number {
  return dernierSignalOk + INACTIVITE_MS
}

export function etatSession({ dernierSignalOk, maintenant }: { dernierSignalOk: number; maintenant: number }): EtatSession {
  const fin = echeance(dernierSignalOk)
  if (maintenant >= fin) return "expiree"
  if (maintenant >= fin - AVERTISSEMENT_MS) return "avertissement"
  return "active"
}

/** Un signal de moins de 30 minutes prouve que la session est ouverte. */
export function signalRecent(dernierSignalOk: number, maintenant: number): boolean {
  return maintenant - dernierSignalOk < INACTIVITE_MS
}

/**
 * Faut-il envoyer un signal maintenant ? Jamais après l'échéance : l'état est
 * évalué AVANT que l'activité compte (un clic au réveil de veille ne relance
 * pas une session que l'interface tient pour close).
 */
export function doitSignaler({
  derniereActivite,
  dernierSignalOk,
  maintenant,
  force = false,
}: {
  derniereActivite: number
  dernierSignalOk: number
  maintenant: number
  force?: boolean
}): boolean {
  if (etatSession({ dernierSignalOk, maintenant }) === "expiree") return false
  if (force) return true
  return derniereActivite > dernierSignalOk && maintenant - dernierSignalOk >= INTERVALLE_SIGNAL_MS
}

/**
 * Activité tombée dans les 5 minutes qui suivent un signal : délai au bout
 * duquel le signal différé doit partir (dernier signal + 5 minutes). Sans ce
 * rattrapage, un clic à 4 minutes puis 26 minutes de lecture fermeraient la
 * session après 26 minutes d'inactivité réelle. null : rien à différer.
 */
export function delaiSignalDiffere({
  derniereActivite,
  dernierSignalOk,
  maintenant,
}: {
  derniereActivite: number
  dernierSignalOk: number
  maintenant: number
}): number | null {
  if (derniereActivite <= dernierSignalOk) return null
  if (etatSession({ dernierSignalOk, maintenant }) === "expiree") return null
  return Math.max(0, dernierSignalOk + INTERVALLE_SIGNAL_MS - maintenant)
}

/** Délai jusqu'à la prochaine transition (avertissement, puis échéance). */
export function prochainReveil({ dernierSignalOk, maintenant }: { dernierSignalOk: number; maintenant: number }): number {
  const fin = echeance(dernierSignalOk)
  const avertissement = fin - AVERTISSEMENT_MS
  if (maintenant < avertissement) return avertissement - maintenant
  return Math.max(0, fin - maintenant)
}
