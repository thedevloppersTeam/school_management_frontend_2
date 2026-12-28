/**
 * Message d'un refus de connexion, commun à /login et à la fenêtre de
 * reconnexion (components/session/reconnexion-session.tsx).
 *
 * 401 : identifiants refusés, jamais « session expirée » (point 7 du cadrage
 * du 2026-12-28). 429 : la limite de l'interface (lib/connexion/limite.ts) se
 * reconnaît à son code ; celle du serveur rend son propre message.
 */
import { ApiError } from "@/lib/client-fetch"
import { toMessage } from "@/lib/errors"
import { CODE_LIMITE_INTERFACE, TITRE_LIMITE_INTERFACE } from "./limite"

export interface MessageDeConnexion {
  readonly titre: string
  readonly texte: string
}

export const TITRE_IDENTIFIANTS_REFUSES = "Connexion impossible"
export const TEXTE_IDENTIFIANTS_REFUSES =
  "Le nom d'utilisateur ou le mot de passe est incorrect. Vérifiez-les, puis réessayez."

const TITRES_PAR_STATUT: Record<number, string> = {
  403: "Compte inactif",
  429: "Trop de tentatives",
  500: "Erreur serveur",
  502: "Service indisponible",
  503: "Service indisponible",
  504: "Serveur lent",
}

const champ = (corps: unknown, nom: "code" | "message"): string | null => {
  const v = corps && typeof corps === "object" ? (corps as Record<string, unknown>)[nom] : undefined
  return typeof v === "string" ? v : null
}

export function messageDeConnexion(err: unknown): MessageDeConnexion {
  if (err instanceof ApiError) {
    if (err.status === 401) return { titre: TITRE_IDENTIFIANTS_REFUSES, texte: TEXTE_IDENTIFIANTS_REFUSES }

    const code = champ(err.body, "code")
    if (err.status === 429) {
      // Le message de 429 dit le délai d'attente, rédigé pour cet écran.
      const texte = champ(err.body, "message") ?? toMessage(err)
      return { titre: code === CODE_LIMITE_INTERFACE ? TITRE_LIMITE_INTERFACE : TITRES_PAR_STATUT[429], texte }
    }
    // Un refus 403 n'est pas toujours un compte inactif : le serveur précise la raison dans `code`.
    if (err.status === 403 && code === "IDENTITE_CONNEXION_TYPE_NON_ADMIS") {
      return { titre: "Accès non ouvert", texte: toMessage(err) }
    }
    return { titre: TITRES_PAR_STATUT[err.status] ?? "Échec de connexion", texte: toMessage(err) }
  }
  if (err instanceof TypeError) {
    // fetch rejeté côté navigateur (réseau coupé)
    return { titre: "Erreur réseau", texte: toMessage(err) }
  }
  return { titre: "Erreur de connexion", texte: toMessage(err) }
}
