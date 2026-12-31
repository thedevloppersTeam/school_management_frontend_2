/**
 * GET /api/rapports-classe?classSessionId=&stepId=
 * Proxy → GET /api/rapports-classe (chantier 4, lot A, D-107).
 *
 * Rapport statistique d'une salle à une étape, calculé par le serveur :
 * moyennes, rangs, mentions, lettres, statistiques et répartition. Valeurs
 * exactes (chaînes) ; seule `moyenneArrondie` est arrondie, à 2 décimales.
 * Permission : bulletins.rapport-classe.lire (SYSTEM_ADMIN, ADMIN).
 */
import { NextRequest } from 'next/server'
import { backendFetch } from '@/lib/backend'

export async function GET(request: NextRequest) {
  return backendFetch(request, '/api/rapports-classe', 'GET')
}
