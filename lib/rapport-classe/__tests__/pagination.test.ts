/**
 * Rapport de classe, lot B — découpe en pages et largeurs (lib/rapport-classe/pagination.ts).
 * Hauteurs fictives, sans navigateur.
 */
import { describe, expect, it } from 'vitest'
import {
  decouper,
  largeurs,
  LARGEUR_TABLEAU_PX,
  LARGEUR_UTILE_PX,
  MATIERE_PX,
  MATIERES_TITRES,
  maximumMatieres,
  NOMS_PX,
  RESERVE_PX,
  type Bloc,
  type MesuresGroupe,
  type MesuresRapport,
  type Page,
} from '../pagination'

const H = 650

function groupe(n: number, h: (i: number) => number = () => 30, synthese = 0, titre = 0): MesuresGroupe {
  return { titre, entete: 70, lignes: Array.from({ length: n }, (_, i) => h(i)), moyenne: 32, synthese }
}

function mesures(groupes: MesuresGroupe[], extra: Partial<MesuresRapport> = {}): MesuresRapport {
  return { hauteurUtile: H, salle: 160, groupes, departs: 0, legende: 40, ...extra }
}

type Tableau = Extract<Bloc, { type: 'tableau' }>
const tableaux = (p: Page) => p.blocs.filter((b): b is Tableau => b.type === 'tableau')

/** Lignes posées, dans l'ordre, sous la forme « groupe:index ». */
function lignesPosees(pages: Page[]): string[] {
  return pages.flatMap((p) => tableaux(p).flatMap((t) => Array.from({ length: t.fin - t.debut }, (_, k) => `${t.groupe}:${t.debut + k}`)))
}

function lignesAttendues(m: MesuresRapport): string[] {
  return m.groupes.flatMap((g, gi) => g.lignes.map((_, i) => `${gi}:${i}`))
}

/** Invariants communs à toute découpe. */
function verifier(m: MesuresRapport, pages: Page[]) {
  // Aucune ligne perdue ni en double, ordre conservé.
  expect(lignesPosees(pages)).toEqual(lignesAttendues(m))
  for (const p of pages) {
    expect(p.blocs.length).toBeGreaterThan(0)
    if (!p.depassement) expect(p.hauteur).toBeLessThanOrEqual(H - RESERVE_PX)
    for (const t of tableaux(p)) {
      // Moy. classe jamais seule : avec au moins une ligne du groupe s'il en a.
      if (t.moyenne && m.groupes[t.groupe].lignes.length > 0) expect(t.fin - t.debut).toBeGreaterThan(0)
    }
    // Légende, synthèse de groupe et départs jamais seuls sur une page.
    const seuls = p.blocs.every((b) => b.type === 'legende' || b.type === 'synthese' || b.type === 'departs')
    expect(seuls).toBe(false)
  }
  // Une seule ligne Moy. classe par groupe, une seule légende.
  m.groupes.forEach((_, gi) => {
    expect(pages.flatMap(tableaux).filter((t) => t.groupe === gi && t.moyenne)).toHaveLength(1)
  })
  expect(pages.flatMap((p) => p.blocs).filter((b) => b.type === 'legende')).toHaveLength(1)
  // Chaque groupe après le premier commence en haut d'une page.
  m.groupes.forEach((_, gi) => {
    if (gi === 0) return
    const p = pages.find((pg) => tableaux(pg).some((t) => t.groupe === gi))!
    expect(p.blocs[0]).toMatchObject({ type: 'tableau', groupe: gi, debut: 0 })
  })
  // La synthèse de la salle ouvre la première page.
  expect(pages[0].blocs[0]).toEqual({ type: 'salle' })
}

