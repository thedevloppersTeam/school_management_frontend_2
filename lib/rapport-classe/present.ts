/**
 * Rapport statistique de classe — PRÉSENTATION (chantier 4, lot B).
 *
 * Fonctions pures : la réponse du serveur (lib/api/rapports-classe.ts) devient
 * des chaînes à afficher. AUCUN calcul de moyenne, de rang, de mention, de
 * lettre ni de statistique : tous viennent du serveur (D-107). Ce module ne
 * fait qu'arrondir à l'affichage, sur Decimal, comme le bulletin
 * (formatAverage), et choisir des libellés.
 *
 * Aucune dépendance React ni DOM : testé sans navigateur
 * (lib/rapport-classe/__tests__/present.test.ts).
 */
import Decimal from 'decimal.js'
import { formatAverage } from '@/lib/bulletin/compute'
import { ApiError } from '@/lib/client-fetch'
import { toMessage } from '@/lib/errors'
import {
  RapportClasseInvalideError,
  type CaseRapport,
  type DepartACompleter,
  type EleveRapport,
  type GroupeRapport,
  type MatiereRapport,
  type MentionRapport,
  type RapportClasse,
  type RepartitionRapport,
  type StatistiquesRapport,
} from '@/lib/api/rapports-classe'
import { titresDeColonnes } from './nom-court'

/** Valeur absente : jamais 0 (B7). */
export const TIRET = '—'

/** Nom imprimé quand le serveur n'en donne pas (`entete.ecole` null). */
export const ECOLE_PAR_DEFAUT = 'Cours Privé Mixte Saint Léonard'

/** Bandeau d'une étape non clôturée (B8). */
export const MENTION_PROVISOIRE = 'PROVISOIRE, étape non clôturée'

export const LIBELLE_DEPART = 'Départ à compléter, non compté'

export const RUBRIQUES = ['R1', 'R2', 'R3'] as const
export type Rubrique = (typeof RUBRIQUES)[number]

/** Lettres de la répartition, dans l'ordre imprimé. */
export const LETTRES = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E'] as const satisfies ReadonlyArray<keyof RepartitionRapport>

// ── Nombres ─────────────────────────────────────────────────────────────────

/**
 * Note ou barème : valeur exacte, 2 décimales AU PLUS, zéros de fin retirés.
 * 15.75 reste 15.75 (jamais 15.8), 16 reste 16, 7.5 reste 7.5.
 */
export function formatNote(valeur: string): string {
  return new Decimal(valeur).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed()
}

/** Moyenne : 2 décimales par formatAverage (Decimal), « — » si null. */
export function formatMoyenne(valeur: string | null): string {
  return formatAverage(valeur === null ? null : new Decimal(valeur))
}

/** Taux entre 0 et 1 → pourcentage entier (1/3 → « 33 % »), « — » si null. */
export function formatTaux(valeur: string | null): string {
  if (valeur === null) return TIRET
  const pourcentage = new Decimal(valeur).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
  return `${pourcentage.toFixed()} %`
}

/** Jour AAAA-MM-JJ du serveur → JJ/MM/AAAA, sans passer par un fuseau horaire. */
export function formatJour(jour: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : jour
}

// ── Cases ───────────────────────────────────────────────────────────────────

/**
 * Case d'une note (B4) :
 *  - NOTEE         → la note exacte ;
 *  - MANQUANTE     → « — », ou la note partielle suivie de « * » ;
 *  - DISPENSEE     → « Disp. » ;
 *  - NON_CONCERNEE → case vide.
 *
 * Quand le barème de la case n'est pas celui affiché en tête de colonne
 * (colonne hétérogène, en-tête « /10 »), la note est suivie de SON barème :
 * « 16/20 ». La note n'est jamais ramenée sur 10 dans le navigateur
 * (avis spec-guardian, lot B).
 */
export function formatCase(c: CaseRapport | undefined, colonne?: Pick<MatiereRapport, 'bareme' | 'baremeHeterogene'>): string {
  if (!c) return ''
  const avecBareme = (note: string) => {
    const autre =
      c.bareme !== null &&
      colonne !== undefined &&
      (colonne.baremeHeterogene || colonne.bareme === null || !new Decimal(c.bareme).eq(colonne.bareme))
    return autre ? `${formatNote(note)}/${formatNote(c.bareme as string)}` : formatNote(note)
  }
  switch (c.etat) {
    case 'NOTEE':
      return c.note === null ? TIRET : avecBareme(c.note)
    case 'MANQUANTE':
      return c.note === null ? TIRET : `${avecBareme(c.note)}*`
    case 'DISPENSEE':
      return 'Disp.'
    case 'NON_CONCERNEE':
      return ''
  }
}

