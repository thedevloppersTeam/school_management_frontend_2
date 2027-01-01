/**
 * Sous-matières non enseignées à une étape, pour toute une salle. Le SERVEUR
 * décide et écrit (ADR-007) ; ici, l'appel et la préparation de la fenêtre.
 */
import { clientFetch } from '@/lib/client-fetch'

const CHEMIN = '/api/sous-matieres-non-enseignees'

export interface EtatSousMatiere {
  sectionId: string
  /** Déclarée non enseignée pour la salle. */
  nonEnseignee: boolean
  /** Élèves qui en sont dispensés, pour la salle ou individuellement. */
  elevesExclus: number
  elevesNotes: number
  /** Notés ET dispensés : leur note ne compte pas. */
  elevesNotesNonComptees: number
  /** Pas encore atteints par l'exclusion de la salle (arrivés depuis). */
  elevesACompleter: number
}

export interface NonEnseignees {
  eleves: number
  elevesNotesGlobalement: number
  sousMatieres: EtatSousMatiere[]
}

export function lireNonEnseignees(classSubjectId: string, stepId: string): Promise<NonEnseignees> {
  return clientFetch<NonEnseignees>(`${CHEMIN}?${new URLSearchParams({ classSubjectId, stepId })}`)
}

export function enregistrerNonEnseignees(
  classSubjectId: string,
  stepId: string,
  sectionIds: readonly string[],
): Promise<NonEnseignees> {
  return clientFetch<NonEnseignees>(CHEMIN, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ classSubjectId, stepId, sectionIds }),
  })
}

const pluriel = (n: number) => (n > 1 ? 's' : '')

export interface LigneFenetre {
  sectionId: string
  enseignee: boolean
  /** Ne peut pas être déclarée non enseignée : des notes existent déjà. */
  bloquee: boolean
  /** Explication sous le nom, ou null. */
  note: string | null
}

/** Lignes de la fenêtre, pour le brouillon affiché (ensemble des non enseignées). */
export function lignesFenetre(etat: NonEnseignees, brouillon: ReadonlySet<string>): LigneFenetre[] {
  return etat.sousMatieres.map((s) => {
    const bloquee = !s.nonEnseignee && (s.elevesNotes > 0 || etat.elevesNotesGlobalement > 0)
    const { elevesACompleter: manquants, elevesNotesNonComptees: perdues } = s
    let note: string | null = null
    if (perdues > 0) {
      note = `Attention : ${perdues} élève${perdues > 1 ? 's ont' : ' a'} ici une note qui ne compte pas.`
    } else if (manquants > 0) {
      note = `${manquants} élève${pluriel(manquants)} sans exclusion : enregistrez pour compléter.`
    } else if (!s.nonEnseignee && s.elevesNotes > 0) {
      note = `${s.elevesNotes} élève${pluriel(s.elevesNotes)} déjà noté${pluriel(s.elevesNotes)}. Effacez ces notes si elle n'a pas été enseignée.`
    } else if (!s.nonEnseignee && s.elevesExclus > 0) {
      note = `${s.elevesExclus} élève${pluriel(s.elevesExclus)} dispensé${pluriel(s.elevesExclus)} individuellement.`
    }
    return { sectionId: s.sectionId, enseignee: !brouillon.has(s.sectionId), bloquee, note }
  })
}

/** Y a-t-il quelque chose à enregistrer : choix différent, ou exclusion incomplète à compléter ? */
export function aEnregistrer(etat: NonEnseignees, brouillon: ReadonlySet<string>): boolean {
  return etat.sousMatieres.some(
    (s) => s.nonEnseignee !== brouillon.has(s.sectionId) || s.elevesACompleter > 0,
  )
}
