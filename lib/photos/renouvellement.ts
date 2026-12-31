/**
 * Signal de renouvellement des photos sur Tous les élèves (chantier 3, lot B,
 * R7).
 *
 * Source unique : GET /api/promotion-photos/renouvellements, joint par
 * studentId. Le seuil des 3 années scolaires est appliqué par le serveur ;
 * rien ici ne compte des années.
 *
 * Jamais bloquant. Si la lecture échoue, `index` vaut null : les filtres
 * « Sans photo » et « À renouveler » sont alors indisponibles, et aucun
 * compte n'est affiché (pas de faux zéro).
 */
import type { Renouvellement, Renouvellements } from "./lecture"

export type FiltrePhoto = "TOUTES" | "SANS_PHOTO" | "A_RENOUVELER"

export interface OptionFiltre {
  valeur: FiltrePhoto
  libelle: string
  indisponible: boolean
}

export function compter(index: Renouvellements) {
  let sansPhoto = 0, aRenouveler = 0
  for (const r of index.parEleve.values()) {
    if (r.etat === "SANS_PHOTO") sansPhoto++
    else aRenouveler++
  }
  return { sansPhoto, aRenouveler }
}

/**
 * Options du filtre Photo, avec leur nombre.
 * `index` : null si la lecture a échoué ; undefined tant qu'elle est en cours.
 */
export function optionsFiltrePhoto(total: number, index: Renouvellements | null | undefined): OptionFiltre[] {
  const toutes: OptionFiltre = { valeur: "TOUTES", libelle: `Toutes (${total})`, indisponible: false }
  if (index === undefined) {
    return [
      toutes,
      { valeur: "SANS_PHOTO", libelle: "Sans photo (chargement…)", indisponible: true },
      { valeur: "A_RENOUVELER", libelle: "À renouveler (chargement…)", indisponible: true },
    ]
  }
  if (index === null) {
    return [
      toutes,
      { valeur: "SANS_PHOTO", libelle: "Sans photo (indisponible)", indisponible: true },
      { valeur: "A_RENOUVELER", libelle: "À renouveler (indisponible)", indisponible: true },
    ]
  }
  if (!index.anneeCourante) {
    return [
      toutes,
      { valeur: "SANS_PHOTO", libelle: "Sans photo (aucune année courante)", indisponible: true },
      { valeur: "A_RENOUVELER", libelle: "À renouveler (aucune année courante)", indisponible: true },
    ]
  }
  const { sansPhoto, aRenouveler } = compter(index)
  return [
    toutes,
    { valeur: "SANS_PHOTO", libelle: `Sans photo (${sansPhoto})`, indisponible: false },
    { valeur: "A_RENOUVELER", libelle: `À renouveler (${aRenouveler})`, indisponible: false },
  ]
}

export function correspondAuFiltre(studentId: string, filtre: FiltrePhoto, index: Renouvellements | null | undefined): boolean {
  if (filtre === "TOUTES") return true
  // Filtre devenu indisponible (lecture en échec) : on ne masque personne.
  if (!index) return true
  return index.parEleve.get(studentId)?.etat === filtre
}

/** Texte accessible du badge « Photo à renouveler ». null : pas de badge. */
export function texteBadgeRenouvellement(r: Renouvellement | undefined): { visible: string; accessible: string } | null {
  if (!r || r.etat !== "A_RENOUVELER") return null
  return {
    visible: "Photo à renouveler",
    accessible: r.derniereAnnee
      ? `Photo à renouveler : dernière photo en ${r.derniereAnnee.libelle}`
      : "Photo à renouveler",
  }
}
