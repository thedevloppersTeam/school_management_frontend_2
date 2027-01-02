/**
 * Rapport statistique de classe — DÉCOUPE EN PAGES et LARGEURS (chantier 4, lot B, C1 à C4).
 *
 * Fonctions pures : des hauteurs mesurées dans le navigateur deviennent des
 * pages. Aucune dépendance React ni DOM (tests : __tests__/pagination.test.ts).
 *
 * Règles :
 *  - une ligne n'est jamais coupée : elle est entière sur une page ;
 *  - l'en-tête du tableau (et le titre du groupe) est répété sur chaque page
 *    où le groupe apparaît ;
 *  - chaque groupe (filière) après le premier commence sur une nouvelle page ;
 *  - la ligne « Moy. classe » reste avec la dernière ligne d'élève ; la
 *    synthèse du groupe, les départs et la légende restent avec ce qui les
 *    précède : aucun n'est jamais seul sur une page ;
 *  - un enchaînement plus haut qu'une page vide est posé quand même, et la
 *    page est marquée `depassement` : l'écran bloque alors le PDF.
 */

// ── Papier ──────────────────────────────────────────────────────────────────

/** Rendu CSS : 96 px par pouce. */
export const CSS_DPI = 96

/** 8½ × 14, paysage : 14 pouces de large, 8½ de haut. */
export const PAGE_IN = { width: 14, height: 8.5 } as const
export const PAGE_PX = { width: PAGE_IN.width * CSS_DPI, height: PAGE_IN.height * CSS_DPI } as const

/** Marge de la page, en px (0,375 pouce). */
export const MARGE_PX = 36

/** Largeur utile d'une page. */
export const LARGEUR_UTILE_PX = PAGE_PX.width - 2 * MARGE_PX

/** Réserve de sécurité par page, en px : arrondis des mesures, bordures fusionnées. */
export const RESERVE_PX = 6

// ── Découpe ─────────────────────────────────────────────────────────────────

export interface MesuresGroupe {
  /** Titre du groupe (0 sans titre). */
  titre: number
  /** En-tête du tableau, avec l'espace qui suit le tableau. */
  entete: number
  /** Une hauteur par ligne d'élève, dans l'ordre. */
  lignes: number[]
  /** Ligne « Moy. classe ». */
  moyenne: number
  /** Synthèse du groupe (0 : pas de synthèse). */
  synthese: number
}

export interface MesuresRapport {
  /** Hauteur disponible pour le contenu d'une page (sous l'en-tête de page). */
  hauteurUtile: number
  /** Synthèse de la salle, en haut de la première page. */
  salle: number
  groupes: MesuresGroupe[]
  /** Liste des départs à compléter (0 : aucun). */
  departs: number
  legende: number
}

export type Bloc =
  | { type: 'salle' }
  | {
      type: 'tableau'
      groupe: number
      /** Lignes [debut, fin) du groupe. */
      debut: number
      fin: number
      moyenne: boolean
      /** Le groupe a déjà paru sur une page précédente. */
      suite: boolean
    }
  | { type: 'synthese'; groupe: number }
  | { type: 'departs' }
  | { type: 'legende' }

export interface Page {
  blocs: Bloc[]
  /** Hauteur occupée, en px. */
  hauteur: number
  /** Un enchaînement indivisible dépasse la page. */
  depassement: boolean
}

type Unite =
  | { type: 'salle'; h: number }
  | { type: 'ligne'; groupe: number; index: number; h: number }
  | { type: 'moyenne'; groupe: number; h: number }
  | { type: 'synthese'; groupe: number; h: number }
  | { type: 'departs'; h: number }
  | { type: 'legende'; h: number }

interface Enchainement {
  nouvellePage: boolean
  unites: Unite[]
}

function enchainements(m: MesuresRapport): Enchainement[] {
  const out: Enchainement[] = []
  const ouvrir = (u: Unite, nouvellePage = false) => out.push({ nouvellePage, unites: [u] })
  const lier = (u: Unite) => {
    if (out.length === 0) ouvrir(u)
    else out[out.length - 1].unites.push(u)
  }

  ouvrir({ type: 'salle', h: m.salle })
  m.groupes.forEach((g, gi) => {
    const nouvelle = gi > 0
    g.lignes.forEach((h, i) => ouvrir({ type: 'ligne', groupe: gi, index: i, h }, nouvelle && i === 0))
    const moyenne: Unite = { type: 'moyenne', groupe: gi, h: g.moyenne }
    if (g.lignes.length > 0) lier(moyenne)
    else ouvrir(moyenne, nouvelle)
    if (g.synthese > 0) lier({ type: 'synthese', groupe: gi, h: g.synthese })
  })
  if (m.departs > 0) lier({ type: 'departs', h: m.departs })
  lier({ type: 'legende', h: m.legende })
  return out
}

