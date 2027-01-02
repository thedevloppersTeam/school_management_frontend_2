/**
 * Photo imprimée sur le bulletin et sur le relevé (chantier 3, lot B, R8 ;
 * défauts D2 et D3).
 *
 * Règle (décision d'Edy du 2026-12-28, D-105) : la photo d'un document est
 * celle de son année ; sinon la plus récente d'avant ; sinon la plus proche
 * d'après ; sinon aucune. Le serveur l'applique et rend `photoDuDocument`
 * (GET /api/promotion-photos/eleves/:studentId?academicYearId=). Le frontend
 * ne la recalcule pas : s'il reçoit null, il prend la photo de profil de
 * l'élève, sinon la vignette.
 *
 * Le `fetch` simulé sert, pour le même élève, l'ancienne liste
 * (/api/promotion-photos?studentId=, SANS ordre, comme avant le lot A) et la
 * nouvelle lecture, avec des données cohérentes : le test tourne sur le code
 * d'avant le lot (rouge) comme sur celui d'après (vert).
 *
 * Données entièrement fictives. Aucun serveur, aucune base.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildBulletinData } from '@/lib/api/bulletin'
import { invalidateRoomResults, type RoomResults } from '@/lib/api/results'
import { buildReleveData } from '@/lib/releve/build'
import { ReleveUnavailableError } from '@/lib/releve/types'

const STUDENT = 'eleve-photo-1'
const ENROLLMENT = 'insc-photo-1'
const SESSION = 'salle-photo-1'
const Y2024 = 'annee-2024', Y2025 = 'annee-2025', Y2026 = 'annee-2026'
const DOC_YEAR = Y2025

interface Scenario {
  /** Ancienne liste, dans l'ordre (quelconque) où la base la rendait. */
  photos: Array<{ academicYearId: string; photoUrl: string }>
  /** Ce que rend le serveur du lot A pour l'année du document. */
  photoDuDocument: { academicYearId: string; photoUrl: string; provenance: 'ANNEE' | 'AVANT' | 'APRES' } | null
  profilePhoto: string | null
  /** Statut forcé de la nouvelle lecture (panne). */
  statutLecture?: number
}
let sc: Scenario

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** Résultats de salle écrits à la main : une étape, aucune note. */
function results(): RoomResults {
  const empty = (code: string) => ({ code, lines: [], totalNote: '0', totalMaxScore: '0' })
  const rub = (code: string) => ({ code, numerator: '0', denominator: '0', average: null })
  return {
    classSessionId: SESSION, stepId: 'st1', scope: null,
    students: [{
      enrollmentId: ENROLLMENT, studentId: STUDENT, trackId: null, status: 'ACTIVE', annual: null,
      steps: [{
        stepId: 'st1', stepNumber: 1, isExamBlanc: false, exempted: false, examMode: false, subjects: [],
        rubriques: { R1: rub('R1'), R2: rub('R2'), R3: rub('R3') },
        average: null, averageOrNull: null,
        print: { R1: empty('R1'), R2: empty('R2'), R3: empty('R3') },
      }],
    }],
    classAverages: { all: { enrollmentCount: 1, subjects: {}, rubriques: { R1: null, R2: null, R3: null }, step: null, annual: null }, byTrack: {} },
    warnings: [],
  } as unknown as RoomResults
}

const realFetch = globalThis.fetch
const appels: string[] = []

beforeAll(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://test')
    const p = url.pathname, q = url.searchParams
    appels.push(`${p}${url.search}`)
    if (p === '/api/results') return json(results())
    // Relevé : profil ; bulletin : lecture propre, sans le sexe (MPE-13).
    if (p === `/api/students/${STUDENT}` || p === `/api/students/${STUDENT}/bulletin`) {
      return json({
        id: STUDENT, studentCode: 'T-1', nisu: '',
        user: { firstname: 'Alpha', lastname: 'Essai-Fictif', birthDate: '2010-12-31T00:00:00.000Z', profilePhoto: sc.profilePhoto },
      })
    }
    if (p === `/api/enrollments/${ENROLLMENT}/step-exemptions`) return json([])
    if (p === '/api/enrollments/excluded-sections') return json([])
    if (p === `/api/enrollments/${ENROLLMENT}`) {
      return json({
        id: ENROLLMENT, studentId: STUDENT, trackId: null, track: null, classSessionId: SESSION,
        classSession: { id: SESSION, academicYearId: DOC_YEAR, academicYear: { id: DOC_YEAR, yearString: '2025-2026' }, class: { letter: 'A', classType: { name: 'NS1' } } },
      })
    }
    if (p === `/api/academic-years/${DOC_YEAR}`) {
      return json({
        id: DOC_YEAR, yearString: '2025-2026', isCurrent: false, endDate: '2026-06-30T00:00:00.000Z',
        steps: [{ id: 'st1', name: 'Étape 1', stepNumber: 1, isCurrent: false }],
      })
    }
    if (p === '/api/class-subjects') return json([])
    if (p.startsWith(`/api/grades/enrollment/${ENROLLMENT}`)) return json([])
    if (p === '/api/school-info') return json({ name: 'École fictive', address: 'Adresse fictive', phone: '0000-0000', email: '' })
    // Ancienne liste, sans ordre.
    if (p === '/api/promotion-photos' && q.get('studentId') === STUDENT) return json(sc.photos)
    // Nouvelle lecture du lot A.
    if (p === `/api/promotion-photos/eleves/${STUDENT}`) {
      if (sc.statutLecture) return json({ message: 'panne simulée' }, sc.statutLecture)
      const body: Record<string, unknown> = {
        studentId: STUDENT,
        annees: [],
        photoDeProfil: null,
        renouvellement: { etat: 'SANS_ANNEE_COURANTE', derniereAnnee: null, anneeCourante: null },
      }
      if (q.get('academicYearId')) body.photoDuDocument = sc.photoDuDocument
      return json(body)
    }
    return json({ message: 'absent' }, 404) // données accessoires : repli
  }) as typeof fetch
})
afterAll(() => { globalThis.fetch = realFetch })
beforeEach(() => { invalidateRoomResults(); appels.length = 0 })

