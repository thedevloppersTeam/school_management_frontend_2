"use client"

/**
 * Rapport statistique de classe — FEUILLE IMPRIMABLE (chantier 4, lot B).
 *
 * Pages HTML de taille fixe, 14 × 8½ pouces à l'échelle 1 : l'aperçu les
 * réduit par une transformation CSS, le PDF capture les mêmes nœuds
 * (`[data-rapport-page]`, lib/rapport-classe/pdf.ts).
 *
 * Le style est celui de l'écran d'avant le lot (décision D1 d'Edy) : couleurs,
 * en-tête, synthèse, tableau, pastilles. Le composant n'affiche que des
 * chaînes déjà préparées (lib/rapport-classe/present.ts) : aucun chiffre n'y
 * est calculé, aucune couleur n'y dépend d'une comparaison à un seuil.
 *
 * Texte imprimé : 10 px au moins (7,5 points ; C3 en exige 7).
 */
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { legende, MENTION_PROVISOIRE, type GroupeVue, type RapportVue, type SyntheseVue, type TonMention } from "@/lib/rapport-classe/present"
import {
  ESPACE_SERRE_PX,
  LARGEUR_UTILE_PX,
  MARGE_PX,
  PAGE_PX,
  type Bloc,
  type Largeurs,
  type MesuresRapport,
  type Page,
} from "@/lib/rapport-classe/pagination"

type LargeursOk = Extract<Largeurs, { ok: true }>

/** Espace sous chaque tableau, compté dans la hauteur de son en-tête. */
const ESPACE_TABLEAU_PX = 12

// ── Styles (repris de l'écran d'avant le lot) ───────────────────────────────

const thBase: CSSProperties = {
  padding: "8px 10px",
  fontSize: "var(--text-2xs)",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "#2C4A6E",
  borderBottom: "2px solid #D1D5DB",
  textAlign: "center",
  // C1, T4 : passage à la ligne entre les mots ; un mot n'est coupé qu'en
  // dernier recours, s'il est plus large que sa colonne (largeurs :
  // pagination.ts ; jamais pour un nom court avec 12 colonnes ou moins).
  overflowWrap: "break-word",
}

const tdBase: CSSProperties = {
  padding: "7px 10px",
  fontSize: "var(--text-xs)",
  textAlign: "center",
  borderBottom: "1px solid #E8E6E3",
  color: "#1E1A17",
  fontVariantNumeric: "tabular-nums",
}

const FOND_RUBRIQUE = { R1: "#2C4A6E", R2: "#3A5F7D", R3: "#4A7396" } as const

const PASTILLES: Record<TonMention, { backgroundColor: string; color: string }> = {
  succes: { backgroundColor: "#E8F5EC", color: "#2D7D46" },
  erreur: { backgroundColor: "#FDE8E8", color: "#C43C3C" },
  avertissement: { backgroundColor: "#FEF6E0", color: "#C48B1A" },
  neutre: { backgroundColor: "#F1F5F9", color: "#5A7085" },
}

/** Couleur de la moyenne : suit la mention (B5). */
const ENCRE_MOYENNE: Record<TonMention, string> = {
  succes: "#2D7D46",
  erreur: "#C43C3C",
  avertissement: "#8A6212",
  neutre: "#5A7085",
}

/**
 * Styles de cellule du mode de largeur : titres et cases de notes serrés
 * (ESPACE_SERRE_PX), autres cellules à `espace` ; en mode réduit, titres en
 * 10 px et cases en 11 px (jamais sous 10 px, C3).
 */
function espaces(l: LargeursOk) {
  const reduit = l.mode === "compact"
  const td: CSSProperties = { ...tdBase, padding: `7px ${l.espace}px`, ...(reduit ? { fontSize: "var(--text-2xs)" } : {}) }
  return {
    th: { ...thBase, padding: `8px ${ESPACE_SERRE_PX}px`, ...(reduit ? { fontSize: "var(--text-3xs)", letterSpacing: "0.02em" } : {}) },
    td,
    note: { ...td, padding: `7px ${ESPACE_SERRE_PX}px` },
    reduit,
  }
}

/**
 * Case de note : une note n'est jamais coupée (C3). En mode réduit, une note
 * suivie de son barème (« 15.75/20* ») peut passer à la ligne après « / ».
 */