// ── Mentions ────────────────────────────────────────────────────────────────

export const LIBELLES_MENTION: Record<MentionRapport, string> = {
  REUSSI: 'Réussi',
  ECHEC: 'Échec',
  INCOMPLET: 'Incomplet',
  NON_EVALUE: 'Non évalué',
  DISPENSE_ETAPE: 'Dispensé de l’étape',
}

/** Ton d'une mention : pilote la pastille ET la couleur de la moyenne (B5). */
export type TonMention = 'succes' | 'erreur' | 'avertissement' | 'neutre'

export const TONS_MENTION: Record<MentionRapport, TonMention> = {
  REUSSI: 'succes',
  ECHEC: 'erreur',
  INCOMPLET: 'avertissement',
  NON_EVALUE: 'neutre',
  DISPENSE_ETAPE: 'neutre',
}

// ── Légende ─────────────────────────────────────────────────────────────────

/**
 * Légende imprimée (B4). Texte seul, aucun calcul : les trois premières
 * lignes sont celles de l'écran d'avant, la première reformulée selon
 * spec-guardian (mention sur la moyenne d'étape, D6 et D7 de D-107).
 */
export function legende(baremeHeterogene: boolean): string[] {
  return [
    'Réussi : moyenne de l’étape ≥ 7,00/10',
    'Formule BR-001 : 70% R1 + 25% R2 + 5% R3',
    'Score par matière = somme des sous-matières',
    '15.75 : note saisie',
    '4* : note partielle, une sous-matière manque (comptée 0)',
    '— : note manquante',
    'Disp. : matière dispensée',
    'case vide : matière qui ne concerne pas l’élève',
    'Incomplet : note manquante ; moyenne affichée, sans rang, ni réussi ni échec',
    ...(baremeHeterogene ? ['/10 : barèmes différents dans la colonne ; moyenne sur 10, note suivie de son barème'] : []),
  ]
}

// ── Groupes et colonnes ─────────────────────────────────────────────────────

/**
 * Titre de chaque groupe, dans l'ordre du serveur (B2) :
 *  - filière : « Filière CODE » ;
 *  - sans filière : « Sans filière » s'il existe d'autres groupes ;
 *  - un seul groupe sans filière : aucun titre (null).
 */
export function titresDesGroupes(groupes: ReadonlyArray<GroupeRapport>): Array<string | null> {
  return groupes.map((g) => {
    if (g.filiere) return `Filière ${g.filiere.code ?? 'sans code'}`
    return groupes.length > 1 ? 'Sans filière' : null
  })
}

export interface ColonneVue {
  classSubjectId: string
  /** Barème de la colonne tel que reçu, pour situer chaque case. */
  baremeServeur: string | null
  baremeHeterogene: boolean
  rubrique: Rubrique
  /** Titre de la colonne : nom court de la matière (T1, nom-court.ts), « — » si le nom est vide. */
  libelle: string
  /** Nom complet de la matière (info-bulle à l'écran). */
  nom: string
  /** « /20 », « /10 » si barème hétérogène, « » si aucun barème. */
  bareme: string
  /** Moyenne de la colonne au barème retenu (sur 10 si hétérogène), 2 décimales. */
  moyenne: string
}

/**
 * Colonnes d'un groupe, regroupées R1, R2, R3, dans l'ordre du serveur à
 * l'intérieur de chaque rubrique (tri stable). Titre : nom court tiré de
 * `nom` ; deux noms courts identiques dans un même tableau donnent le nom
 * complet pour les deux (T1, T5).
 */
export function colonnesDuGroupe(matieres: ReadonlyArray<MatiereRapport>): ColonneVue[] {
  const ordre = RUBRIQUES.flatMap((r) => matieres.filter((m) => m.rubrique === r))
  const titres = titresDeColonnes(ordre.map((m) => m.nom))
  return ordre.map((m, i) => ({
    classSubjectId: m.classSubjectId,
    baremeServeur: m.bareme,
    baremeHeterogene: m.baremeHeterogene,
    rubrique: m.rubrique,
    libelle: titres[i] || TIRET,
    nom: m.nom,
    bareme: m.baremeHeterogene ? '/10' : m.bareme === null ? '' : `/${formatNote(m.bareme)}`,
    moyenne: m.baremeHeterogene ? formatMoyenne(m.moyenneClasse) : formatMoyenne(m.moyenneAuBareme),
  }))
}