async function bulletinPhoto(): Promise<string | null> {
  const d = await buildBulletinData({
    enrollmentId: ENROLLMENT, studentId: STUDENT, classSessionId: SESSION, stepId: 'st1',
    stepName: 'Étape 1', className: 'NS1 A', yearId: DOC_YEAR,
  })
  return d.photoUrl ?? null
}
async function relevePhoto(): Promise<string | null> {
  const d = await buildReleveData(STUDENT, ENROLLMENT)
  return d.identity.photoUrl
}

const CAS: Array<[string, Scenario, string | null]> = [
  ['ANNEE : la photo de l’année du document',
    { photos: [{ academicYearId: Y2026, photoUrl: '/p26.jpg' }, { academicYearId: Y2025, photoUrl: '/p25.jpg' }, { academicYearId: Y2024, photoUrl: '/p24.jpg' }],
      photoDuDocument: { academicYearId: Y2025, photoUrl: '/p25.jpg', provenance: 'ANNEE' }, profilePhoto: '/p26.jpg' },
    '/p25.jpg'],
  ['AVANT : la plus récente d’avant, même si la liste rend d’abord une année d’après (D2, D3)',
    { photos: [{ academicYearId: Y2026, photoUrl: '/p26.jpg' }, { academicYearId: Y2024, photoUrl: '/p24.jpg' }],
      photoDuDocument: { academicYearId: Y2024, photoUrl: '/p24.jpg', provenance: 'AVANT' }, profilePhoto: '/p26.jpg' },
    '/p24.jpg'],
  ['APRES : la plus proche d’après, quand aucune année d’avant n’a de photo',
    { photos: [{ academicYearId: Y2026, photoUrl: '/p26.jpg' }],
      photoDuDocument: { academicYearId: Y2026, photoUrl: '/p26.jpg', provenance: 'APRES' }, profilePhoto: '/p26.jpg' },
    '/p26.jpg'],
  ['null avec profil : la photo de profil',
    { photos: [], photoDuDocument: null, profilePhoto: '/profil.jpg' },
    '/profil.jpg'],
  ['null sans profil : aucune photo (vignette)',
    { photos: [], photoDuDocument: null, profilePhoto: null },
    null],
]

describe('R8 — même photo sur le bulletin et sur le relevé, même élève, même année', () => {
  for (const [label, scenario, attendue] of CAS) {
    it(label, async () => {
      sc = scenario
      const b = await bulletinPhoto()
      const r = await relevePhoto()
      expect({ bulletin: b, releve: r }).toEqual({ bulletin: attendue, releve: attendue })
    })
  }

  it('la lecture est demandée avec l’année du document, par les deux documents', async () => {
    sc = CAS[0][1]
    await bulletinPhoto()
    await relevePhoto()
    const lectures = appels.filter((u) => u.startsWith(`/api/promotion-photos/eleves/${STUDENT}`))
    expect(lectures).toEqual([
      `/api/promotion-photos/eleves/${STUDENT}?academicYearId=${DOC_YEAR}`,
      `/api/promotion-photos/eleves/${STUDENT}?academicYearId=${DOC_YEAR}`,
    ])
    expect(appels.some((u) => u.startsWith('/api/promotion-photos?'))).toBe(false)
  })
})

describe('R8 — pannes de la lecture des photos (comportement conservé)', () => {
  it('bulletin : il s’affiche quand même, avec la photo de profil', async () => {
    sc = { ...CAS[1][1], statutLecture: 500 }
    expect(await bulletinPhoto()).toBe('/p26.jpg')
  })

  it('relevé : il est refusé (R-REL-7), comme avant le lot', async () => {
    sc = { ...CAS[1][1], statutLecture: 500 }
    const erreur = await buildReleveData(STUDENT, ENROLLMENT).then(() => null, (e: unknown) => e)
    expect(erreur).toBeInstanceOf(ReleveUnavailableError)
    expect((erreur as ReleveUnavailableError).reason).toBe('indisponible')
  })
})
