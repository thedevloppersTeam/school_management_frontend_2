"use client"

import { useState, useEffect, useCallback, useMemo, useRef, useId } from "react"
import { useParams } from "next/navigation"
import { useToast } from "@/components/ui/use-toast"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { StatCard } from "@/components/school/stat-card"
import {
  LockIcon,
  UsersIcon,
  CheckCircle2Icon,
  AlertCircleIcon,
  TrendingUpIcon,
  InboxIcon,
} from "lucide-react"
import { gradeBand, gradeBandToneClass, gradeMention } from "@/lib/bulletin/grade-color"
import { fetchClassSessions, fetchSteps, type AcademicYearStep, type ClassSession } from "@/lib/api/dashboard"
import { SELECTION_VIDE, type SelectionClasseSalle } from "@/lib/classes/selection"
import { ClasseSalleSelect } from "@/components/school/classe-salle-select"
import { ClasseSalleInfo } from "@/components/school/classe-salle-info"
import { fetchClassSubjects, fetchEnrollments, type ApiClassSubject } from "@/lib/api/grades"
import { fetchRoomResults, invalidateRoomResults } from "@/lib/api/results"
import type Decimal from "decimal.js"
import { afficherMoyenne, bandePourcent } from "@/lib/bulletin/grades-view"
import {
  construireGrille,
  LIBELLE_STATUT,
  type GrilleConsultation,
  type StatutLigne,
} from "@/lib/grades/consultation"
import { toMessage } from "@/lib/errors"
import { cn } from "@/lib/utils"

// ── Types ─────────────────────────────────────────────────────────────────────

interface Rubric { id: string; code: string; name: string }

/**
 * Mention MENFP. Était une copie locale du barème, la cinquième du dépôt ;
 * délègue maintenant à `lib/bulletin/grade-color.ts`, qui porte la table unique
 * alignée sur la légende imprimée du bulletin. `m` est la moyenne EXACTE sur
 * /10 : la bande se lit sur elle, comme `isPassing` côté bulletin.
 */
function getAppreciation(m: Decimal | null): string {
  return gradeMention(bandePourcent(m))
}

// Classe et salle : sélection en deux listes (ClasseSalleSelect) et en-tête en
// deux badges (ClasseSalleInfo). Sur les pages de notes, aucune fusion
// « 1e AF A », même en option de liste (DESIGN.md, « Pages de notes » ;
// chantier W2, T6 et T9).

/**
 * Document consulté : 'common' = bulletin normal, 'exam' = bulletin d'examen
 * (matières de la filière de l'élève). La portée demandée au serveur est celle
 * de chaque bulletin (lib/api/bulletin.ts) : aucune pour le bulletin normal,
 * car c'est le serveur qui retient les matières de l'étape (classes d'examen).
 */
type PorteeBulletin = 'common' | 'exam'

/** Étiquette du statut : le libellé est toujours écrit, la couleur ne porte rien seule. */
const TON_STATUT: Record<StatutLigne, string> = {
  COMPLET: "border-success-border bg-success-soft text-success-ink hover:bg-success-soft",
  INCOMPLET: "border-warning-border bg-warning-soft text-warning-ink hover:bg-warning-soft",
  NON_EVALUE: "border-border bg-muted text-muted-foreground hover:bg-muted",
  DISPENSE_ETAPE: "border-border bg-muted text-muted-foreground hover:bg-muted",
}

// ── Page ──────────────────────────────────────────────────────────────────────

/**
 * Deux modes, exclusifs (union discriminée sur `selection`) :
 * - CONTRÔLÉ, dans la page Notes : la page fournit ensemble la sélection
 *   partagée entre les onglets (T10), son rappel et ses sessions. Fournir
 *   l'une sans les autres ne compile pas.
 * - AUTONOME, sur la page /grades/view : aucune des trois ; le composant tient
 *   sa propre sélection et charge ses sessions.
 */
