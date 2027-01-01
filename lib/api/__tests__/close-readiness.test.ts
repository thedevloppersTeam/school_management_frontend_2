/**
 * Fenêtre de clôture et avancement de la saisie : les chiffres sont ceux du
 * serveur, une panne n'est jamais un zéro. Fetch simulé, données fictives.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { computeClassroomStatuses } from '@/lib/api/close-readiness'
import { fetchAvancementSaisie, pourcentageSaisi } from '@/lib/api/avancement-saisie'

const realFetch = globalThis.fetch
const AV = '/api/avancements-saisie?academicYearId=an-1&stepId=st-1'
let routes: Record<string, unknown> = {}

beforeEach(() => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    const corps = routes[url]
    return new Response(JSON.stringify(corps ?? { message: 'panne' }), {
      status: corps === undefined ? 500 : 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  routes = {
    [AV]: { salles: [
      { classSessionId: 's-1', eleves: 2, attendues: 4, saisies: 3, statut: 'EN_COURS' },
      { classSessionId: 's-2', eleves: 0, attendues: 0, saisies: 0, statut: 'SANS_OBJET' },
    ] },
    '/api/class-subjects?classSessionId=s-1': [{ id: 'a', subject: { rubric: { code: 'R1' } } }, { id: 'b', subject: { rubric: null } }],
    '/api/enrollments?classSessionId=s-1': [
      { id: 'e1', status: 'ACTIVE', student: { nisu: null } },
      { id: 'e2', status: 'ACTIVE', student: { nisu: 'mal-forme' } },
      { id: 'e3', status: 'DROPPED', student: { nisu: 'mal-forme' } },
    ],
    '/api/class-subjects?classSessionId=s-2': [],
    '/api/enrollments?classSessionId=s-2': [],
  }
})
afterEach(() => { globalThis.fetch = realFetch })

const salles = [{ id: 's-2', name: 'B', levelId: 'n' }, { id: 's-1', name: 'A', levelId: 'n' }]
const lire = () => computeClassroomStatuses(salles, [{ id: 'n', name: 'NS1' }], 'an-1', 'st-1')

describe('computeClassroomStatuses', () => {
  it('reprend les chiffres et le statut du serveur, et compte NISU et rubriques', async () => {
    const [a, b] = await lire()
    expect(a).toEqual({
      className: 'NS1', classroomName: 'A', sessionId: 's-1', gradesEntered: 3, totalGrades: 4,
      studentsWithoutNisu: 1, unmappedSubjects: 1, status: 'in-progress',
    })
    expect(b).toMatchObject({ classroomName: 'B', status: 'not-applicable', totalGrades: 0 })
  })

  it.each([AV, '/api/enrollments?classSessionId=s-1', '/api/class-subjects?classSessionId=s-1'])(
    'une lecture en échec lève une erreur : %s', async (url) => {
      delete routes[url]
      await expect(lire()).rejects.toThrow()
    })

  it('une salle absente de la réponse lève une erreur', async () => {
    routes[AV] = { salles: [] }
    await expect(lire()).rejects.toThrow("n'a pas pu être lu")
  })
})

describe('avancement de la saisie', () => {
  it('statut inconnu : erreur, jamais deviné', async () => {
    routes[AV] = { salles: [{ classSessionId: 's-1', attendues: 1, saisies: 1, statut: 'AUTRE' }] }
    await expect(fetchAvancementSaisie('an-1', 'st-1')).rejects.toThrow()
    routes[AV] = { salles: [{ classSessionId: 's-1', attendues: 1, statut: 'EN_COURS' }] }
    await expect(fetchAvancementSaisie('an-1', 'st-1')).rejects.toThrow()
  })
  it('pourcentage arrondi vers le bas : 100 seulement quand tout est saisi', () => {
    expect(pourcentageSaisi(299, 300)).toBe(99)
    expect(pourcentageSaisi(300, 300)).toBe(100)
    expect(pourcentageSaisi(0, 0)).toBe(0)
  })
})
