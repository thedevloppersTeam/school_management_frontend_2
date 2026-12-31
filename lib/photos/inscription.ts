/**
 * Inscription d'un élève, puis sa photo et ses champs personnalisés
 * (chantier 3, lot B, R11 ; défaut D5).
 *
 * L'inscription est la seule étape dont l'échec veut dire « élève non
 * inscrit ». Une fois l'élève créé, un refus de la photo ou des champs
 * personnalisés ne l'annule pas : l'issue reste INSCRIT, avec la raison de ce
 * qui manque. Les champs personnalisés sont enregistrés même si la photo est
 * refusée. Le formulaire, lui, se vide dès que l'issue est INSCRIT : un nouvel
 * envoi ne peut pas réinscrire le même élève.
 */
import { ApiError } from "@/lib/client-fetch"
import { toMessage } from "@/lib/errors"
import { refusLocal } from "./envoi"

export interface EtapesInscription {
  /** Crée l'élève et son inscription ; rend l'identifiant de l'élève. */
  inscrire(): Promise<string>
  /** null : aucune photo choisie. */
  envoyerPhoto: ((studentId: string) => Promise<void>) | null
  /** Ne fait rien s'il n'y a aucun champ à enregistrer. */
  enregistrerChamps(studentId: string): Promise<void>
}

export type Suite = "SANS" | "ENREGISTREE" | { echec: string }

export type IssueInscription =
  | { etat: "ECHEC"; message: string }
  | { etat: "INSCRIT"; studentId: string; photo: Suite; champs: "ENREGISTRES" | { echec: string } }

/**
 * Raison d'un refus après l'inscription : message du serveur s'il en donne un ;
 * message d'une `Error` simple, déjà rédigé pour l'écran (photo refusée) ;
 * sinon toMessage, sans contexte accolé (C2) : une coupure réseau (TypeError)
 * donne « Connexion impossible. Vérifiez votre accès internet. », jamais le
 * texte brut du navigateur.
 */
function raison(err: unknown): string {
  if (err instanceof ApiError) {
    const corps = err.body as { message?: unknown } | undefined
    if (corps && typeof corps.message === "string" && corps.message.trim()) return corps.message.trim()
    return toMessage(err)
  }
  if (err instanceof Error && err.name === "Error" && err.message.trim()) return err.message.trim()
  return toMessage(err)
}

export async function inscrireEleve(etapes: EtapesInscription): Promise<IssueInscription> {
  let studentId: string
  try {
    studentId = await etapes.inscrire()
  } catch (err) {
    return { etat: "ECHEC", message: toMessage(err, "lors de l'inscription de l'élève") }
  }

  let photo: Suite = "SANS"
  if (etapes.envoyerPhoto) {
    try {
      await etapes.envoyerPhoto(studentId)
      photo = "ENREGISTREE"
    } catch (err) {
      photo = { echec: raison(err) }
    }
  }

  let champs: "ENREGISTRES" | { echec: string } = "ENREGISTRES"
  try {
    await etapes.enregistrerChamps(studentId)
  } catch (err) {
    champs = { echec: raison(err) }
  }

  return { etat: "INSCRIT", studentId, photo, champs }
}

/**
 * Messages de l'issue INSCRIT : un succès, et un avertissement pour chaque
 * suite refusée, avec la raison et où reprendre.
 */
export function messagesInscription(
  issue: Extract<IssueInscription, { etat: "INSCRIT" }>,
  nom: string,
): { succes: string; avertissements: string[] } {
  const avertissements: string[] = []
  if (typeof issue.photo === "object") {
    // Q6 d'Edy (2026-12-30) : le dossier, pour toutes les années.
    avertissements.push(
      `Sa photo n'est pas enregistrée : ${issue.photo.echec.replace(/[.\s]+$/, "")}. Ajoutez-la depuis le dossier de l'élève.`,
    )
  }
  if (typeof issue.champs === "object") {
    avertissements.push(
      `Les champs personnalisés ne sont pas enregistrés : ${issue.champs.echec.replace(/[.\s]+$/, "")}.`,
    )
  }
  return { succes: `${nom} est inscrit(e).`, avertissements }
}

/**
 * Contrôle local de la photo choisie à l'inscription : LE contrôle de la photo
 * d'année (Q3 d'Edy, 2026-12-30), pas une copie. 5 Mo ; JPG, PNG ou WEBP.
 */
export const refusPhotoInscription = refusLocal
