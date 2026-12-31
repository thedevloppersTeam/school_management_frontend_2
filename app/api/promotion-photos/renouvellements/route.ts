/**
 * GET /api/promotion-photos/renouvellements
 * Relais → GET /api/promotion-photos/renouvellements du serveur (chantier 3, lot A, D-105).
 *
 * Élèves ACTIVE de l'année courante sans photo (SANS_PHOTO) ou dont la photo est à
 * renouveler (A_RENOUVELER), sans nom : l'écran joint par studentId. Sans année
 * courante : { anneeCourante: null, eleves: [] }.
 * Permission : inscriptions.eleve.gerer.
 */
import { NextRequest } from 'next/server'
import { backendFetch } from '@/lib/backend'

export async function GET(request: NextRequest) {
  return backendFetch(request, '/api/promotion-photos/renouvellements', 'GET')
}
