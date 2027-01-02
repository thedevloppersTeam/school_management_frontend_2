import { classerStatut } from '@/lib/session/reponse'

export type UserType ='SYSTEM_ADMIN' | 'ADMIN' | 'TEACHER' | 'STUDENT' | 'PARENT'

// Kept for backward compatibility with existing frontend code
export type UserRole = 'admin' | 'teacher' | 'student' | 'parent'

export interface AuthUser {
  id: string
  firstname: string
  lastname: string
  username: string
  type: UserType
  isActive: boolean
}

export function getRoleRoute(type: UserType): string {
  switch (type) {
    case 'SYSTEM_ADMIN':
    case 'ADMIN':
      return '/admin/dashboard'
    case 'TEACHER':
      return '/teacher/dashboard'
    case 'STUDENT':
      return '/student/dashboard'
    case 'PARENT':
      return '/parent/dashboard'
    default:
      return '/login'
  }
}

/**
 * Lecture de GET /api/auth/me qui distingue la session expirée (401) du réseau
 * coupé (TypeError, 502, 503, 504) : seul le 401 est une expiration. Ne rejette
 * jamais. Sert aux gardes des coques et au signal d'activité.
 */
export type LectureMoi =
  | { readonly statut: 'connecte'; readonly compte: AuthUser }
  | { readonly statut: 'expiree' }
  | { readonly statut: 'injoignable' }
  | { readonly statut: 'refuse'; readonly status: number }

export async function lireMoi(): Promise<LectureMoi> {
  let res: Response
  try {
    res = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' })
  } catch {
    return { statut: 'injoignable' }
  }
  switch (classerStatut(res.status)) {
    case 'ok':
      try {
        return { statut: 'connecte', compte: (await res.json()) as AuthUser }
      } catch {
        return { statut: 'injoignable' }
      }
    case 'expiree':
      return { statut: 'expiree' }
    case 'reseau':
      return { statut: 'injoignable' }
    default:
      return { statut: 'refuse', status: res.status }
  }
}

export async function getMe(): Promise<AuthUser | null> {
  const lecture = await lireMoi()
  return lecture.statut === 'connecte' ? lecture.compte : null
}

export async function logout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
}

// Legacy — no longer used, kept to avoid import errors in files not yet updated
export const getCurrentUser = () => null
export const setCurrentUser = (_user: unknown) => {}
