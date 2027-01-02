/**
 * Limite de connexion de l'interface (Q7, décision d'Edy du 2026-12-28) :
 * seuls les mots de passe refusés comptent (réponse 401 du serveur), 30 par
 * adresse en 15 minutes. L'école sort par une seule adresse : le texte ne doit
 * pas accuser d'erreurs la personne qui se connecte.
 *
 * Sans dépendance : importé par la route de connexion (serveur Next) et par
 * la page de connexion.
 */

export const CODE_LIMITE_INTERFACE = "CONNEXION_LIMITE_INTERFACE"

export const TITRE_LIMITE_INTERFACE = "Connexion momentanément bloquée"

export function texteLimiteInterface(minutes: number): string {
  return `Trop de mots de passe incorrects ont été saisis depuis ce réseau. Réessayez dans ${minutes} minute(s).`
}