function pageVide(): Page {
  return { blocs: [], hauteur: 0, depassement: false }
}

/** Pose une unité sur la page ; renvoie la hauteur ajoutée. */
function poser(page: Page, u: Unite, m: MesuresRapport): number {
  const dernier = page.blocs[page.blocs.length - 1]
  let h = u.h
  if (u.type === 'ligne' || u.type === 'moyenne') {
    const g = m.groupes[u.groupe]
    const n = g.lignes.length
    if (dernier?.type === 'tableau' && dernier.groupe === u.groupe && !dernier.moyenne) {
      if (u.type === 'ligne') dernier.fin = u.index + 1
      else dernier.moyenne = true
    } else {
      h += g.titre + g.entete
      const debut = u.type === 'ligne' ? u.index : n
      page.blocs.push({
        type: 'tableau',
        groupe: u.groupe,
        debut,
        fin: u.type === 'ligne' ? u.index + 1 : n,
        moyenne: u.type === 'moyenne',
        suite: debut > 0,
      })
    }
  } else if (u.type === 'synthese') {
    page.blocs.push({ type: 'synthese', groupe: u.groupe })
  } else {
    page.blocs.push({ type: u.type })
  }
  page.hauteur += h
  return h
}

function copie(page: Page): Page {
  return { blocs: page.blocs.map((b) => ({ ...b })), hauteur: page.hauteur, depassement: page.depassement }
}

function hauteurSur(page: Page, e: Enchainement, m: MesuresRapport): number {
  const essai = copie(page)
  return e.unites.reduce((s, u) => s + poser(essai, u, m), 0)
}

/** Découpe le rapport en pages. Toujours au moins une page. */
export function decouper(m: MesuresRapport): Page[] {
  const limite = m.hauteurUtile - RESERVE_PX
  const pages: Page[] = []
  let page = pageVide()
  const changer = () => {
    pages.push(page)
    page = pageVide()
  }

  for (const e of enchainements(m)) {
    if (e.nouvellePage && page.blocs.length > 0) changer()
    if (page.blocs.length > 0 && page.hauteur + hauteurSur(page, e, m) > limite) changer()
    for (const u of e.unites) poser(page, u, m)
    if (page.hauteur > limite) page.depassement = true
  }
  pages.push(page)
  return pages
}

// ── Largeurs ────────────────────────────────────────────────────────────────
//
// Largeurs tirées de mesures d'Inter (police de l'application) dans Chromium,
// avec les styles de la feuille (rapport-classe-feuille.tsx) ; elles valent
// pour ces styles seulement (correction de mise en page du lot B, C1 à C4,
// et titres de colonnes, T4) :
//  - titres en capitales grasses, 11 px (normal) ou 10 px (réduit), 2 px
//    d'espace intérieur de chaque côté : « MOY./10 » 48,8 px, « LETTRE »
//    44,2 px ;
//  - titres de matière (nom court, casse normale, gras) : le mot le plus large
//    des noms de 8e AF et de NS4, « Philosophie », 62,9 px (11 px) ou 57,2 px
//    (10 px), soit 61,2 px avec les espaces en réduit : 58 px ne suffisent pas
//    (T4) ; « Littérature » 56,0 ou 50,9 px ;
//  - notes en chiffres tabulaires, 12 px (normal) ou 11 px (réduit) :
//    « 89.75* » 42,2 ou 38,7 px, « 15.75/20* » 62,1 ou 56,9 px (en réduit,
//    la case passe à la ligne après « / ») ;
//  - pastille de mention, 10 px : « Dispensé de l'étape » 94,6 px sur une
//    ligne (normal), « Dispensé de » 59,7 px sur deux lignes (réduit).

/**
 * Réserve de largeur (px) : les bordures fusionnées élargissent le tableau de
 * quelques dixièmes de pixel au-delà de la somme des colonnes (mesuré : 0,3 px
 * à 20 colonnes).
 */
export const RESERVE_LARGEUR_PX = 2

/** Largeur que les colonnes peuvent occuper. */
export const LARGEUR_TABLEAU_PX = LARGEUR_UTILE_PX - RESERVE_LARGEUR_PX

/** Colonnes fixes hors noms : rang, moyenne, lettre, mention (px). */
export const COLONNES_FIXES = {
  normal: { rang: 34, moyenne: 58, lettre: 54, mention: 120 },
  compact: { rang: 26, moyenne: 50, lettre: 32, mention: 74 },
} as const

/**
 * Nom et prénom : plancher (normal : largeurs d'avant la correction, jamais
 * moins) et plafond (C2). Entre les deux, le reste de la page.
 */
