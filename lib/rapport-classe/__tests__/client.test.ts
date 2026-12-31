/**
 * Rapport de classe, lot B — client (lib/api/rapports-classe.ts).
 * `fetch` simulé ; réponses fictives (exemples du § 5 du lot A).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import sansFiliere from './fixtures/salle-sans-filiere.json'
import deuxFilieres from './fixtures/salle-deux-filieres.json'
import { ApiError } from '@/lib/client-fetch'
import { fetchRapportClasse, MESSAGE_RAPPORT_INVALIDE, RapportClasseInvalideError } from '@/lib/api/rapports-classe'
import { ECHEC_CHARGEMENT, messageDErreur } from '../present'

// Réponse abîmée à la main : forme libre, volontairement hors contrat.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Abime = any

const SALLE = 'fb0c0004-0000-4000-8000-000000000020'
const ETAPE = 'fb0c0004-0000-4000-8000-000000000012'

function repondre(status: number, corps: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchRapportClasse', () => {
  it('réponse valide : rendue telle quelle, par le relais Next, sans cache', async () => {
    const f = repondre(200, sansFiliere)
    const r = await fetchRapportClasse(SALLE, ETAPE)
    expect(r.groupes[0].eleves.map((e) => e.moyenneArrondie)).toEqual(['8.00', '6.00', '3.50'])
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`/api/rapports-classe?classSessionId=${SALLE}&stepId=${ETAPE}`)
    expect(init.cache).toBe('no-store')
    expect(init.credentials).toBe('include')
  })

  it('deuxième exemple du § 5 : valide', async () => {
    repondre(200, deuxFilieres)
    const r = await fetchRapportClasse(SALLE, ETAPE)
    expect(r.groupes.map((g) => g.cle)).toEqual(['fb0c0004-0000-4000-8000-000000000016', 'fb0c0004-0000-4000-8000-000000000017', 'none'])
  })

  it('pas de cache : deux appels, deux requêtes', async () => {
    const f = repondre(200, sansFiliere)
    await fetchRapportClasse(SALLE, ETAPE)
    await fetchRapportClasse(SALLE, ETAPE)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['moyenne en nombre', (r: Abime) => { r.groupes[0].eleves[0].moyenne = 8 }],
    ['mention inconnue', (r: Abime) => { r.groupes[0].eleves[0].mention = 'ADMIS' }],
    ['champ obligatoire absent', (r: Abime) => { delete r.salle }],
    ['case absente pour une colonne', (r: Abime) => { r.groupes[0].eleves[1].cases.pop() }],
    ['case d\'une autre colonne', (r: Abime) => { r.groupes[0].eleves[1].cases[0].classSubjectId = 'fb0c0004-0000-4000-8000-0000000003ff' }],
    ['moyenne non numérique', (r: Abime) => { r.groupes[0].eleves[0].moyenneArrondie = 'huit' }],
    ['note non numérique', (r: Abime) => { r.groupes[0].eleves[0].cases[0].note = '16,5' }],
    ['taux non numérique', (r: Abime) => { r.salle.statistiques.tauxReussite = 'NaN' }],
    ['corps vide', () => null],
  ])('réponse non conforme refusée : %s', async (_nom, abimer) => {
    const r = structuredClone(sansFiliere)
    const corps = abimer(r) === null ? null : r
    repondre(200, corps)
    const p = fetchRapportClasse(SALLE, ETAPE)
    await expect(p).rejects.toBeInstanceOf(RapportClasseInvalideError)
    await expect(p).rejects.toThrow(MESSAGE_RAPPORT_INVALIDE)
  })

  it('champ supplémentaire toléré (lecteur tolérant, ADR-007)', async () => {
    repondre(200, { ...sansFiliere, nouveauChamp: 1 })
    await expect(fetchRapportClasse(SALLE, ETAPE)).resolves.toBeTruthy()
  })

  it('403 : ApiError, message lisible', async () => {
    repondre(403, { message: 'Accès refusé' })
    const err = await fetchRapportClasse(SALLE, ETAPE).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(403)
    expect(messageDErreur(err, ECHEC_CHARGEMENT.rapport)).toMatch(/\S/)
  })

  it('404 : ApiError avec le code du serveur', async () => {
    repondre(404, { code: 'SALLE_INTROUVABLE', message: 'Salle introuvable.' })
    const err = await fetchRapportClasse(SALLE, ETAPE).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(404)
    expect(((err as ApiError).body as { code: string }).code).toBe('SALLE_INTROUVABLE')
    expect(messageDErreur(err, ECHEC_CHARGEMENT.rapport)).toMatch(/\S/)
  })

  it('C5 : 500, phrase d’échec puis message du serveur, sans contexte collé à « Réessayez dans un instant »', async () => {
    repondre(500, { message: 'Erreur interne' })
    const err = await fetchRapportClasse(SALLE, ETAPE).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(messageDErreur(err, ECHEC_CHARGEMENT.rapport)).toBe(
      'Le rapport n’a pas pu être chargé. Le serveur a rencontré une erreur. Réessayez dans un instant.',
    )
    expect(messageDErreur(err, ECHEC_CHARGEMENT.selection)).toBe(
      'Les classes et les étapes n’ont pas pu être chargées. Le serveur a rencontré une erreur. Réessayez dans un instant.',
    )
  })

  it('message de la réponse non conforme rendu tel quel', () => {
    expect(messageDErreur(new RapportClasseInvalideError(), 'x')).toBe(MESSAGE_RAPPORT_INVALIDE)
  })
})
