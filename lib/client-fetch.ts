/**
 * lib/client-fetch.ts
 *
 * Wrapper fetch côté client (Client Components uniquement).
 *
 * Features :
 *  - credentials: 'include' par défaut (envoie les cookies de session)
 *  - Sur 401 : verrouillage par la garde de session si elle est montée (lot A),
 *    sinon redirect vers /login (FF7). Jamais pour /api/auth/*.
 *  - Extraction du message d'erreur depuis le body (data.message / data.error)
 *  - Type-safe via generics
 *  - Classe d'erreur dédiée avec status + path
 *
 * Usage :
 *   // GET
 *   const rubrics = await clientFetch<Rubric[]>('/api/subject-rubrics/')
 *
 *   // POST
 *   const created = await clientFetch<Rubric>('/api/subject-rubrics/create', {
 *     method: 'POST',
 *     headers: { 'Content-Type': 'application/json' },
 *     body: JSON.stringify(data)
 *   })
 *
 *   // Gestion d'erreur enrichie
 *   try {
 *     await clientFetch('/api/students/create', { method: 'POST', ... })
 *   } catch (err) {
 *     if (err instanceof ApiError) toast({ description: err.message })
 *   }
 *
 * ⚠️ NE PAS utiliser côté serveur (Server Components, API routes).
 *    Pour le serveur, utiliser backendFetch de lib/backend.ts.
 */

import { gardeMontee, signalerExpiration } from '@/lib/session/gestionnaire'

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly path: string,
    message: string,
    /** Corps JSON de la réponse d'erreur, quand il porte plus qu'un message (ex. errors[]). */
    public readonly body?: unknown
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/**
 * Session invalide (401) — purge le cookie mort AVANT de rediriger.
 *
 * Sans ça : le cookie `connect.sid` existe encore côté navigateur mais le
 * backend le rejette → proxy.ts laisse passer /admin/*, la page appelle l'API,
 * reçoit 401, redirige vers /login… que proxy.ts renvoie vers /admin/* puisque
 * le cookie est toujours là. Boucle infinie.
 *
 * Le paramètre `?expired=1` indique à proxy.ts de ne pas rebondir et de
 * supprimer le cookie (filet de sécurité si le logout échoue).
 */
let redirectingToLogin = false

async function handleUnauthorized(): Promise<void> {
  if (typeof window === 'undefined') return
  if (window.location.pathname.startsWith('/login')) return
  if (redirectingToLogin) return // plusieurs 401 en parallèle → une seule redirection
  redirectingToLogin = true

  try {
    // Efface la session morte (le backend + le cookie local)
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
  } catch {
    // ignoré : proxy.ts purge aussi le cookie sur /login?expired=1
  }

  window.location.href = '/login?expired=1'
}

/**
 * Routes d'authentification : leur 401 est une réponse (mot de passe faux à la
 * connexion, à la reconnexion), jamais une session expirée. Testé sur le
 * chemin de la REQUÊTE, pas sur la page : la fenêtre de reconnexion appelle
 * /api/auth/login depuis une page protégée.
 */
function estRouteDAuthentification(path: string): boolean {
  return path.startsWith('/api/auth/')
}

export async function clientFetch<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...options,
  })

  // Parse du body (même en cas d'erreur pour extraire data.message)
  const text = await res.text()
  const data = text ? tryParseJson(text) : null

  // Session expirée (lot A) : sous une coque, la garde de session verrouille
  // l'onglet et garde la saisie en mémoire (fenêtre de reconnexion). Sans
  // garde montée, l'ancienne sortie vers /login (FF7).
  if (res.status === 401 && typeof window !== 'undefined' && !estRouteDAuthentification(path)) {
    if (gardeMontee()) signalerExpiration()
    else void handleUnauthorized()
    throw new ApiError(401, path, 'Session expirée', data)
  }

  if (!res.ok) {
    const backendMessage = champTexte(data, 'message') ?? champTexte(data, 'error')

    throw new ApiError(
      res.status,
      path,
      backendMessage ?? `API error ${res.status}`,
      data
    )
  }

  return data as T
}

/** `data.message` ou `data.error` quand c'est une chaîne, sinon null. */
function champTexte(data: unknown, nom: 'message' | 'error'): string | null {
  if (!data || typeof data !== 'object') return null
  const valeur = (data as Record<string, unknown>)[nom]
  return typeof valeur === 'string' ? valeur : null
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}