export const NOMS_PX = {
  min: { normal: { nom: 130, prenom: 110 }, compact: { nom: 80, prenom: 66 } },
  max: { nom: 210, prenom: 180 },
} as const

/**
 * Colonne de matière : largeur utile à son contenu (C2), un mot de titre de
 * 11 lettres (« Philosophie ») sur une ligne ; en réduit, elle descend
 * jusqu'au plancher si la page l'exige (20 colonnes, C3).
 */
export const MATIERE_PX = { normal: 68, compact: 58, plancher: 47 } as const

/**
 * T4 : jusqu'à MATIERES_TITRES colonnes, aucun mot de titre coupé. En réduit,
 * la matière est élargie au-delà de 58 px, jusqu'à MATIERE_PX.normal (68 px),
 * en prenant sur Nom et Prénom, jamais sous leur plancher normal (130 et 110 px).
 */
export const MATIERES_TITRES = 12

/** Espace intérieur (gauche et droite) des cellules de texte : rang, noms, moyenne, lettre, mention (px). */
export const ESPACES_PX = { normal: 6, compact: 2 } as const

/** Espace intérieur des titres de colonnes et des cases de notes (px), dans les deux modes (C1). */
export const ESPACE_SERRE_PX = 2

export type ModeLargeur = 'normal' | 'compact'

export interface ColonnesFixes {
  rang: number
  nom: number
  prenom: number
  moyenne: number
  lettre: number
  mention: number
}

export type Largeurs =
  | { ok: true; mode: ModeLargeur; fixes: ColonnesFixes; matiere: number; espace: number }
  | { ok: false; matieres: number; maximum: number }

function somme(o: Record<string, number>): number {
  return Object.values(o).reduce((s, v) => s + v, 0)
}

const nomsMin = (mode: ModeLargeur) => NOMS_PX.min[mode].nom + NOMS_PX.min[mode].prenom

/** Place laissée aux colonnes de matière, noms au plancher du mode `noms`. */
function placeMatieres(mode: ModeLargeur, largeur: number, noms: ModeLargeur = mode): number {
  return largeur - somme(COLONNES_FIXES[mode]) - nomsMin(noms)
}

/** Nombre de colonnes de matière que tient une page, par mode. */
export function maximumMatieres(mode: ModeLargeur, largeur = LARGEUR_TABLEAU_PX): number {
  return Math.floor(placeMatieres(mode, largeur) / (mode === 'normal' ? MATIERE_PX.normal : MATIERE_PX.plancher))
}

/** Largeur d'une colonne de matière, ou null si le mode ne tient pas `matieres` colonnes. */
function largeurMatiere(mode: ModeLargeur, matieres: number, largeur: number): number | null {
  if (matieres === 0) return 0
  if (mode === 'normal') return matieres * MATIERE_PX.normal <= placeMatieres(mode, largeur) ? MATIERE_PX.normal : null
  const w = Math.min(MATIERE_PX.compact, Math.floor(placeMatieres(mode, largeur) / matieres))
  if (w < MATIERE_PX.plancher) return null
  if (matieres > MATIERES_TITRES) return w
  // T4 : élargie, noms au plancher normal.
  return Math.max(w, Math.min(MATIERE_PX.normal, Math.floor(placeMatieres(mode, largeur, 'normal') / matieres)))
}

/**
 * Reste de la page partagé entre nom et prénom, au prorata des plafonds
 * (210 : 180), chacun entre son plancher et son plafond. Au-delà des
 * plafonds, le tableau est plus étroit que la page.
 */
function noms(mode: ModeLargeur, reste: number): { nom: number; prenom: number } {
  const { min, max } = NOMS_PX
  const nom = Math.min(max.nom, Math.max(min[mode].nom, Math.floor((reste * max.nom) / (max.nom + max.prenom))))
  return { nom, prenom: Math.min(max.prenom, reste - nom) }
}

/**
 * Largeurs des colonnes pour `matieres` colonnes de matière : mode normal si
 * tout tient avec les noms au plancher, sinon mode réduit, sinon refus
 * (`ok: false`) : l'écran bloque le PDF plutôt que de couper à droite.
 */
export function largeurs(matieres: number, largeur = LARGEUR_TABLEAU_PX): Largeurs {
  for (const mode of ['normal', 'compact'] as const) {
    const matiere = largeurMatiere(mode, matieres, largeur)
    if (matiere === null) continue
    const f = COLONNES_FIXES[mode]
    const reste = largeur - somme(f) - matieres * matiere
    const plancherNoms = mode === 'compact' && matieres <= MATIERES_TITRES ? 'normal' : mode
    return { ok: true, mode, fixes: { ...f, ...noms(plancherNoms, reste) }, matiere, espace: ESPACES_PX[mode] }
  }
  return { ok: false, matieres, maximum: maximumMatieres('compact', largeur) }
}
