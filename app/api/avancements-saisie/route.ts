/**
 * GET /api/avancements-saisie?academicYearId=&stepId=
 * Proxy → GET /api/avancements-saisie du serveur.
 *
 * Notes attendues et saisies de chaque salle de l'année à une étape.
 * Permission : resultats.avancement-saisie.lire (SYSTEM_ADMIN, ADMIN).
 */
import { NextRequest } from 'next/server'
import { backendFetch } from '@/lib/backend'

export async function GET(request: NextRequest) {
  return backendFetch(request, '/api/avancements-saisie', 'GET')
}
