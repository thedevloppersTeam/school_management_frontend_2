/**
 * Ajout ou correction de la photo d'UNE année scolaire (chantier 3, lot B,
 * R2 à R4).
 *
 * Une seule requête : POST /api/promotion-photos/upload. Le serveur décide du
 * geste (AJOUT si l'année n'avait pas de photo, CORRECTION sinon) et tient la
 * photo de profil (photo de l'année la plus récente, lot A). Le frontend ne
 * pose plus la photo de profil lui-même (D1) : corriger une ancienne année ne
 * change pas l'avatar.
 *
 * La requête passe par clientFetch : une session expirée suit le comportement
 * du lot A (verrouillage par la garde de session, saisie gardée).
 */
import { ApiError, clientFetch } from "@/lib/client-fetch"
import { toMessage } from "@/lib/errors"
import { lireReponseEnvoi, type Geste, type ReponseEnvoi } from "./lecture"

/**
 * Taille et formats acceptés par le serveur pour une photo d'élève (lot A) :
 * photo d'année et photo choisie à l'inscription (Q3 d'Edy, 2026-12-30). Pas
 * les images des champs personnalisés ni les logos.
 */
export const PHOTO_TAILLE_MAX_OCTETS = 5 * 1024 * 1024
export const PHOTO_FORMATS = ["image/jpeg", "image/png", "image/webp"] as const
/** Aide et fin des messages de refus (Q3). */
export const PHOTO_CONSIGNE = "JPG, PNG ou WEBP, 5 Mo au maximum"

export type IssueEnvoi =
  | ({ ok: true } & ReponseEnvoi & { photoUrl: string })
  | { ok: false; message: string; sessionExpiree: boolean }

/** Message du serveur quand il en donne un : il est en français et dit la règle (lot A). */
function messageDuServeur(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  const corps = err.body
  if (corps && typeof corps === "object" && typeof (corps as { message?: unknown }).message === "string") {
    const m = (corps as { message: string }).message.trim()
    return m || null
  }
  return null
}

export async function envoyerPhotoDAnnee(
  entree: { fichier: Blob; studentId: string; academicYearId: string },
  envoyer: typeof clientFetch = clientFetch,
): Promise<IssueEnvoi> {
  const form = new FormData()
  form.append("photo", entree.fichier)
  form.append("studentId", entree.studentId)
  form.append("academicYearId", entree.academicYearId)

  let data: unknown
  try {
    data = await envoyer<unknown>("/api/promotion-photos/upload", { method: "POST", body: form })
  } catch (err) {
    const sessionExpiree = err instanceof ApiError && err.status === 401
    return {
      ok: false,
      sessionExpiree,
      message: sessionExpiree
        ? "Session expirée : reconnectez-vous, puis enregistrez à nouveau. La photo choisie est gardée."
        // Pas la table CODE_MESSAGES pour les codes IMAGE_* : ses libellés
        // (2 Mo, PNG ou JPEG) sont ceux des images de champs personnalisés,
        // pas ceux des photos d'année (5 Mo, JPEG, PNG, WEBP).
        // Sans contexte accolé (C2) : « Connexion impossible. Vérifiez votre
        // accès internet. », et non « … internet lors de l'envoi de la photo. »
        : messageDuServeur(err) ?? toMessage(err),
    }
  }

  const reponse = lireReponseEnvoi(data)
  if (!reponse) {
    return {
      ok: false,
      sessionExpiree: false,
      message: "Le serveur a répondu sans décrire la photo enregistrée. Rechargez la page pour vérifier avant de renvoyer.",
    }
  }
  return { ok: true, ...reponse, photoUrl: reponse.photo.photoUrl }
}

// ── Libellés (R2, R4) ───────────────────────────────────────────────────────

export interface LibellesFenetre {
  /** Geste annoncé : AJOUT si l'année n'a pas encore de photo connue. */
  geste: Geste
  titre: string
  bouton: string
  avertissement: string | null
}

export function libellesFenetre(libelleAnnee: string, aDejaUnePhoto: boolean): LibellesFenetre {
  if (aDejaUnePhoto) {
    const titre = `Corriger la photo ${libelleAnnee}`
    return {
      geste: "CORRECTION",
      titre,
      bouton: titre,
      avertissement: `L'ancienne photo de ${libelleAnnee} sera supprimée. Les photos des autres années ne changent pas.`,
    }
  }
  const titre = `Ajouter la photo ${libelleAnnee}`
  return { geste: "AJOUT", titre, bouton: titre, avertissement: null }
}

/** Message de succès, selon le geste RENDU par le serveur (pas celui annoncé). */
export function messageSucces(geste: Geste, libelleAnnee: string): string {
  return geste === "CORRECTION" ? `Photo ${libelleAnnee} corrigée.` : `Photo ${libelleAnnee} ajoutée.`
}

/** Contrôle local avant envoi ; le serveur reste juge (IMAGE_TYPE_REFUSE, IMAGE_TROP_VOLUMINEUSE). */
export function refusLocal(fichier: { type: string; size: number }): string | null {
  if (!(PHOTO_FORMATS as readonly string[]).includes(fichier.type)) {
    return `Format refusé : ${PHOTO_CONSIGNE}.`
  }
  if (fichier.size > PHOTO_TAILLE_MAX_OCTETS) return `Image trop volumineuse : ${PHOTO_CONSIGNE}.`
  return null
}
