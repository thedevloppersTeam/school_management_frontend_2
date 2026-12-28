/**
 * Messages échangés entre les onglets d'un même poste (BroadcastChannel).
 *
 * Le canal ne transporte que des horodatages et des identifiants de compte,
 * jamais une note ni une donnée d'élève, et ne stocke rien (décision 6 d'Edy :
 * aucune note écrite sur le poste).
 *
 * Fonctions pures : `appliquerMessage` dit ce que devient l'état de l'onglet
 * qui reçoit un message, et ce qu'il doit faire.
 */
import { issueDeReconnexion } from "./reconnexion"
import { signalRecent } from "./etat"

export type Verrou = "aucun" | "verification" | "expiree"

export interface EtatOnglet {
  /** Compte de la coque (réponse de /me au montage). */
  readonly userId: string
  /** Heure du dernier signal réussi connu, de cet onglet ou d'un autre. */
  readonly dernierSignalOk: number
  /**
   * `verification` : échéance atteinte, page masquée, réponses des autres
   * onglets attendues. `expiree` : fenêtre de reconnexion.
   */
  readonly verrou: Verrou
}

export type MessageCanal =
  | { readonly type: "signal-ok"; readonly userId: string; readonly at: number }
  | { readonly type: "expiree" }
  | { readonly type: "deconnexion" }
  | { readonly type: "connexion"; readonly userId: string }
  | { readonly type: "demande-etat" }
  | { readonly type: "etat"; readonly userId: string; readonly dernierSignalOk: number }

export type Reaction =
  | { readonly type: "aucune" }
  | { readonly type: "repondre"; readonly message: MessageCanal }
  | { readonly type: "effacer" }

const AUCUNE: Reaction = { type: "aucune" }
const EFFACER: Reaction = { type: "effacer" }

export function appliquerMessage(
  etat: EtatOnglet,
  message: MessageCanal,
  maintenant: number,
): { etat: EtatOnglet; reaction: Reaction } {
  switch (message.type) {
    case "signal-ok": {
      if (message.userId !== etat.userId) return { etat, reaction: EFFACER }
      const dernierSignalOk = Math.max(etat.dernierSignalOk, message.at)
      const verrou =
        etat.verrou === "verification" && signalRecent(dernierSignalOk, maintenant) ? "aucun" : etat.verrou
      return { etat: { ...etat, dernierSignalOk, verrou }, reaction: AUCUNE }
    }
    case "connexion":
      if (issueDeReconnexion(etat.userId, message.userId) === "effacer") return { etat, reaction: EFFACER }
      return { etat: { ...etat, dernierSignalOk: maintenant, verrou: "aucun" }, reaction: AUCUNE }
    case "expiree":
    case "deconnexion":
      return { etat: { ...etat, verrou: "expiree" }, reaction: AUCUNE }
    case "demande-etat":
      if (etat.verrou !== "aucun") return { etat, reaction: AUCUNE }
      return {
        etat,
        reaction: {
          type: "repondre",
          message: { type: "etat", userId: etat.userId, dernierSignalOk: etat.dernierSignalOk },
        },
      }
    case "etat": {
      if (message.userId !== etat.userId) return { etat, reaction: EFFACER }
      if (etat.verrou !== "verification" || !signalRecent(message.dernierSignalOk, maintenant)) {
        return { etat, reaction: AUCUNE }
      }
      return {
        etat: { ...etat, verrou: "aucun", dernierSignalOk: Math.max(etat.dernierSignalOk, message.dernierSignalOk) },
        reaction: AUCUNE,
      }
    }
  }
}

const estTexte = (v: unknown): v is string => typeof v === "string" && v.length > 0
const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

/** Un message venu d'un autre onglet n'est appliqué que s'il a la forme attendue. */
export function estMessageCanal(v: unknown): v is MessageCanal {
  if (typeof v !== "object" || v === null) return false
  const m = v as Record<string, unknown>
  switch (m.type) {
    case "signal-ok":
      return estTexte(m.userId) && estNombre(m.at)
    case "connexion":
      return estTexte(m.userId)
    case "etat":
      return estTexte(m.userId) && estNombre(m.dernierSignalOk)
    case "expiree":
    case "deconnexion":
    case "demande-etat":
      return true
    default:
      return false
  }
}