/** Nombre de colonnes par rubrique, rubriques vides omises (ligne de titres du tableau). */
export function rubriquesDesColonnes(colonnes: ReadonlyArray<ColonneVue>): Array<{ rubrique: Rubrique; nombre: number }> {
  return RUBRIQUES.map((r) => ({ rubrique: r, nombre: colonnes.filter((c) => c.rubrique === r).length })).filter(
    (x) => x.nombre > 0,
  )
}

// ── Lignes ──────────────────────────────────────────────────────────────────

export interface LigneVue {
  enrollmentId: string
  rang: string
  nom: string
  prenom: string
  /** Une chaîne par colonne, dans l'ordre de `colonnes`. */
  cases: string[]
  moyenne: string
  lettre: string
  mention: string
  ton: TonMention
}

export function ligneDeleve(eleve: EleveRapport, colonnes: ReadonlyArray<ColonneVue>): LigneVue {
  const parMatiere = new Map(eleve.cases.map((c) => [c.classSubjectId, c]))
  return {
    enrollmentId: eleve.enrollmentId,
    rang: eleve.rang === null ? TIRET : String(eleve.rang),
    nom: eleve.nom,
    prenom: eleve.prenom,
    cases: colonnes.map((col) =>
      formatCase(parMatiere.get(col.classSubjectId), { bareme: col.baremeServeur, baremeHeterogene: col.baremeHeterogene }),
    ),
    moyenne: formatMoyenne(eleve.moyenneArrondie),
    lettre: eleve.lettre ?? TIRET,
    mention: LIBELLES_MENTION[eleve.mention],
    ton: TONS_MENTION[eleve.mention],
  }
}

// ── Synthèses ───────────────────────────────────────────────────────────────

export interface ChiffreVue {
  libelle: string
  valeur: string
}

export interface SyntheseVue {
  chiffres: ChiffreVue[]
  repartition: ChiffreVue[]
  /** « 1/2 réussis (50 %) » : en-tête de page. */
  resume: string
}

export function syntheseDe(stats: StatistiquesRapport, repartition: RepartitionRapport): SyntheseVue {
  const sur10 = (v: string | null) => (v === null ? TIRET : `${formatMoyenne(v)}/10`)
  return {
    chiffres: [
      { libelle: 'Inscrits', valeur: String(stats.inscrits) },
      { libelle: 'Évalués', valeur: String(stats.evalues) },
      { libelle: 'Réussis', valeur: String(stats.reussis) },
      { libelle: 'Échecs', valeur: String(stats.echecs) },
      { libelle: 'Incomplets', valeur: String(stats.incomplets) },
      { libelle: 'Non évalués', valeur: String(stats.nonEvalues) },
      { libelle: 'Dispensés de l’étape', valeur: String(stats.dispensesEtape) },
      { libelle: 'Taux de réussite', valeur: formatTaux(stats.tauxReussite) },
      { libelle: 'Moyenne', valeur: sur10(stats.moyenne) },
      { libelle: 'Médiane', valeur: sur10(stats.mediane) },
      { libelle: 'Minimum', valeur: sur10(stats.minimum) },
      { libelle: 'Maximum', valeur: sur10(stats.maximum) },
    ],
    repartition: LETTRES.map((l) => ({ libelle: l, valeur: String(repartition[l]) })),
    resume: `${stats.reussis}/${stats.evalues} réussis (${formatTaux(stats.tauxReussite)})`,
  }
}

// ── Vue complète ────────────────────────────────────────────────────────────

export interface GroupeVue {
  cle: string
  titre: string | null
  colonnes: ColonneVue[]
  rubriques: Array<{ rubrique: Rubrique; nombre: number }>
  lignes: LigneVue[]
  /** Ligne « Moy. classe » : moyenne du groupe et taux. */
  moyenne: string
  taux: string
  /** Synthèse propre au groupe, seulement s'il y a plusieurs groupes (B6). */
  synthese: SyntheseVue | null
}

export interface DepartVue {
  enrollmentId: string
  texte: string
}

