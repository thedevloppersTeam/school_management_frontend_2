/**
 * Saisie de notes conservée après un enregistrement en échec (lot C, E85).
 *
 * L'enregistrement n'est pas atomique (EP-011) : une requête groupée, une par
 * modification, une par suppression. Une réponse peut se perdre après
 * l'écriture, ou une partie seulement des opérations aboutir. Les réponses HTTP
 * ne disent donc pas ce qui est en base ; seule la relecture le dit.
 *
 * Règle commune aux deux écrans de saisie (par matière, par élève) :
 *  - attendre la fin de TOUTES les opérations, relire la base ;
 *  - remettre par-dessus les seules cases envoyées qui sont encore en attente
 *    au regard de la base relue (R1 à R5) ;
 *  - si la relecture échoue, l'écran ne touche à rien (R6) ;
 *  - le compte rendu se fonde sur ce qui reste en attente après relecture (R7).
 *
 * Une case est désignée par une clé propre à l'écran (`cleParMatiere`,
 * `cleParEleve`). Fonctions pures, sans React ni DOM.
 */
import { parseScore } from '@/lib/grades/score-input'

/** Case en attente au moment de l'envoi. `valeur` vide : suppression demandée. */
export interface CaseEnvoyee {
  readonly cle: string
  /** Texte tel que tapé (« 12,5 » garde sa virgule à l'écran). */
  readonly valeur: string
}

export interface NoteEnBase {
  readonly id: string
  readonly score: number
}

/** Grille par matière : une ligne par élève, une colonne par sous-matière. */
export function cleParMatiere(enrollmentId: string, sectionId?: string | null): string {
  return sectionId ? `${enrollmentId}::${sectionId}` : enrollmentId
}

/** Saisie par élève : une ligne par matière ou sous-matière. */
export function cleParEleve(classSubjectId: string, sectionId?: string | null): string {
  return sectionId ? `${classSubjectId}::${sectionId}` : classSubjectId
}

/** Notes relues, indexées par case. */
export function baseParCle<G extends { id: string; studentScore: number }>(
  notes: readonly G[],
  cle: (note: G) => string,
): Map<string, NoteEnBase> {
  const base = new Map<string, NoteEnBase>()
  for (const n of notes) base.set(cle(n), { id: n.id, score: Number(n.studentScore) })
  return base
}

/**
 * Une case reste-t-elle en attente au regard de la base ?
 *  - vidée : oui tant qu'une note existe en base (R4) ;
 *  - remplie : oui sauf si la base porte la même valeur (R3), quelle que soit
 *    la réponse reçue. Une valeur différente écrite ailleurs ne vaut pas
 *    enregistrement (R5).
 */
export function estEnAttente(valeur: string, enBase: NoteEnBase | undefined): boolean {
  if (!valeur.trim()) return enBase !== undefined
  if (!enBase) return true
  const score = parseScore(valeur)
  return score === null || score !== enBase.score
}

export interface Reprise {
  /** Cases à remettre à l'écran par-dessus la base relue, avec le texte tapé. */
  readonly remises: ReadonlyMap<string, string>
  /** Nombre de cases encore en attente (taille de `remises`). */
  readonly restantes: number
}

/**
 * Après relecture réussie : ce qui reste de la saisie envoyée (R1 à R5). Toute
 * case absente de `remises` montre la valeur de la base (R2).
 */
export function reprendreApresRelecture(
  envoyees: readonly CaseEnvoyee[],
  base: ReadonlyMap<string, NoteEnBase>,
): Reprise {
  const remises = new Map<string, string>()
  for (const c of envoyees) {
    if (estEnAttente(c.valeur, base.get(c.cle))) remises.set(c.cle, c.valeur)
  }
  return { remises, restantes: remises.size }
}

/**
 * Texte de chaque case après relecture : la valeur de la base, sauf pour les
 * cases remises, qui gardent le texte tapé (vide compris : suppression encore
 * en attente). Même forme que le pré-remplissage des écrans, `String(score)`.
 */
export function valeursApresRelecture(
  base: ReadonlyMap<string, NoteEnBase>,
  reprise: Pick<Reprise, 'remises'> | null,
): Map<string, string> {
  const valeurs = new Map<string, string>()
  for (const [cle, note] of base) valeurs.set(cle, String(note.score))
  if (reprise) for (const [cle, valeur] of reprise.remises) valeurs.set(cle, valeur)
  return valeurs
}

// ── Saisie du mode non affiché (grille par matière, complément Q1) ───────────

