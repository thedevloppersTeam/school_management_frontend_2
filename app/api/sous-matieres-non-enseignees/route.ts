/**
 * GET /api/sous-matieres-non-enseignees?classSubjectId=&stepId=
 * PUT /api/sous-matieres-non-enseignees { classSubjectId, stepId, sectionIds }
 *
 * Sous-matières non enseignées à une étape, pour toute une salle. PUT remplace
 * l'ensemble. Permission : notation.dispense.gerer (SYSTEM_ADMIN, ADMIN).
 */
import { NextRequest } from 'next/server'
import { backendFetch } from '@/lib/backend'

export async function GET(request: NextRequest) {
  return backendFetch(request, '/api/sous-matieres-non-enseignees', 'GET')
}

export async function PUT(request: NextRequest) {
  return backendFetch(request, '/api/sous-matieres-non-enseignees', 'PUT')
}
