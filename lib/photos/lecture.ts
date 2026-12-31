/**
 * Photos d'élève par année scolaire : lecture des réponses du serveur
 * (chantier 3, lot B ; lot A serveur, D-105).
 *
 * Lecteurs tolérants (ADR-007) : un champ inconnu est ignoré, un champ
 * attendu absent ou mal formé rend `null` ; jamais une valeur inventée.
 *
 * Aucune règle de choix ni de renouvellement n'est calculée ici : le serveur
 * rend `photoDuDocument` et l'état de renouvellement (décisions d'Edy du
 * 2026-12-28).
 */

export type Geste = "AJOUT" | "CORRECTION"
export type Provenance = "ANNEE" | "AVANT" | "APRES"
export type EtatRenouvellement = "SANS_PHOTO" | "A_RENOUVELER"

export interface AnneeResumee {
  academicYearId: string
  libelle: string
}

export interface PhotoEnregistree {
  id: string
  photoUrl: string
  uploadedAt: string
}

export interface AnneeDePhoto extends AnneeResumee {
  inscrit: boolean
  photo: PhotoEnregistree | null
}

export interface PhotosDeLEleve {
  studentId: string
  annees: AnneeDePhoto[]
  photoDeProfil: string | null
  /** Absent : lecture faite sans `academicYearId`. null : aucune photo, vignette. */
  photoDuDocument?: { academicYearId: string; photoUrl: string; provenance: Provenance } | null
}

export interface Renouvellement {
  etat: EtatRenouvellement
  /** Année de la dernière photo ; null pour SANS_PHOTO. */
  derniereAnnee: AnneeResumee | null
}

export interface Renouvellements {
  anneeCourante: AnneeResumee | null
  parEleve: Map<string, Renouvellement>
}

export interface ReponseEnvoi {
  geste: Geste
  academicYearId: string
  photo: PhotoEnregistree
  photoDeProfil: string | null
}

type Objet = Record<string, unknown>
const objet = (v: unknown): Objet | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Objet) : null)
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null)

function lirePhoto(v: unknown): PhotoEnregistree | null {
  const o = objet(v)
  const id = texte(o?.id), photoUrl = texte(o?.photoUrl), uploadedAt = texte(o?.uploadedAt)
  return id && photoUrl && uploadedAt ? { id, photoUrl, uploadedAt } : null
}

function lireAnnee(v: unknown): AnneeResumee | null {
  const o = objet(v)
  const academicYearId = texte(o?.academicYearId), libelle = texte(o?.libelle)
  return academicYearId && libelle ? { academicYearId, libelle } : null
}

/** GET /api/promotion-photos/eleves/:studentId. */
export function lirePhotosDeLEleve(data: unknown): PhotosDeLEleve | null {
  const o = objet(data)
  const studentId = texte(o?.studentId)
  if (!o || !studentId || !Array.isArray(o.annees)) return null

  const annees: AnneeDePhoto[] = []
  for (const brut of o.annees) {
    const a = lireAnnee(brut)
    const b = objet(brut)
    if (!a || !b) return null
    if (b.photo !== null && lirePhoto(b.photo) === null) return null
    annees.push({ ...a, inscrit: b.inscrit === true, photo: lirePhoto(b.photo) })
  }

  const profil = objet(o.photoDeProfil)
  const resultat: PhotosDeLEleve = { studentId, annees, photoDeProfil: texte(profil?.photoUrl) }

  if ("photoDuDocument" in o) {
    if (o.photoDuDocument === null) {
      resultat.photoDuDocument = null
    } else {
      const d = objet(o.photoDuDocument)
      const academicYearId = texte(d?.academicYearId), photoUrl = texte(d?.photoUrl)
      const provenance = d?.provenance
      if (!academicYearId || !photoUrl || (provenance !== "ANNEE" && provenance !== "AVANT" && provenance !== "APRES")) return null
      resultat.photoDuDocument = { academicYearId, photoUrl, provenance }
    }
  }
  return resultat
}

/**
 * Photo d'un document (bulletin, relevé) : `photoDuDocument` du serveur ;
 * s'il est null, la photo de profil de l'élève ; sinon aucune (vignette).
 * Lecture absente (panne, réponse illisible) : photo de profil, sinon aucune.
 * C'est à l'appelant de décider si une panne refuse le document.
 */
export function photoPourDocument(lecture: PhotosDeLEleve | null, photoDeProfil: string | null | undefined): string | null {
  const doc = lecture?.photoDuDocument
  if (doc) return doc.photoUrl
  return texte(photoDeProfil)
}

/** GET /api/promotion-photos/renouvellements. null : réponse illisible. */
export function lireRenouvellements(data: unknown): Renouvellements | null {
  const o = objet(data)
  if (!o || !Array.isArray(o.eleves)) return null
  const anneeCourante = o.anneeCourante === null ? null : lireAnnee(o.anneeCourante)
  if (o.anneeCourante !== null && !anneeCourante) return null

  const parEleve = new Map<string, Renouvellement>()
  for (const brut of o.eleves) {
    const e = objet(brut)
    const studentId = texte(e?.studentId)
    const etat = e?.etat
    if (!e || !studentId || (etat !== "SANS_PHOTO" && etat !== "A_RENOUVELER")) return null
    const derniereAnnee = e.derniereAnnee === null || e.derniereAnnee === undefined ? null : lireAnnee(e.derniereAnnee)
    parEleve.set(studentId, { etat, derniereAnnee })
  }
  return { anneeCourante, parEleve }
}

/** POST /api/promotion-photos/upload, réponse 200. */
export function lireReponseEnvoi(data: unknown): ReponseEnvoi | null {
  const o = objet(data)
  const geste = o?.geste
  const photo = lirePhoto(o?.photo)
  const academicYearId = texte(objet(o?.photo)?.academicYearId)
  if (!o || (geste !== "AJOUT" && geste !== "CORRECTION") || !photo || !academicYearId) return null
  return { geste, academicYearId, photo, photoDeProfil: texte(o.photoDeProfil) }
}