/** Case telle qu'à l'écran, validité comprise. */
export interface SaisieCase {
  readonly value: string
  readonly isValid: boolean
  readonly error?: string
}

/** Case du mode non affiché, conservée sans être envoyée. */
export interface CaseConservee extends SaisieCase {
  readonly cle: string
}

/**
 * Cases du mode non affiché à conserver, relevées au moment de l'envoi : celles
 * qui diffèrent de la base, valeurs invalides comprises. Elles ne sont jamais
 * envoyées.
 */
export function casesModifiees(
  saisie: Iterable<readonly [string, SaisieCase]>,
  base: ReadonlyMap<string, NoteEnBase>,
): CaseConservee[] {
  const cases: CaseConservee[] = []
  for (const [cle, c] of saisie) {
    if (!c.isValid || estEnAttente(c.value, base.get(cle))) cases.push({ cle, ...c })
  }
  return cases
}

/**
 * Saisie de la grille après relecture : la base, les cases envoyées encore en
 * attente (texte tapé, valides puisqu'elles ont passé la validation à l'envoi),
 * puis les cases conservées du mode non affiché, avec leur validité.
 */
export function saisieApresRelecture(
  base: ReadonlyMap<string, NoteEnBase>,
  reprise: Pick<Reprise, 'remises'> | null,
  conservees: readonly CaseConservee[],
): Map<string, SaisieCase> {
  const saisie = new Map<string, SaisieCase>()
  for (const [cle, value] of valeursApresRelecture(base, reprise)) saisie.set(cle, { value, isValid: true })
  for (const { cle, ...c } of conservees) saisie.set(cle, c)
  return saisie
}

/**
 * Cases conservées qui ne sont pas enregistrées au regard de la base relue :
 * invalides, ou encore en attente. `base` null (relecture en échec) : toutes.
 */
export function nombreNonEnregistrees(
  conservees: readonly CaseConservee[],
  base: ReadonlyMap<string, NoteEnBase> | null,
): number {
  if (!base) return conservees.length
  return conservees.filter((c) => !c.isValid || estEnAttente(c.value, base.get(c.cle))).length
}

/** Avertissement sur la saisie du mode non affiché (complément Q1). */
export function texteAutreMode(libelleMode: string, n: number): string {
  return n === 1
    ? `1 note saisie en mode ${libelleMode} n'est pas enregistrée. Changez de mode pour la vérifier.`
    : `${n} notes saisies en mode ${libelleMode} ne sont pas enregistrées. Changez de mode pour les vérifier.`
}

/**
 * Contexte d'une saisie (salle, matière, étape, élève). Une saisie conservée,
 * ou une réponse tardive, n'est appliquée que dans son contexte d'origine (R10).
 */
export type Contexte = Readonly<Record<string, string | null | undefined>>

export function memeContexte(a: Contexte, b: Contexte): boolean {
  const cles = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of cles) if ((a[k] ?? null) !== (b[k] ?? null)) return false
  return true
}

/**
 * Une reprise ne s'applique qu'à la lecture qui l'a produite (même tableau de
 * notes : tout autre chargement la périme) et dans son contexte (R10). Quand
 * elle s'applique, l'écran garde aussi son mode de saisie (R9).
 */
export function repriseApplicable<T>(
  reprise: { readonly notes: T; readonly contexte: Contexte } | null | undefined,
  notes: T,
  contexte: Contexte,
): boolean {
  return !!reprise && reprise.notes === notes && memeContexte(reprise.contexte, contexte)
}

// ── Envoi puis relecture ─────────────────────────────────────────────────────

export type Relecture<T> =
  | { readonly ok: true; readonly notes: T }
  | { readonly ok: false; readonly raison: string }

export interface ResultatEnvoi<T> {
  /** Une raison par opération refusée, dans l'ordre des opérations. */
  readonly raisonsEchec: string[]
  /** Nombre d'opérations dont la réponse est un succès. */
  readonly reussies: number
  readonly relecture: Relecture<T>
}

/**
 * Lance toutes les opérations, attend qu'elles soient TOUTES terminées
 * (`Promise.all` s'arrêtait au premier échec pendant que les autres
 * continuaient), puis relit la base (R1). La relecture a lieu même si tout a
 * réussi : c'est elle qui fait foi, pas les réponses.
 */