function Note({ texte, reduit }: { texte: string; reduit: boolean }) {
  if (!reduit || !texte.includes("/")) return <>{texte}</>
  const [note, ...reste] = texte.split("/")
  return <>{note}/<wbr />{reste.join("/")}</>
}

// ── En-tête de page ─────────────────────────────────────────────────────────

function EntetePage({ vue, numero, total }: { vue: RapportVue; numero: number; total: number }) {
  return (
    <div style={{ paddingBottom: "16px" }}>
      <div style={{ borderBottom: "2px solid #2C4A6E", paddingBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <p style={{ fontSize: "var(--text-lg)", fontWeight: 700, color: "#2A3740", fontFamily: "var(--font-serif)" }}>
            {vue.ecole}
          </p>
          <p style={{ fontSize: "var(--text-sm)", color: "#5C5955", marginTop: "2px" }}>
            Rapport statistique · {vue.classe} · {vue.etape}
          </p>
        </div>
        <div style={{ textAlign: "right", fontSize: "var(--text-xs)", color: "#78756F" }}>
          <p>Généré le {vue.date}</p>
          <p style={{ marginTop: "2px", fontWeight: 600, color: "#2C4A6E" }}>{vue.salle.resume}</p>
          <p style={{ marginTop: "2px" }}>Page {numero} / {total}</p>
        </div>
      </div>
      {vue.provisoire && (
        <p
          style={{
            marginTop: "8px",
            padding: "4px 10px",
            border: "1px solid #CAB383",
            backgroundColor: "#FEF6E0",
            color: "#8A6212",
            borderRadius: "4px",
            fontSize: "var(--text-sm)",
            fontWeight: 700,
            textAlign: "center",
            letterSpacing: "0.04em",
          }}
        >
          {MENTION_PROVISOIRE}
        </p>
      )}
    </div>
  )
}

// ── Synthèses ───────────────────────────────────────────────────────────────

function Tuile({ libelle, valeur, petite = false }: { libelle: string; valeur: string; petite?: boolean }) {
  return (
    <div style={{ backgroundColor: "#F1F5F9", borderRadius: "6px", padding: petite ? "6px 8px" : "10px 12px", textAlign: "center" }}>
      <p style={{ fontSize: "var(--text-3xs)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "#5A7085", marginBottom: "4px" }}>
        {libelle}
      </p>
      <p style={{ fontSize: petite ? "var(--text-sm)" : "var(--text-lg)", fontWeight: 700, color: "#2A3740", fontVariantNumeric: "tabular-nums" }}>
        {valeur}
      </p>
    </div>
  )
}

function Synthese({ synthese, titre }: { synthese: SyntheseVue; titre?: string }) {
  return (
    <div style={{ paddingBottom: "20px" }}>
      {titre && (
        <p style={{ fontSize: "var(--text-xs)", fontWeight: 700, color: "#2C4A6E", marginBottom: "6px" }}>{titre}</p>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: "10px" }}>
        {synthese.chiffres.map((k) => <Tuile key={k.libelle} libelle={k.libelle} valeur={k.valeur} />)}
      </div>
      <p style={{ fontSize: "var(--text-3xs)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", color: "#5A7085", margin: "10px 0 4px" }}>
        Répartition par lettre (nombre d’élèves)
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: "10px" }}>
        {synthese.repartition.map((k) => <Tuile key={k.libelle} libelle={k.libelle} valeur={k.valeur} petite />)}
      </div>
    </div>
  )
}

// ── Tableau ─────────────────────────────────────────────────────────────────

function TitreGroupe({ titre, suite }: { titre: string; suite: boolean }) {
  return (
    <p style={{ fontSize: "var(--text-sm)", fontWeight: 700, color: "#2A3740", paddingBottom: "6px" }}>
      {titre}{suite ? " (suite)" : ""}
    </p>
  )
}

function Colonnes({ groupe, largeurs }: { groupe: GroupeVue; largeurs: LargeursOk }) {
  const f = largeurs.fixes
  return (
    <colgroup>
      <col style={{ width: f.rang }} />
      <col style={{ width: f.nom }} />
      <col style={{ width: f.prenom }} />
      {groupe.colonnes.map((c) => <col key={c.classSubjectId} style={{ width: largeurs.matiere }} />)}
      <col style={{ width: f.moyenne }} />
      <col style={{ width: f.lettre }} />
      <col style={{ width: f.mention }} />
    </colgroup>
  )
}

function largeurTableau(groupe: GroupeVue, l: LargeursOk): number {
  const f = l.fixes
  return f.rang + f.nom + f.prenom + f.moyenne + f.lettre + f.mention + groupe.colonnes.length * l.matiere
}

function EnteteTableau({ groupe, largeurs }: { groupe: GroupeVue; largeurs: LargeursOk }) {
  const { th, reduit } = espaces(largeurs)
  const uneLigne: CSSProperties = { ...th, whiteSpace: "nowrap" }
  // T4 : nom court en casse normale, 11 px (normal) ou 10 px (réduit), retour
  // à la ligne entre les mots ; largeur de colonne suffisante pour qu'aucun mot
  // ne soit coupé jusqu'à 12 colonnes (pagination.ts, MATIERE_PX).
  const titreMatiere: CSSProperties = { ...th, textTransform: "none", letterSpacing: "normal" }
  return (
    <thead>
      <tr style={{ backgroundColor: "#2C4A6E" }}>
        {/* R1 : 8 px à gauche, pour ne pas coller au bord ; largeurs inchangées. */}
        <th colSpan={3} style={{ ...th, paddingLeft: "8px", color: "#FFFFFF", backgroundColor: "#2C4A6E", textAlign: "left", border: "none" }}>
          Élève
        </th>
        {groupe.rubriques.map(({ rubrique, nombre }) => (
          <th key={rubrique} colSpan={nombre} style={{ ...th, color: "#FFFFFF", backgroundColor: FOND_RUBRIQUE[rubrique], border: "none" }}>
            {/* Une seule colonne réduite : « matière » n'y tient pas (C1). */}
            {rubrique} · {nombre} {reduit && nombre === 1 ? "mat." : `matière${nombre > 1 ? "s" : ""}`}
          </th>
        ))}
        <th colSpan={3} style={{ ...th, color: "#FFFFFF", backgroundColor: "#1E3A50", border: "none" }}>
          Résultat
        </th>
      </tr>
      <tr style={{ backgroundColor: "#F1F5F9" }}>
        <th style={uneLigne}>Rg</th>
        <th style={{ ...th, textAlign: "left" }}>Nom</th>
        <th style={{ ...th, textAlign: "left" }}>Prénom</th>
        {groupe.colonnes.map((c) => (
          <th key={c.classSubjectId} style={titreMatiere} title={c.nom}>
            {c.libelle}
            <br />
            <span style={{ fontSize: "var(--text-3xs)", fontWeight: 400, color: "#78756F" }}>{c.bareme}</span>
          </th>
        ))}
        <th style={uneLigne}>Moy./10</th>
        <th style={uneLigne}>{reduit ? "Let." : "Lettre"}</th>
        <th style={uneLigne}>Mention</th>
      </tr>
    </thead>
  )
}

/**
 * Pastille de mention : un seul bloc (C4). Normal : une ligne. Réduit : deux
 * lignes au plus, centrées, dans la même pastille.
 */
function pastille(reduit: boolean): CSSProperties {
  return {
    display: "inline-block",
    borderRadius: "4px",
    fontSize: "var(--text-3xs)",
    fontWeight: 600,
    lineHeight: 1.25,
    textAlign: "center",
    ...(reduit ? { padding: "2px 4px", whiteSpace: "normal", maxWidth: "100%" } : { padding: "2px 6px", whiteSpace: "nowrap" }),
  }
}

function Lignes({ groupe, largeurs, debut, fin }: { groupe: GroupeVue; largeurs: LargeursOk; debut: number; fin: number }) {
  const { td, note, reduit } = espaces(largeurs)
  return (
    <>
      {groupe.lignes.slice(debut, fin).map((l, i) => (
        <tr key={l.enrollmentId} data-mesure-ligne="" style={{ backgroundColor: (debut + i) % 2 === 0 ? "#FFFFFF" : "#F9FAFB" }}>
          <td style={{ ...td, fontWeight: 600, color: "#5A7085" }}>{l.rang}</td>
          <td style={{ ...td, textAlign: "left", fontWeight: 600, overflowWrap: "anywhere" }}>{l.nom}</td>
          <td style={{ ...td, textAlign: "left", overflowWrap: "anywhere" }}>{l.prenom}</td>
          {l.cases.map((c, j) => (
            <td key={groupe.colonnes[j].classSubjectId} style={{ ...note, whiteSpace: reduit ? "normal" : "nowrap" }}>
              <Note texte={c} reduit={reduit} />
            </td>
          ))}
          <td style={{ ...td, fontWeight: 700, color: ENCRE_MOYENNE[l.ton] }}>{l.moyenne}</td>
          <td style={{ ...td, fontWeight: 600 }}>{l.lettre}</td>
          <td style={td}>
            <span style={{ ...PASTILLES[l.ton], ...pastille(reduit) }}>
              {l.mention}
            </span>
          </td>
        </tr>
      ))}
    </>
  )
}

function LigneMoyenne({ groupe, largeurs }: { groupe: GroupeVue; largeurs: LargeursOk }) {
  const { td, note } = espaces(largeurs)
  return (
    <tr data-mesure-moyenne="" style={{ backgroundColor: "#E8EDF2", borderTop: "2px solid #2C4A6E" }}>
      <td colSpan={3} style={{ ...td, textAlign: "left", fontWeight: 700, color: "#2C4A6E" }}>Moy. classe</td>
      {groupe.colonnes.map((c) => (
        <td key={c.classSubjectId} style={{ ...note, fontWeight: 600, color: "#2C4A6E", whiteSpace: "nowrap" }}>{c.moyenne}</td>
      ))}
      <td style={{ ...td, fontWeight: 700, color: "#2C4A6E" }}>{groupe.moyenne}</td>
      <td style={td} />
      <td style={{ ...td, fontSize: "var(--text-3xs)", color: "#5A7085" }}>{groupe.taux}</td>
    </tr>
  )
}

function Tableau({
  groupe, largeurs, debut, fin, moyenne, suite, children,
}: {
  groupe: GroupeVue; largeurs: LargeursOk; debut: number; fin: number; moyenne: boolean; suite: boolean; children?: ReactNode
}) {
  return (
    <div>
      {groupe.titre && <TitreGroupe titre={groupe.titre} suite={suite} />}
      <div style={{ paddingBottom: `${ESPACE_TABLEAU_PX}px` }}>
        <table style={{ tableLayout: "fixed", width: largeurTableau(groupe, largeurs), borderCollapse: "collapse", fontSize: "var(--text-2xs)" }}>
          <Colonnes groupe={groupe} largeurs={largeurs} />
          <EnteteTableau groupe={groupe} largeurs={largeurs} />
          <tbody>
            <Lignes groupe={groupe} largeurs={largeurs} debut={debut} fin={fin} />
            {moyenne && <LigneMoyenne groupe={groupe} largeurs={largeurs} />}
          </tbody>
        </table>
      </div>
      {children}
    </div>
  )
}

function Departs({ vue }: { vue: RapportVue }) {
  return (
    <div style={{ paddingBottom: "12px", fontSize: "var(--text-xs)", color: "#1E1A17" }}>
      <p style={{ fontWeight: 700, color: "#2C4A6E", marginBottom: "4px" }}>Départs à compléter</p>
      <ul style={{ listStyle: "disc", paddingLeft: "18px" }}>
        {vue.departs.map((d) => <li key={d.enrollmentId}>{d.texte}</li>)}
      </ul>
    </div>
  )
}

function Legende({ vue }: { vue: RapportVue }) {
  return (
    <div style={{ fontSize: "var(--text-3xs)", color: "#78756F", borderTop: "1px solid #E8E6E3", paddingTop: "10px", display: "flex", gap: "6px 20px", flexWrap: "wrap" }}>
      {legende(vue.baremeHeterogene).map((t) => <span key={t}>{t}</span>)}
    </div>
  )
}

// ── Pages ───────────────────────────────────────────────────────────────────

function ContenuBloc({ bloc, vue, largeurs }: { bloc: Bloc; vue: RapportVue; largeurs: LargeursOk }) {
  switch (bloc.type) {
    case "salle":
      return <Synthese synthese={vue.salle} />
    case "tableau":
      return (
        <Tableau
          groupe={vue.groupes[bloc.groupe]}
          largeurs={largeurs}
          debut={bloc.debut}
          fin={bloc.fin}
          moyenne={bloc.moyenne}
          suite={bloc.suite}
        />
      )
    case "synthese": {
      const g = vue.groupes[bloc.groupe]
      return g.synthese ? <Synthese synthese={g.synthese} titre={`Synthèse · ${g.titre ?? "Groupe"}`} /> : null
    }
    case "departs":
      return <Departs vue={vue} />
    case "legende":
      return <Legende vue={vue} />
  }
}

const styleDePage: CSSProperties = {
  width: PAGE_PX.width,
  height: PAGE_PX.height,
  padding: MARGE_PX,
  boxSizing: "border-box",
  overflow: "hidden",
  backgroundColor: "#FFFFFF",
}

/** Une page du rapport, à l'échelle 1, marquée `data-rapport-page` pour le PDF. */
export function PageRapport({
  vue, page, largeurs, numero, total,
}: { vue: RapportVue; page: Page; largeurs: LargeursOk; numero: number; total: number }) {
  return (
    <div data-rapport-page="" style={styleDePage}>
      <EntetePage vue={vue} numero={numero} total={total} />
      {page.blocs.map((b, j) => <ContenuBloc key={j} bloc={b} vue={vue} largeurs={largeurs} />)}
    </div>
  )
}

// ── Mesure ──────────────────────────────────────────────────────────────────

function hauteur(el: Element | null | undefined): number {
  return el ? el.getBoundingClientRect().height : 0
}

/**
 * Rend tous les blocs une fois, hors écran, à la largeur utile d'une page,
 * et en mesure les hauteurs (en-tête de page, synthèses, titre, en-tête de
 * tableau, chaque ligne, moyenne, départs, légende). Remesure quand les
 * polices arrivent.
 */
export function MesureRapport({
  vue, largeurs, onMesures,
}: { vue: RapportVue; largeurs: LargeursOk; onMesures: (m: MesuresRapport) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const rappel = useRef(onMesures)
  useLayoutEffect(() => {
    rappel.current = onMesures
  })

  useLayoutEffect(() => {
    const racine = ref.current
    if (!racine) return
    let annule = false
    const mesurer = () => {
      if (annule) return
      const q = (s: string) => racine.querySelector(s)
      const groupes = vue.groupes.map((g, i) => {
        const bloc = q(`[data-mesure-groupe="${i}"]`)
        return {
          titre: hauteur(bloc?.querySelector("p")),
          entete: hauteur(bloc?.querySelector("thead")) + ESPACE_TABLEAU_PX,
          lignes: Array.from(bloc?.querySelectorAll("[data-mesure-ligne]") ?? []).map(hauteur),
          moyenne: hauteur(bloc?.querySelector("[data-mesure-moyenne]")),
          synthese: hauteur(q(`[data-mesure-synthese="${i}"]`)),
        }
      })
      // Titre absent : le premier <p> du bloc n'est pas un titre.
      vue.groupes.forEach((g, i) => {
        if (!g.titre) groupes[i].titre = 0
      })
      rappel.current({
        hauteurUtile: PAGE_PX.height - 2 * MARGE_PX - hauteur(q("[data-mesure-entete]")),
        salle: hauteur(q("[data-mesure-salle]")),
        groupes,
        departs: vue.departs.length > 0 ? hauteur(q("[data-mesure-departs]")) : 0,
        legende: hauteur(q("[data-mesure-legende]")),
      })
    }
    mesurer()
    void document.fonts?.ready.then(mesurer)
    return () => {
      annule = true
    }
  }, [vue, largeurs])

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{ position: "absolute", left: -100000, top: 0, width: LARGEUR_UTILE_PX, visibility: "hidden", pointerEvents: "none" }}
    >
      <div data-mesure-entete=""><EntetePage vue={vue} numero={99} total={99} /></div>
      <div data-mesure-salle=""><Synthese synthese={vue.salle} /></div>
      {vue.groupes.map((g, i) => (
        <div key={g.cle}>
          <div data-mesure-groupe={i}>
            <Tableau groupe={g} largeurs={largeurs} debut={0} fin={g.lignes.length} moyenne suite={false} />
          </div>
          {g.synthese && (
            <div data-mesure-synthese={i}>
              <Synthese synthese={g.synthese} titre={`Synthèse · ${g.titre ?? "Groupe"}`} />
            </div>
          )}
        </div>
      ))}
      {vue.departs.length > 0 && <div data-mesure-departs=""><Departs vue={vue} /></div>}
      <div data-mesure-legende=""><Legende vue={vue} /></div>
    </div>
  )
}