describe('découpe (C2, C4)', () => {
  it('0 élève : une page', () => {
    const m = mesures([groupe(0)])
    const pages = decouper(m)
    expect(pages).toHaveLength(1)
    verifier(m, pages)
    expect(tableaux(pages[0])[0]).toMatchObject({ debut: 0, fin: 0, moyenne: true })
  })

  it('aucun groupe : une page, synthèse et légende', () => {
    const m = mesures([])
    const pages = decouper(m)
    expect(pages).toHaveLength(1)
    expect(pages[0].blocs.map((b) => b.type)).toEqual(['salle', 'legende'])
  })

  it('1 élève', () => {
    const m = mesures([groupe(1)])
    const pages = decouper(m)
    expect(pages).toHaveLength(1)
    verifier(m, pages)
  })

  it('25 élèves : tiennent sur deux pages, en-tête répété', () => {
    const m = mesures([groupe(25)])
    const pages = decouper(m)
    verifier(m, pages)
    expect(pages).toHaveLength(2)
    // L'en-tête (70) est compté sur chaque page où le groupe paraît.
    expect(pages[1].blocs[0]).toMatchObject({ type: 'tableau', suite: true })
    expect(pages[0].hauteur).toBe(160 + 70 + tableaux(pages[0])[0].fin * 30)
  })

  it('60 élèves', () => {
    const m = mesures([groupe(60)])
    const pages = decouper(m)
    verifier(m, pages)
    expect(pages.length).toBeGreaterThanOrEqual(3)
    expect(pages.slice(1).every((p) => (p.blocs[0] as Tableau).suite)).toBe(true)
  })

  it('lignes de hauteurs différentes', () => {
    const m = mesures([groupe(60, (i) => (i % 7 === 0 ? 52 : i % 3 === 0 ? 41 : 28))])
    verifier(m, decouper(m))
  })

  it('ligne de moyenne jamais seule : la dernière ligne la suit sur la page suivante', () => {
    // 160 + 70 + 13 × 30 = 620 ; la 14e ligne tient (650 - 6 = 644 → 650 non),
    // on règle pour que la dernière ligne tienne mais pas la moyenne.
    const n = 13
    const m = mesures([groupe(n)], { hauteurUtile: 160 + 70 + n * 30 + 20 + RESERVE_PX })
    const pages = decouper({ ...m })
    expect(pages).toHaveLength(2)
    const t2 = tableaux(pages[1])[0]
    expect(t2).toMatchObject({ debut: n - 1, fin: n, moyenne: true, suite: true })
    // Invariant sur la hauteur choisie.
    expect(lignesPosees(pages)).toEqual(lignesAttendues(m))
  })

  it('légende jamais seule : elle reste avec la moyenne', () => {
    const n = 10
    const exact = 160 + 70 + n * 30 + 32
    const m = mesures([groupe(n)], { hauteurUtile: exact + 10 + RESERVE_PX })
    const pages = decouper(m)
    expect(pages).toHaveLength(2)
    expect(pages[1].blocs.map((b) => b.type)).toEqual(['tableau', 'legende'])
    expect(tableaux(pages[1])[0].fin - tableaux(pages[1])[0].debut).toBe(1)
  })

  it('deux filières et « Sans filière » : chaque groupe sur une nouvelle page, synthèse avec sa moyenne', () => {
    const m = mesures([groupe(20, () => 30, 180, 22), groupe(3, () => 30, 180, 22), groupe(1, () => 30, 180, 22)], { departs: 60 })
    const pages = decouper(m)
    verifier(m, pages)
    for (const p of pages) {
      const i = p.blocs.findIndex((b) => b.type === 'synthese')
      if (i >= 0) expect(p.blocs[i - 1]).toMatchObject({ type: 'tableau', moyenne: true })
    }
    const dernier = pages[pages.length - 1].blocs.map((b) => b.type)
    expect(dernier.slice(-3)).toEqual(['synthese', 'departs', 'legende'])
  })

  it('enchaînement plus haut qu\'une page : posé, page marquée en dépassement', () => {
    const m = mesures([groupe(1)], { legende: 900 })
    const pages = decouper(m)
    expect(pages.some((p) => p.depassement)).toBe(true)
    expect(lignesPosees(pages)).toEqual(['0:0'])
  })

  it('hauteurs aléatoires : invariants tenus', () => {
    let graine = 7
    const alea = () => ((graine = (graine * 16807) % 2147483647) / 2147483647)
    for (let k = 0; k < 200; k++) {
      const gs = Array.from({ length: 1 + Math.floor(alea() * 3) }, () =>
        groupe(Math.floor(alea() * 70), () => 24 + Math.floor(alea() * 30), alea() < 0.5 ? 0 : 150, 20),
      )
      const m = mesures(gs, { departs: alea() < 0.3 ? 50 : 0 })
      verifier(m, decouper(m))
    }
  })
})

describe('largeurs (C3)', () => {
  it('espaces normaux tant que tout tient', () => {
    const l = largeurs(10)
    expect(l).toMatchObject({ ok: true, mode: 'normal', espace: 6 })
  })
  it('espaces réduits ensuite', () => {
    const n = maximumMatieres('normal') + 1
    expect(largeurs(n)).toMatchObject({ ok: true, mode: 'compact', espace: 2 })
  })
  it('refus au-delà : rien de coupé à droite', () => {
    const n = maximumMatieres('compact') + 1
    expect(largeurs(n)).toEqual({ ok: false, matieres: n, maximum: n - 1 })
  })
  it('le tableau ne dépasse jamais la largeur utile', () => {
    for (let n = 0; n <= maximumMatieres('compact'); n++) {
      const l = largeurs(n)
      if (!l.ok) throw new Error(`refus à ${n}`)
      const total = Object.values(l.fixes).reduce((s, v) => s + v, 0) + n * l.matiere
      expect(total).toBeLessThanOrEqual(LARGEUR_UTILE_PX)
    }
  })
})

