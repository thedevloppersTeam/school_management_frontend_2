/**
 * Envoi d'une photo d'année (chantier 3, lot B, R3 et R4 ; défaut D1).
 *
 * D1 : la fenêtre photo posait la photo de profil par une seconde requête
 * (POST /api/users/update/:id). Depuis le lot A, le serveur tient la photo de
 * profil (photo de l'année la plus récente) ; la seconde requête la remplaçait
 * par la photo envoyée, même pour la correction d'une ANCIENNE année.
 *
 * `fetch` simulé, données fictives.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { envoyerPhotoDAnnee } from '@/lib/photos/envoi'

const STUDENT = '00000000-0000-4000-8000-00000000e001'
const OLD_YEAR = '00000000-0000-4000-8000-000000002024'
const PHOTO_URL = '/uploads/promotion-photos/fictive-2024.jpg'
const PROFIL_URL = '/uploads/promotion-photos/fictive-2026.jpg'

const realFetch = globalThis.fetch
const appels: Array<{ url: string; method: string }> = []
let reponse: () => Response

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    appels.push({ url: String(input), method: init?.method ?? 'GET' })
    if (String(input) === '/api/promotion-photos/upload') return reponse()
    return json({ ok: true })
  }) as typeof fetch
})
afterAll(() => { globalThis.fetch = realFetch })
beforeEach(() => {
  appels.length = 0
  reponse = () => json({
    message: 'Photo corrigée.',
    photo: { id: 'p1', studentId: STUDENT, academicYearId: OLD_YEAR, photoUrl: PHOTO_URL, uploadedAt: '2026-12-29T14:05:12.345Z' },
    geste: 'CORRECTION',
    photoDeProfil: PROFIL_URL,
  })
})

const entree = () => ({
  fichier: new Blob(['x'], { type: 'image/jpeg' }),
  studentId: STUDENT,
  academicYearId: OLD_YEAR,
  userId: 'compte-fictif-1',
})

describe('D1 — un seul envoi, aucune seconde requête de profil', () => {
  it('corriger une ancienne année : une seule requête, vers /api/promotion-photos/upload', async () => {
    await envoyerPhotoDAnnee(entree())
    expect(appels).toEqual([{ url: '/api/promotion-photos/upload', method: 'POST' }])
  })

  it('la photo de profil rendue est celle du serveur (photoDeProfil), pas la photo envoyée', async () => {
    const r = await envoyerPhotoDAnnee(entree())
    expect(r).toMatchObject({ ok: true, geste: 'CORRECTION', photoUrl: PHOTO_URL, photoDeProfil: PROFIL_URL })
  })
})
