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

/** Colonnes fixes : rang, nom, prénom, moyenne, lettre, mention (px). */
export const COLONNES_FIXES = {
  normal: { rang: 34, nom: 130, prenom: 110, moyenne: 62, lettre: 44, mention: 96 },
  compact: { rang: 28, nom: 112, prenom: 92, moyenne: 54, lettre: 36, mention: 88 },
} as const

/** Largeur plancher d'une colonne de matière : « 15.75/20* » ou un code tiennent sans coupure. */
export const MATIERE_MIN_PX = { normal: 58, compact: 44 } as const

/** Largeur plafond d'une colonne de matière : peu de matières, tableau plus étroit que la page. */
export const MATIERE_MAX_PX = 96

/** Espaces intérieurs des cellules (px). Seule variable réduite d'abord (C3). */
export const ESPACES_PX = { normal: 10, compact: 4 } as const

export type ModeLargeur = 'normal' | 'compact'

export type Largeurs =
  | { ok: true; mode: ModeLargeur; fixes: (typeof COLONNES_FIXES)[ModeLargeur]; matiere: number; espace: number }
  | { ok: false; matieres: number; maximum: number }

function somme(o: Record<string, number>): number {
  return Object.values(o).reduce((s, v) => s + v, 0)
}

/** Nombre de colonnes de matière que tient une page, par mode. */
export function maximumMatieres(mode: ModeLargeur, largeur = LARGEUR_UTILE_PX): number {
  return Math.floor((largeur - somme(COLONNES_FIXES[mode])) / MATIERE_MIN_PX[mode])
}

/**
 * Largeurs des colonnes pour `matieres` colonnes de matière : espaces normaux
 * si tout tient, sinon espaces réduits, sinon refus (`ok: false`) : l'écran
 * bloque le PDF plutôt que de couper à droite.
 */
export function largeurs(matieres: number, largeur = LARGEUR_UTILE_PX): Largeurs {
  for (const mode of ['normal', 'compact'] as const) {
    if (matieres <= maximumMatieres(mode, largeur)) {
      const fixes = COLONNES_FIXES[mode]
      const reste = largeur - somme(fixes)
      const matiere = matieres > 0 ? Math.min(MATIERE_MAX_PX, Math.floor(reste / matieres)) : 0
      return { ok: true, mode, fixes, matiere, espace: ESPACES_PX[mode] }
    }
  }
  return { ok: false, matieres, maximum: maximumMatieres('compact', largeur) }
}