export interface RapportVue {
  ecole: string
  classe: string
  etape: string
  date: string
  provisoire: boolean
  salle: SyntheseVue
  groupes: GroupeVue[]
  departs: DepartVue[]
  /** Au moins une colonne à barème hétérogène : la légende l'explique. */
  baremeHeterogene: boolean
  /** Nombre total d'élèves dans les tableaux. 0 : message « classe sans élève ». */
  eleves: number
  nomFichier: string
}

function texteDepart(d: DepartACompleter): string {
  const details = [
    d.codeFiliere ? `filière ${d.codeFiliere}` : null,
    d.dateDepart ? `parti le ${formatJour(d.dateDepart)}` : null,
  ].filter((x): x is string => x !== null)
  const suffixe = details.length > 0 ? ` (${details.join(', ')})` : ''
  return `${d.nom} ${d.prenom}${suffixe} : ${LIBELLE_DEPART}`
}

/** « 1re AF » + « A » → « 1re AF A ». Fusion admise pour une phrase et un nom de fichier (DESIGN.md). */
export function libelleClasse(rapport: RapportClasse): string {
  return `${rapport.entete.classe.niveau} ${rapport.entete.salle.lettre}`.trim()
}

/**
 * Nom du fichier PDF : rapport_<classe>_<etape>_<date>.pdf (C5). Les
 * caractères interdits sous Windows (< > : " / \ | ? * et contrôles) et les
 * espaces deviennent « _ » ; points et espaces de fin retirés.
 */
export function nomDeFichierRapport(classe: string, etape: string, date: string): string {
  const propre = (s: string) =>
    s
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[_.]+|[_.]+$/g, '')
  return `rapport_${propre(classe) || 'classe'}_${propre(etape) || 'etape'}_${propre(date) || 'date'}.pdf`
}

export function construireVue(rapport: RapportClasse): RapportVue {
  const titres = titresDesGroupes(rapport.groupes)
  const plusieurs = rapport.groupes.length > 1
  const groupes = rapport.groupes.map((g, i): GroupeVue => {
    const colonnes = colonnesDuGroupe(g.matieres)
    return {
      cle: g.cle,
      titre: titres[i],
      colonnes,
      rubriques: rubriquesDesColonnes(colonnes),
      lignes: g.eleves.map((e) => ligneDeleve(e, colonnes)),
      moyenne: formatMoyenne(g.statistiques.moyenne),
      taux: formatTaux(g.statistiques.tauxReussite),
      synthese: plusieurs ? syntheseDe(g.statistiques, g.repartition) : null,
    }
  })
  const classe = libelleClasse(rapport)
  return {
    ecole: rapport.entete.ecole?.trim() || ECOLE_PAR_DEFAUT,
    classe,
    etape: rapport.entete.etape.nom,
    date: formatJour(rapport.entete.dateDuJour),
    provisoire: rapport.entete.statut === 'PROVISOIRE',
    salle: syntheseDe(rapport.salle.statistiques, rapport.salle.repartition),
    groupes,
    departs: rapport.departsACompleter.map((d) => ({ enrollmentId: d.enrollmentId, texte: texteDepart(d) })),
    baremeHeterogene: rapport.groupes.some((g) => g.matieres.some((m) => m.baremeHeterogene)),
    eleves: rapport.groupes.reduce((n, g) => n + g.eleves.length, 0),
    nomFichier: nomDeFichierRapport(classe, rapport.entete.etape.nom, rapport.entete.dateDuJour),
  }
}

// ── Erreurs ─────────────────────────────────────────────────────────────────

/**
 * Message d'un échec de chargement (B10). Le refus « contrat » et un 404 sont
 * rendus tels quels. Sinon : `echec`, phrase complète qui dit ce qui n'a pas
 * pu être chargé, puis le message de toMessage SANS contexte. Le contexte de
 * toMessage s'ajoute à la fin de sa dernière phrase et donnait « … Réessayez
 * dans un instant lors du chargement du rapport. » (C5) ; lib/errors.ts n'est
 * pas modifié.
 */
export function messageDErreur(err: unknown, echec: string): string {
  if (err instanceof RapportClasseInvalideError) return err.message
  if (err instanceof ApiError && err.status === 404) return toMessage(err)
  return `${echec.trim()} ${toMessage(err)}`
}

/** Phrases d'échec de l'écran du rapport (C5). */
export const ECHEC_CHARGEMENT = {
  selection: 'Les classes et les étapes n’ont pas pu être chargées.',
  rapport: 'Le rapport n’a pas pu être chargé.',
} as const