export async function envoyerPuisRelire<T>(
  operations: ReadonlyArray<() => Promise<unknown>>,
  relire: () => Promise<T>,
  raison: (erreur: unknown, phase: 'envoi' | 'relecture') => string,
): Promise<ResultatEnvoi<T>> {
  const issues = await Promise.allSettled(operations.map((op) => op()))
  const raisonsEchec: string[] = []
  for (const i of issues) if (i.status === 'rejected') raisonsEchec.push(raison(i.reason, 'envoi'))
  let relecture: Relecture<T>
  try {
    relecture = { ok: true, notes: await relire() }
  } catch (e) {
    relecture = { ok: false, raison: raison(e, 'relecture') }
  }
  return { raisonsEchec, reussies: issues.length - raisonsEchec.length, relecture }
}

// ── Compte rendu ─────────────────────────────────────────────────────────────

export interface CauseEchec {
  readonly raison: string
  /** Nombre d'opérations refusées pour cette raison. */
  readonly nombre: number
}

/** Raisons distinctes, dans l'ordre d'apparition. */
export function regrouperCauses(raisons: readonly string[]): CauseEchec[] {
  const compte = new Map<string, number>()
  for (const r of raisons) compte.set(r, (compte.get(r) ?? 0) + 1)
  return [...compte].map(([raison, nombre]) => ({ raison, nombre }))
}

export type Issue =
  /** Relecture faite, `restantes` cases encore en attente (0 : succès). */
  | { readonly relue: true; readonly restantes: number }
  /** Relecture en échec : état de la base inconnu, saisie gardée telle quelle. */
  | { readonly relue: false }

export interface CompteRendu {
  readonly succes: boolean
  readonly titre: string
  readonly texte: string
  /** Raisons à afficher (vide en cas de succès). */
  readonly causes: readonly CauseEchec[]
  /** Saisie du mode non affiché, non envoyée (grille par matière). */
  readonly avertissement: string | null
}

export interface OptionsCompteRendu {
  /** Erreur de la relecture, si elle a échoué. */
  readonly raisonRelecture?: string
  /**
   * Grille par matière : libellés des deux modes, tels qu'à l'écran, et
   * nombre de cases du mode non affiché qui ne sont pas enregistrées.
   */
  readonly modes?: { readonly affiche: string; readonly autre: string; readonly nonEnregistrees: number }
}

/** Raison donnée quand aucune opération n'a été refusée mais que la base diffère. */
export const RAISON_BASE_DIFFERENTE = 'La note relue dans la base est différente de la saisie.'

/**
 * Compte rendu d'un enregistrement (R6, R7). `raisonsEchec` : une entrée par
 * opération refusée ; `raisonRelecture` : erreur de la relecture, si elle a
 * échoué. Ne dit jamais que rien n'a été enregistré ni que l'écran est à jour
 * quand la relecture a échoué.
 */
export function compteRendu(
  issue: Issue,
  raisonsEchec: readonly string[],
  options: OptionsCompteRendu = {},
): CompteRendu {
  const { raisonRelecture, modes } = options
  const autreEnAttente = modes !== undefined && modes.nonEnregistrees > 0
  const avertissement = autreEnAttente ? texteAutreMode(modes.autre, modes.nonEnregistrees) : null
  if (!issue.relue) {
    return {
      succes: false,
      titre: 'Enregistrement non vérifié',
      texte:
        "L'état de la base n'a pas pu être vérifié : la relecture des notes a échoué. " +
        'Votre saisie est toujours à l\'écran. Enregistrez à nouveau.',
      causes: regrouperCauses([
        ...(raisonRelecture ? [raisonRelecture] : []),
        ...raisonsEchec,
      ]),
      avertissement,
    }
  }
  const n = issue.restantes
  if (n === 0) {
    // Le succès du mode affiché, sans laisser croire que tout est enregistré
    // quand l'autre mode a une saisie en attente (Q1). Texte vide : l'écran
    // donne ses compteurs. Aucune raison d'échec quand rien ne reste (Q4).
    const texte = autreEnAttente
      ? `Les notes saisies en mode ${modes.affiche} sont bien enregistrées.`
      : raisonsEchec.length > 0 ? 'Toutes les notes sont bien enregistrées.' : ''
    return { succes: true, titre: 'Notes enregistrées', texte, causes: [], avertissement }
  }
  const texte = n === 1
    ? "1 note n'est pas enregistrée. Elle est toujours à l'écran. Enregistrez à nouveau."
    : `${n} notes ne sont pas enregistrées. Elles sont toujours à l'écran. Enregistrez à nouveau.`
  return {
    succes: false,
    titre: 'Enregistrement incomplet',
    texte,
    causes: regrouperCauses(raisonsEchec.length > 0 ? raisonsEchec : [RAISON_BASE_DIFFERENTE]),
    avertissement,
  }
}