type ModeSelection =
  | {
      selection:         SelectionClasseSalle
      onSelectionChange: (next: SelectionClasseSalle) => void
      sessions:          ClassSession[]
    }
  | {
      selection?:         never
      onSelectionChange?: never
      sessions?:          never
    }

export type GradesViewContentProps = ModeSelection & {
  /** Étape reprise au montage (celle de Saisie) ; propre à l'onglet ensuite. */
  initialStepId?: string
}

export function GradesViewContent(props: GradesViewContentProps) {
  const { initialStepId = "" } = props
  const controle = props.selection !== undefined
  const params  = useParams()
  const yearId  = params.yearId as string
  const { toast } = useToast()

  const [sessionsLocales,  setSessions]         = useState<ClassSession[]>([])
  const [selectionLocale,  setSelectionLocale]  = useState<SelectionClasseSalle>(SELECTION_VIDE)
  const sessions  = props.sessions ?? sessionsLocales
  const selection = props.selection ?? selectionLocale
  function changerSelection(next: SelectionClasseSalle) {
    if (props.onSelectionChange) props.onSelectionChange(next)
    else setSelectionLocale(next)
  }
  const [steps,      setSteps]      = useState<AcademicYearStep[]>([])
  const [rubrics,    setRubrics]    = useState<Rubric[]>([])
  const [loadingCtx, setLoadingCtx] = useState(true)

  // Identifiant de la salle choisie ("" si aucune) : nom conservé pour les
  // usages existants. Aucune requête ne part sans salle (loadGrid, effet).
  const selectedSession = selection.sessionId ?? ""
  const [selectedStep,    setSelectedStep]    = useState(initialStepId)
  const idEtape  = useId()
  const idPortee = useId()
  const [scope,           setScope]           = useState<PorteeBulletin>('common')

  const [classSubjects, setClassSubjects] = useState<ApiClassSubject[]>([])
  const isLocked = useMemo(() => {
    const step = steps.find(s => s.id === selectedStep)
    return step ? !step.isCurrent : false
  }, [steps, selectedStep])
  const [grille,      setGrille]      = useState<GrilleConsultation | null>(null)
  const [loadingGrid, setLoadingGrid] = useState(false)
  // Échec de lecture : message à la place de la grille, jamais un chiffre partiel.
  const [erreurGrille, setErreurGrille] = useState<string | null>(null)

  // ── Chargement contexte ───────────────────────────────────────────────────
  useEffect(() => {
    async function init() {
      try {
        const [sessionsData, stepsData, rubricsRes, yearRes] = await Promise.all([
          // En mode contrôlé, la page fournit déjà les sessions.
          controle ? Promise.resolve(null) : fetchClassSessions(yearId),
          fetchSteps(yearId),
          fetch('/api/subject-rubrics', { credentials: 'include' }),
          fetch(`/api/academic-years/${yearId}`, { credentials: 'include' }),
        ])
        if (sessionsData) setSessions(sessionsData)
        setSteps([...stepsData].sort((a, b) => a.stepNumber - b.stepNumber))
        // Sans les rubriques, la grille n'aurait aucune colonne : la panne se dit.
        if (!rubricsRes.ok) throw new Error(`subject-rubrics ${rubricsRes.status}`)
        setRubrics(await rubricsRes.json())
      } catch {
        toast({ title: "Erreur", description: "Impossible de charger le contexte", variant: "destructive" })
      } finally {
        setLoadingCtx(false)
      }
    }
    init()
  }, [yearId, toast, controle])

  // ── Chargement grille ─────────────────────────────────────────────────────
  // Jeton : seule la réponse de la DERNIÈRE demande est appliquée. Sans lui,
  // deux salles enchaînées vite pouvaient afficher les notes de la première
  // sous l'en-tête de la seconde (chantier W2, PR 3).
  const dernierChargement = useRef(0)

  const loadGrid = useCallback(async (sessionId: string, stepId: string) => {
    if (!sessionId || !stepId) return
    dernierChargement.current += 1
    const jeton = dernierChargement.current
    const perime = () => jeton !== dernierChargement.current
    // Vider AVANT de charger : rien de la salle précédente ne reste affiché.
    setLoadingGrid(true)
    setGrille(null)
    setClassSubjects([])
    setErreurGrille(null)
    try {
      const [cs, eleves] = await Promise.all([fetchClassSubjects(sessionId), fetchEnrollments(sessionId)])
      // Une salle sans matière de filière n'a qu'un bulletin possible.
      const examen = scope === 'exam' && cs.some(c => c.trackId != null)
      // Une note saisie juste avant doit se voir : pas de résultat gardé en cache.
      invalidateRoomResults(sessionId)
      const resultats = await fetchRoomResults(sessionId, stepId, examen ? 'exam' : undefined)
      if (perime()) return
      setClassSubjects(cs)
      setGrille(construireGrille(resultats, eleves))
    } catch (err) {
      if (perime()) return
      setErreurGrille(`Les notes n’ont pas pu être chargées. ${toMessage(err)}`)
    } finally {
      if (!perime()) setLoadingGrid(false)
    }
  }, [scope])

  useEffect(() => {
    if (selectedSession && selectedStep) loadGrid(selectedSession, selectedStep)
    else {
      // Plus de salle ou d'étape : un chargement encore en vol est périmé.
      dernierChargement.current += 1
      setLoadingGrid(false)
      setGrille(null); setClassSubjects([]); setErreurGrille(null)
    }
  }, [selectedSession, selectedStep, loadGrid])

  // ── Matières affichées ────────────────────────────────────────────────────
  // Celles que le serveur a retenues à cette étape, dans l'ordre des affectations.
  const hasTrackSubjects = useMemo(() => classSubjects.some(cs => cs.trackId != null), [classSubjects])
  const visibleSubjects  = useMemo(
    () => classSubjects.filter(cs => grille?.matieres.has(cs.id)),
    [classSubjects, grille],
  )
  const gradeRows = grille?.lignes ?? []

  // DR-003 — matières dont la rubrique n'est ni R1, ni R2, ni R3 : hors calcul
  // côté serveur. Signalées, jamais ignorées.
  const unmappedSubjects = useMemo(() => {
    const reconnues = new Set(rubrics.filter(r => ['R1', 'R2', 'R3'].includes(r.code)).map(r => r.id))
    return rubrics.length === 0 ? [] : classSubjects.filter(cs => !reconnues.has(cs.subject.rubric?.id ?? ''))
  }, [classSubjects, rubrics])

  // ── Groupes rubriques ─────────────────────────────────────────────────────
  const rubricGroups = useMemo(() => {
    const rubricMap: Record<string, string> = {}
    rubrics.forEach(r => { rubricMap[r.id] = r.code })
    const groups: Array<{ rubric: Rubric; subjects: ApiClassSubject[] }> = []
    ;['R1', 'R2', 'R3'].forEach(code => {
      const rubric   = rubrics.find(r => r.code === code)
      if (!rubric) return
      const subjects = visibleSubjects.filter(cs => cs.subject.rubric?.id && rubricMap[cs.subject.rubric.id] === code)
      if (subjects.length > 0) groups.push({ rubric, subjects })
    })
    return groups
  }, [visibleSubjects, rubrics])

  // ── KPIs ──────────────────────────────────────────────────────────────────
  const classAverage    = grille?.moyenneClasse ?? null
  const completeCount   = gradeRows.filter(r => r.statut === 'COMPLET').length
  const incompleteCount = gradeRows.filter(r => r.statut === 'INCOMPLET' || r.statut === 'NON_EVALUE').length

  // ── Helpers UI ────────────────────────────────────────────────────────────
  const rubricClasses = (code: string) => {
    switch (code) {
      case 'R1':
        return {
          header: 'bg-info-soft text-info-ink',
          col:    'text-info-ink',
          border: 'border-l-info-border',
        }
      case 'R2':
        return {
          header: 'bg-success-soft text-success-ink',
          col:    'text-success-ink',
          border: 'border-l-success-border',
        }
      case 'R3':
        return {
          header: 'bg-warning-soft text-warning-ink',
          col:    'text-warning-ink',
          border: 'border-l-warning-border',
        }
      default:
        return {
          header: 'bg-muted text-muted-foreground',
          col:    'text-muted-foreground',
          border: 'border-l-border',
        }
    }
  }

  const poids = (code: string) => {
    if (code === 'R1') return '70%'
    if (code === 'R2') return '25%'
    if (code === 'R3') return '5%'
    return ''
  }
  // Moyennes : formatées depuis le Decimal, comme le bulletin (formatAverage).
  const fmt = (v: Decimal | null) => afficherMoyenne(v)

  // Seuils 70/50 remplacés par les bandes du bulletin imprimé (E ≤ 50,
  // D 51-59, C 60-68, puis aucune couleur). C'était la divergence d'origine :
  // entre 60 et 69, cet écran peignait en orange ce que la feuille remise à la
  // famille peignait en vert. Une seule table, dans `lib/bulletin/grade-color.ts`.
  const noteColorClass = (note: number | null, max: number) => {
    if (note === null) return 'text-muted-foreground'
    return gradeBandToneClass(gradeBand((note / max) * 100))
  }

  // `avg` est la moyenne EXACTE sur /10 ; les bandes raisonnent en pourcentage.
  const averageColorClass = (avg: Decimal | null) => {
    if (avg === null) return 'text-muted-foreground'
    return gradeBandToneClass(gradeBand(bandePourcent(avg)))
  }

  if (loadingCtx) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-[104px] rounded-xl" />)}
        </div>
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ── Titre de page ── */}
      <div>
        <h1 className="heading-1 text-foreground">Consultation des notes</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Grille en lecture seule des notes saisies, par classe et par étape
        </p>
      </div>

      {/* ── Sélecteurs ── */}
      <Card className="border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Sélection</CardTitle>
          <CardDescription>Choisissez une classe, une salle et une étape pour afficher la grille</CardDescription>
        </CardHeader>
        <Separator />
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* Classe puis Salle (T6). Pas de garde : l'écran est en lecture seule. */}
            <ClasseSalleSelect
              sessions={sessions}
              value={selection}
              onChange={changerSelection}
            />

            <div className="space-y-1.5">
              <label htmlFor={idEtape} className="text-xs font-medium text-muted-foreground">Étape</label>
              <Select value={selectedStep} onValueChange={setSelectedStep}>
                <SelectTrigger id={idEtape}>
                  <SelectValue placeholder="Sélectionner une étape" />
                </SelectTrigger>
                <SelectContent>
                  {steps.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Uniquement si la salle a des matières de filière : ailleurs, les
                deux bulletins portent sur le même tronc commun. */}
            {hasTrackSubjects && (
              <div className="space-y-1.5">
                <label htmlFor={idPortee} className="text-xs font-medium text-muted-foreground">Portée</label>
                <Select value={scope} onValueChange={(v) => setScope(v as PorteeBulletin)}>
                  <SelectTrigger id={idPortee} aria-label="Portée du calcul">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="common">Bulletin normal</SelectItem>
                    <SelectItem value="exam">Bulletin d&apos;examen (matières de la filière)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Bannière étape clôturée ── */}
      {selectedStep && isLocked && (
        <Alert className="border-warning-border bg-warning-soft text-warning-ink">
          <LockIcon className="h-4 w-4 !text-warning-ink" />
          <AlertTitle>Étape clôturée</AlertTitle>
          <AlertDescription>Consultation en lecture seule</AlertDescription>
        </Alert>
      )}

      {/* ── DR-003 : matières non rattachées à une rubrique ── */}
      {unmappedSubjects.length > 0 && (
        <Alert className="border-destructive/30 bg-destructive/5">
          <AlertCircleIcon className="h-4 w-4 !text-destructive" />
          <AlertTitle>Matières non rattachées à une rubrique</AlertTitle>
          <AlertDescription>
            {unmappedSubjects.length === 1 ? 'Cette matière est exclue' : 'Ces matières sont exclues'}
            {' '}du calcul de la moyenne : {unmappedSubjects.map(u => u.subject.name).join(', ')}.
            Rattachez-{unmappedSubjects.length === 1 ? 'la' : 'les'} à R1, R2 ou R3 pour
            {unmappedSubjects.length === 1 ? " qu'elle soit prise" : " qu'elles soient prises"} en compte.
          </AlertDescription>
        </Alert>
      )}

      {/* ── État vide ── */}
      {(!selectedSession || !selectedStep) && (
        <Card className="border bg-card shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
              <InboxIcon className="h-7 w-7 text-muted-foreground" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-foreground">
              Aucune sélection
            </h2>
            <p className="mt-1 max-w-[320px] text-center text-sm text-muted-foreground">
              Sélectionnez une classe, une salle et une étape pour voir les notes des élèves.
            </p>
          </CardContent>
        </Card>
      )}

      {/* ── Contenu ── */}
      {selectedSession && selectedStep && (
        loadingGrid ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-[104px] rounded-xl" />)}
            </div>
            <Skeleton className="h-96 w-full rounded-xl" />
          </div>
        ) : erreurGrille ? (
          <Card className="border bg-card shadow-sm">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-10">
              <p role="alert" className="max-w-prose text-center text-sm text-warning-ink">
                {erreurGrille}
              </p>
              <Button variant="outline" onClick={() => loadGrid(selectedSession, selectedStep)}>Réessayer</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Classe et salle consultées : deux badges étiquetés (D8) */}
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <ClasseSalleInfo source={sessions.find(s => s.id === selectedSession)} />
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Élèves inscrits"
                value={gradeRows.length}
                icon={UsersIcon}
                iconClassName="text-primary"
                iconBgClassName="bg-primary/10"
              />
              <StatCard
                label="Notes complètes"
                value={completeCount}
                icon={CheckCircle2Icon}
                iconClassName="text-success"
                iconBgClassName="bg-success-soft"
              />
              <StatCard
                label="Notes manquantes"
                value={incompleteCount}
                icon={AlertCircleIcon}
                iconClassName="text-warning-ink"
                iconBgClassName="bg-warning-soft"
              />
              <StatCard
                label="Moyenne classe"
                value={afficherMoyenne(classAverage)}
                icon={TrendingUpIcon}
                iconClassName="text-primary"
                iconBgClassName="bg-primary/10"
              />
            </div>

            {/* Grille des notes */}
            {gradeRows.length === 0 ? (
              <Card className="border bg-card shadow-sm">
                <CardContent className="flex flex-col items-center justify-center py-16">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                    <UsersIcon className="h-7 w-7 text-muted-foreground" />
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-foreground">
                    Aucun élève inscrit
                  </h2>
                  <p className="mt-1 max-w-prose text-sm text-muted-foreground">
                    Aucun élève n&apos;est inscrit dans cette classe.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <Card className="border bg-card shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base font-semibold">Grille des notes</CardTitle>
                      <CardDescription>
                        {gradeRows.length} élève{gradeRows.length > 1 ? 's' : ''} · {visibleSubjects.length} matière{visibleSubjects.length > 1 ? 's' : ''}
                      </CardDescription>
                    </div>
                    {isLocked && (
                      <Badge variant="outline" className="border-warning-border bg-warning-soft text-warning-ink">
                        <LockIcon className="mr-1 h-3 w-3" /> Clôturée
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <Separator />
                <CardContent className="p-0">
                  <div className="max-h-[68vh] overflow-auto">
                    <Table className="min-w-full" style={{ minWidth: `${520 + visibleSubjects.length * 108}px` }}>
                      <TableHeader>
                        {/* Ligne 1 — Rubriques */}
                        <TableRow className="bg-muted/60 hover:bg-muted/60">
                          <TableHead
                            rowSpan={2}
                            className="sticky left-0 z-30 min-w-[220px] border-r-2 border-border bg-muted/80 pl-6 align-middle text-xs font-semibold uppercase tracking-wider text-foreground shadow-[1px_0_0_hsl(var(--border))]"
                          >
                            Élève
                          </TableHead>
                          {rubricGroups.map(group => {
                            const rc = rubricClasses(group.rubric.code)
                            return (
                              <TableHead
                                key={group.rubric.id}
                                colSpan={group.subjects.length}
                                className={cn(
                                  "border-l-2 text-center align-middle text-xs font-semibold uppercase tracking-wide",
                                  rc.header,
                                  rc.border
                                )}
                              >
                                {group.rubric.code} {poids(group.rubric.code)}
                              </TableHead>
                            )
                          })}
                          <TableHead
                            rowSpan={2}
                            className="min-w-[80px] border-l-2 border-border bg-primary/5 text-center align-middle text-xs font-semibold uppercase tracking-wider text-foreground"
                          >
                            Moy.
                          </TableHead>
                          <TableHead
                            rowSpan={2}
                            className="min-w-[90px] border-l border-border text-center align-middle text-xs font-semibold uppercase tracking-wider text-foreground"
                          >
                            Statut
                          </TableHead>
                          <TableHead
                            rowSpan={2}
                            className="min-w-[60px] border-l border-border text-center align-middle text-xs font-semibold uppercase tracking-wider text-foreground"
                          >
                            {grille?.rangParFiliere ? 'Rang (filière)' : 'Rang'}
                          </TableHead>
                          <TableHead
                            rowSpan={2}
                            className="min-w-[90px] border-l border-border text-center align-middle text-xs font-semibold uppercase tracking-wider text-foreground"
                          >
                            Appréciation
                          </TableHead>
                        </TableRow>
                        {/* Ligne 2 — Codes matières */}
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          {rubricGroups.map(group => {
                            const rc = rubricClasses(group.rubric.code)
                            return group.subjects.map((cs, i) => (
                              <TableHead
                                key={cs.id}
                                title={cs.subject.name}
                                className={cn(
                                  "min-w-[104px] text-center text-2xs font-semibold uppercase tracking-wide",
                                  rc.col,
                                  i === 0 ? `border-l-2 ${rc.border}` : `border-l ${rc.border}`
                                )}
                              >
                                {cs.subject.code}
                              </TableHead>
                            ))
                          })}
                        </TableRow>
                      </TableHeader>

                      <TableBody>
                        {gradeRows.map((row, ri) => (
                          <TableRow
                            key={row.enrollmentId}
                            className={cn("group", ri % 2 === 1 && "bg-muted/20")}
                          >
                            <TableCell className="sticky left-0 z-10 border-r-2 border-border bg-card pl-6 shadow-[1px_0_0_hsl(var(--border))] group-hover:bg-muted/80">
                              <div className="text-sm font-semibold text-foreground">{row.lastname}</div>
                              <div className="text-xs text-muted-foreground">
                                {row.firstname}{row.filiere ? ` · ${row.filiere}` : ''}
                              </div>
                            </TableCell>
                            {rubricGroups.map(group => {
                              const rc = rubricClasses(group.rubric.code)
                              return group.subjects.map((cs, i) => {
                                const c = row.cases[cs.id]
                                const note = c?.note ?? null
                                return (
                                  <TableCell
                                    key={cs.id}
                                    className={cn(
                                      "min-w-[104px] text-center text-sm tabular-nums",
                                      i === 0 ? `border-l-2 ${rc.border}` : "border-l border-border/50"
                                    )}
                                  >
                                    {c && note !== null ? (
                                      <span
                                        className={cn(
                                          "inline-flex min-w-[64px] justify-center rounded-md border bg-background px-2 py-1 font-bold shadow-sm",
                                          noteColorClass(note.toNumber(), c.bareme.toNumber())
                                        )}
                                        title={`${cs.subject.name} : ${afficherMoyenne(note)} / ${c.bareme.toFixed()}${c.etat === 'PARTIELLE' ? ' ; une sous-matière sans note' : ''}`}
                                      >
                                        {afficherMoyenne(note)}{c.etat === 'PARTIELLE' ? '*' : ''}
                                      </span>
                                    ) : c ? (
                                      <span className="inline-flex min-w-[64px] justify-center rounded-md border border-dashed px-2 py-1 text-muted-foreground">
                                        {c.etat === 'DISPENSEE' ? 'Disp.' : '—'}
                                      </span>
                                    ) : null}
                                  </TableCell>
                                )
                              })
                            })}
                            {/* Moyenne */}
                            <TableCell
                              className={cn(
                                "min-w-[96px] border-l-2 border-border bg-primary/5 text-center text-sm font-bold tabular-nums",
                                averageColorClass(row.moyenne)
                              )}
                            >
                              <span className="inline-flex min-w-[72px] justify-center rounded-md bg-background px-2 py-1 shadow-sm">
                                {fmt(row.moyenne)}
                              </span>
                            </TableCell>
                            {/* Statut */}
                            <TableCell className="border-l border-border text-center">
                              <Badge className={cn("whitespace-nowrap", TON_STATUT[row.statut])}>
                                {LIBELLE_STATUT[row.statut]}
                              </Badge>
                            </TableCell>
                            {/* Rang */}
                            <TableCell className="border-l border-border text-center text-sm font-bold tabular-nums text-foreground">
                              {row.rang === null ? '—' : row.rang === 1 ? '1er' : `${row.rang}e`}
                            </TableCell>
                            {/* Appréciation */}
                            <TableCell className="border-l border-border text-center">
                              <Badge
                                variant={row.moyenne !== null ? "secondary" : "outline"}
                                className="font-bold tabular-nums"
                              >
                                {getAppreciation(row.statut === 'DISPENSE_ETAPE' ? null : row.moyenne)}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>

                      <TableFooter>
                        {/* Ligne moyenne classe */}
                        <TableRow className="bg-muted/60 hover:bg-muted/60">
                          <TableCell className="sticky left-0 z-20 border-r-2 border-border bg-muted/80 pl-6 text-xs font-bold uppercase tracking-wider text-foreground shadow-[1px_0_0_hsl(var(--border))]">
                            Moy. classe
                          </TableCell>
                          {rubricGroups.map(group => {
                            const rc = rubricClasses(group.rubric.code)
                            return group.subjects.map((cs, i) => (
                              <TableCell
                                key={cs.id}
                                className={cn(
                                  "min-w-[104px] text-center text-sm font-bold tabular-nums",
                                  rc.col,
                                  i === 0 ? `border-l-2 ${rc.border}` : "border-l border-border/50"
                                )}
                              >
                                {fmt(grille?.moyennesColonnes[cs.id]?.valeur ?? null)}
                                {grille?.moyennesColonnes[cs.id]?.auBareme === false && ' /10'}
                              </TableCell>
                            ))
                          })}
                          <TableCell className="border-l-2 border-border bg-primary/10 text-center text-sm font-bold tabular-nums text-primary">
                            {fmt(classAverage)}
                          </TableCell>
                          <TableCell className="border-l border-border" />
                          <TableCell className="border-l border-border" />
                          <TableCell className="border-l border-border" />
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                  <p className="border-t border-border px-6 py-3 text-xs text-muted-foreground">
                    Mêmes moyennes que le bulletin. « — » : note manquante, comptée 0 · « * » : une sous-matière sans note ·
                    « Disp. » : matière dispensée · case vide : matière qui ne concerne pas l’élève · pas de rang pour un
                    élève incomplet, non évalué ou dispensé de l’étape.
                    {grille && grille.comptesNonAffiches > 0 &&
                      ` La moyenne de classe et le rang comptent aussi ${grille.comptesNonAffiches} élève${grille.comptesNonAffiches > 1 ? 's' : ''} non affiché${grille.comptesNonAffiches > 1 ? 's' : ''} (diplômé, ou parti après cette étape).`}
                  </p>
                </CardContent>
              </Card>
            )}
          </>
        )
      )}
    </div>
  )
}
