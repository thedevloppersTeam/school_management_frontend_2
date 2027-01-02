/**
 * GET /api/students/[id]/bulletin
 * Proxy → GET /api/students/:id/bulletin.
 *
 * Identité d'un élève POUR LE BULLETIN : nom, prénom, date de naissance, code,
 * NISU, photo. Le serveur n'y met jamais le sexe (décision du 2026-09-13,
 * confirmée le 2027-01-01 ; MPE-13). Ne pas remplacer par /api/students/[id].
 */
import { NextRequest } from 'next/server'
import { backendFetch } from '@/lib/backend'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  return backendFetch(request, `/api/students/${encodeURIComponent(id)}/bulletin`, 'GET')
}
