/**
 * GET /api/promotion-photos/eleves/[studentId]
 * Relais → GET /api/promotion-photos/eleves/:studentId du serveur (chantier 3, lot A, D-105).
 *
 * Photos de l'élève par année d'inscription, photo de profil, état de renouvellement.
 * Requête `academicYearId` facultative (transmise telle quelle par backendFetch) : avec
 * elle, la réponse porte `photoDuDocument` (photo à imprimer pour cette année, ou null).
 * 400 PHOTO_ENTREE_INVALIDE ; 404 PHOTO_ELEVE_INCONNU ou PHOTO_ANNEE_INCONNUE.
 * Permission : inscriptions.eleve.gerer.
 */
import { NextRequest } from 'next/server'
import { backendFetch } from '@/lib/backend'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ studentId: string }> }
) {
  const { studentId } = await params
  return backendFetch(request, `/api/promotion-photos/eleves/${encodeURIComponent(studentId)}`, 'GET')
}
