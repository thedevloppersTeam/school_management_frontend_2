/**
 * Contrôle d'un jour saisi dans Établissement, onglet « Calendrier scolaire »
 * (jour férié ou événement), AVANT l'envoi au serveur.
 *
 * Fonctions PURES, sans React ni fetch.
 *
 * Le serveur range chaque jour dans UNE année scolaire et accepte toute date
 * lisible : il lirait « 01/01 » comme le 1er janvier 2001. Un jour hors de
 * l'année active serait rangé dans la mauvaise année ; il est donc refusé ici,
 * avec les bornes de l'année dans le message.
 */
import { civilFromApi, formatCivilLong, parseCivil } from './dates'

export interface AnneeDuCalendrier {
  name: string
  startDate: string
  endDate: string
}

/** Bornes civiles de l'année, ou `null` si elles sont illisibles. */
export function bornesDeLAnnee(annee: AnneeDuCalendrier | null): { min: string; max: string } | null {
  if (!annee) return null
  const min = civilFromApi(annee.startDate)
  const max = civilFromApi(annee.endDate)
  return min !== null && max !== null ? { min, max } : null
}

/** Message de refus, ou `null` si le jour peut être envoyé. */
export function refusDuJour(
  saisie: { date: string; libelle: string },
  annee: AnneeDuCalendrier | null,
): string | null {
  if (!annee) return 'Aucune année scolaire active : activez une année avant de remplir son calendrier.'
  if (parseCivil(saisie.date) === null) return 'Choisissez une date complète (jour, mois et année).'

  const bornes = bornesDeLAnnee(annee)
  if (bornes && (saisie.date < bornes.min || saisie.date > bornes.max)) {
    return (
      `Le ${formatCivilLong(saisie.date)} est hors de « ${annee.name} » ` +
      `(du ${formatCivilLong(bornes.min)} au ${formatCivilLong(bornes.max)}).`
    )
  }
  if (saisie.libelle.trim() === '') return 'Indiquez un nom.'
  return null
}

/** Date de l'API affichée en toutes lettres, sans décalage de fuseau. */
export function afficherJour(valeur: string): string {
  const civil = civilFromApi(valeur)
  return civil === null ? 'Date illisible' : formatCivilLong(civil)
}

/** Date de l'API pour un champ `type="date"`, vide si elle est illisible. */
export function jourPourChamp(valeur: string): string {
  return civilFromApi(valeur) ?? ''
}