describe('largeurs, correction de mise en page (C1 à C3)', () => {
  /** Largeurs d'avant la correction (commit 43c985c), mode normal : nom 130, prénom 110, jusqu'à 13 matières. */
  const AVANT_NORMAL = { nom: 130, prenom: 110, maximum: 13 }

  const total = (l: Extract<ReturnType<typeof largeurs>, { ok: true }>, n: number) =>
    Object.values(l.fixes).reduce((s, v) => s + v, 0) + n * l.matiere

  // Valeurs attendues, en px : [colonnes, mode, matière, nom, prénom].
  it.each([
    [1, 'normal', 68, 210, 180],
    [6, 'normal', 68, 210, 180],
    [12, 'compact', 68, 146, 126],
    [13, 'compact', 58, 179, 155],
    [14, 'compact', 58, 148, 128],
    [19, 'compact', 49, 84, 73],
    [20, 'compact', 47, 80, 68],
  ] as const)('%i colonne(s) : %s, matière %i px, nom %i px, prénom %i px', (n, mode, matiere, nom, prenom) => {
    const l = largeurs(n)
    if (!l.ok) throw new Error(`refus à ${n}`)
    expect({ mode: l.mode, matiere: l.matiere, nom: l.fixes.nom, prenom: l.fixes.prenom }).toEqual({ mode, matiere, nom, prenom })
    expect(total(l, n)).toBeLessThanOrEqual(LARGEUR_TABLEAU_PX)
  })

  it('21 colonnes : refus, PDF bloqué (maximum 20)', () => {
    expect(largeurs(21)).toEqual({ ok: false, matieres: 21, maximum: 20 })
  })

  it('C3 : le mode réduit accepte 20 colonnes, matière au plancher de 47 px ou plus', () => {
    expect(maximumMatieres('compact')).toBe(20)
    for (let n = maximumMatieres('normal') + 1; n <= 20; n++) {
      const l = largeurs(n)
      if (!l.ok) throw new Error(`refus à ${n}`)
      expect(l.mode).toBe('compact')
      expect(l.matiere).toBeGreaterThanOrEqual(MATIERE_PX.plancher)
      expect(l.matiere).toBeLessThanOrEqual(n <= MATIERES_TITRES ? MATIERE_PX.normal : MATIERE_PX.compact)
    }
  })

  it('C2 : matière à la largeur de son contenu en normal (68 px), noms bornés à 210 et 180 px', () => {
    for (let n = 0; n <= 20; n++) {
      const l = largeurs(n)
      if (!l.ok) throw new Error(`refus à ${n}`)
      if (l.mode === 'normal' && n > 0) expect(l.matiere).toBe(MATIERE_PX.normal)
      expect(l.fixes.nom).toBeLessThanOrEqual(NOMS_PX.max.nom)
      expect(l.fixes.prenom).toBeLessThanOrEqual(NOMS_PX.max.prenom)
      expect(l.fixes.nom).toBeGreaterThanOrEqual(NOMS_PX.min[l.mode].nom)
      expect(l.fixes.prenom).toBeGreaterThanOrEqual(NOMS_PX.min[l.mode].prenom)
    }
  })

  it('noms jamais plus étroits qu’avant en mode normal', () => {
    for (let n = 0; n <= AVANT_NORMAL.maximum; n++) {
      const l = largeurs(n)
      if (!l.ok || l.mode !== 'normal') continue
      expect(l.fixes.nom).toBeGreaterThanOrEqual(AVANT_NORMAL.nom)
      expect(l.fixes.prenom).toBeGreaterThanOrEqual(AVANT_NORMAL.prenom)
    }
  })

  it('jusqu’à 13 colonnes (ancienne limite du mode normal), noms au moins aussi larges qu’avant, même en mode réduit', () => {
    for (let n = 0; n <= AVANT_NORMAL.maximum; n++) {
      const l = largeurs(n)
      if (!l.ok) throw new Error(`refus à ${n}`)
      expect(l.fixes.nom).toBeGreaterThanOrEqual(AVANT_NORMAL.nom)
      expect(l.fixes.prenom).toBeGreaterThanOrEqual(AVANT_NORMAL.prenom)
    }
  })
})


describe('largeurs, titres de colonnes (T4)', () => {
  it('10 et 11 colonnes : inchangées, mode normal, matière à 68 px', () => {
    for (const n of [10, 11]) expect(largeurs(n)).toMatchObject({ ok: true, mode: 'normal', matiere: MATIERE_PX.normal })
  })
  it('12 colonnes : 58 px ne suffisent pas (« Philosophie » 61,2 px), matière élargie à 68 px, noms au moins 130 et 110 px', () => {
    const l = largeurs(12)
    if (!l.ok) throw new Error('refus à 12')
    expect(l.matiere).toBe(68)
    expect(l.fixes.nom).toBeGreaterThanOrEqual(130)
    expect(l.fixes.prenom).toBeGreaterThanOrEqual(110)
  })
  it('au-delà de 12 colonnes : largeurs de la correction, inchangées', () => {
    expect(largeurs(13)).toMatchObject({ ok: true, mode: 'compact', matiere: MATIERE_PX.compact })
  })
})
