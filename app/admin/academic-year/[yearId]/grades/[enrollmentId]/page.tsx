"use client"

// Saisie des notes par ÉLÈVE : toutes les matières et sous-matières d'un élève
// pour une étape, éditables d'un coup. Complémentaire à la grille par matière.

import { useEffect, useState, useCallback, useMemo, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import { useToast } from "@/components/ui/use-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardDescription } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ArrowLeftIcon, SaveIcon } from "lucide-react"
import { clientFetch as apiFetch } from "@/lib/client-fetch"
import {
  fetchClassSubjects,
  bulkCreateGrades,
  updateGrade,
  deleteGrade,
  filterSubjectsByScope,
  effectiveMaxScore,
  type ApiClassSubject,
  type ApiGrade,
  type CreateGradePayload,
  type SubjectScope,
} from "@/lib/api/grades"
import { parseDecimal } from "@/lib/decimal"
import { libelleClasseSalle } from "@/lib/classes/labels"
import { RUBRIQUE_WEIGHTS, type RubriqueCode } from "@/lib/bulletin/compute"
import { parseScore, validateScoreInput } from "@/lib/grades/score-input"
import { useUnsavedChangesWarning } from "@/hooks/use-unsaved-changes-warning"
import { toMessage } from "@/lib/errors"
import { bulkCreateParts, type BulkCreateCounts } from "@/lib/grades/save-summary"
import { stepsForEnrollment } from "@/lib/departures/presence"
import { LeftBadge } from "@/components/school/left-badge"
import { dispensesDeLEleve, valeurSousMatiere, type LigneDispense } from "@/lib/bulletin/exclusions-view"
import {
  baseParCle,
  cleParEleve,
  compteRendu,
  envoyerPuisRelire,
  memeContexte,
  reprendreApresRelecture,
  valeursApresRelecture,
  type CaseEnvoyee,
  type CompteRendu,
} from "@/lib/grades/saisie-conservee"
import { CompteRenduSaisie } from "@/components/school/compte-rendu-saisie"

interface Step { id: string; name: string; stepNumber: number; isCurrent: boolean; startDate?: string | null }
interface EnrollmentPayload {
  id: string
  classSessionId: string
  status: string
  leftAt?: string | null
  lastAttendedStepId?: string | null
  trackId?: string | null
  track?: { id: string; code: string; name: string } | null
  student?: { user?: { firstname?: string; lastname?: string }; studentCode?: string }
  classSession?: {
    class?: { letter?: string; classType?: { name?: string; isTerminal?: boolean; hasTrack?: boolean } }
    academicYear?: { steps?: Step[] }
  }
}

// Une saisie = valeur + validité. Clé : classSubjectId (mode global) ou
// `${classSubjectId}::${sectionId}` (mode sections).
interface Entry { value: string; isValid: boolean; error?: string }

// Lecture d'une étape : notes de l'élève et dispenses.
interface LectureEtape {
  notes: ApiGrade[]
  dispensesLues: boolean
  lignesDispense: LigneDispense[]
}

// DR-004 etait reimplementee ici en flottant, sur un parseFloat qui lisait
// « 15,25 » comme 15 — une note fausse, validee sans un mot, envoyee en base.
// La regle vit desormais dans lib/grades/score-input.ts, qui delegue le verdict
// a isValidGrade() de lib/bulletin/compute.ts : la meme regle, en Decimal, que
// celle qui calcule le bulletin.
function validate(value: string, max: number): Entry {
  return { value, ...validateScoreInput(value, max) }
}

// Les rubriques etaient peintes avec les jetons d'ETAT — R1 en `info`, R2 en
// `success`, R3 en `warning`. Les classes etaient conformes, l'usage etait faux :
// une rubrique classe, elle ne signale pas. Toute matiere R3 portait en
// permanence la couleur de l'avertissement, et trois des quatre jetons d'etat
// etaient consommes en continu sur un axe qui n'en est pas un — quand une vraie
// alerte arrive, elle n'a plus de contraste semantique (Regle de la Raretee).
// Ce qui distingue une rubrique d'une autre, c'est son POIDS. On l'ecrit.
const RUBRIC_BADGE = "border-border bg-muted text-muted-foreground"

/** « R1 · 70 % » — la ponderation vient de compute.ts, jamais d'un litteral. */
function rubricLabel(code?: string): string {
  if (!code) return "—"
  const weight = RUBRIQUE_WEIGHTS[code as RubriqueCode]
  if (!weight) return code
  return `${code} · ${weight.times(100).toFixed(0)} %`
}

export default function StudentGradesPage() {
  const params = useParams()
  const router = useRouter()
  const { toast } = useToast()
  const yearId = params.yearId as string
  const enrollmentId = params.enrollmentId as string

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  // Compte rendu du dernier enregistrement incomplet ou non vérifié (lot C).
  const [compteRenduSaisie, setCompteRenduSaisie] = useState<CompteRendu | null>(null)
  const [enrollment, setEnrollment] = useState<EnrollmentPayload | null>(null)
  const [steps, setSteps] = useState<Step[]>([])
  const [classSubjects, setClassSubjects] = useState<ApiClassSubject[]>([])
  const [selectedStepId, setSelectedStepId] = useState("")
  const [existingGrades, setExistingGrades] = useState<ApiGrade[]>([])
  const [excludedSections, setExcludedSections] = useState<ReadonlySet<string>>(new Set())
  // Matières (classSubjectId) dont l'élève est dispensé en entier à l'étape
  // (ligne à sectionId NULL, D-48) : notes visibles, grisées, jamais écrites.
  const [dispensedSubjects, setDispensedSubjects] = useState<ReadonlySet<string>>(new Set())
  // Les dispenses n'ont pas pu etre chargees : on ne sait pas lesquelles
  // s'appliquent, donc on n'edite rien plutot que de risquer d'ecrire par-dessus.
  const [exclusionsUnavailable, setExclusionsUnavailable] = useState(false)
  const [loadingGrades, setLoadingGrades] = useState(false)

  // key = classSubjectId (global) ou `${classSubjectId}::${sectionId}` (section)
  const [entries, setEntries] = useState<Map<string, Entry>>(new Map())

  // Portée : tronc commun / examen officiel (filière de l'élève) / toutes
  const [scope, setScope] = useState<SubjectScope>('all')

  // ── Chargement contexte élève ────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const enr = await apiFetch<EnrollmentPayload>(`/api/enrollments/${enrollmentId}`)
        if (cancelled) return
        setEnrollment(enr)
        const yearSteps = (enr.classSession?.academicYear?.steps ?? [])
          .slice()
          .sort((a, b) => a.stepNumber - b.stepNumber)
        // D-22 : un élève parti n'est proposé qu'aux étapes ≤ sa dernière étape suivie.
        const stepList = stepsForEnrollment(enr, yearSteps)
        setSteps(stepList)
        const current = stepList.find(s => s.isCurrent) ?? stepList[stepList.length - 1] ?? stepList[0]
        setSelectedStepId(current?.id ?? "")
        const cs = await fetchClassSubjects(enr.classSessionId)
        if (!cancelled) setClassSubjects(cs)
      } catch (e) {
        if (!cancelled) toast({ title: "Erreur", description: toMessage(e, "lors du chargement de l'élève"), variant: "destructive" })
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [enrollmentId, toast])

  // ── Chargement notes + dispenses pour l'étape ────────────────────────────
  // Lève si les notes ne peuvent pas être lues.
  const lireEtape = useCallback(async (stepId: string): Promise<LectureEtape> => {
    if (!enrollment) throw new Error("Élève non chargé")
    const [grades, exclusionRows] = await Promise.all([
      apiFetch<ApiGrade[]>(`/api/grades/enrollment/${enrollmentId}?stepId=${stepId}`),
      // Un `.catch(() => [])` rendait ici un tableau vide indiscernable
      // d'une absence de dispense : sur un echec reseau, toutes les
      // sous-matieres dispensees redevenaient editables et vides, rentraient
      // dans le diff, et une saisie ecrivait une note la ou une dispense
      // existait. L'ecart manquante/dispensee vaut 1,50 point sur 10
      // (docs/CALCUL-BULLETIN.md). On distingue donc les deux cas.
      apiFetch<LigneDispense[]>(
        `/api/enrollments/excluded-sections?classSessionId=${enrollment.classSessionId}&stepId=${stepId}`,
      ).then(rows => ({ ok: true as const, rows }))
       .catch(() => ({ ok: false as const, rows: [] as LigneDispense[] })),
    ])
    return {
      notes: grades.map(g => ({ ...g, studentScore: parseDecimal(g.studentScore) ?? 0 })),
      dispensesLues: exclusionRows.ok,
      lignesDispense: exclusionRows.rows,
    }
  }, [enrollmentId, enrollment])

  // Pré-remplit les saisies depuis la base lue. `remises` : cases envoyées
  // encore en attente après la relecture d'un enregistrement, remises avec le
  // texte tapé (lot C, E85) ; toute autre case montre la base (R2).
  const appliquerEtape = useCallback((lecture: LectureEtape, remises: ReadonlyMap<string, string> | null) => {
    setExistingGrades(lecture.notes)
    setExclusionsUnavailable(!lecture.dispensesLues)
    const dispenses = dispensesDeLEleve(lecture.lignesDispense, enrollmentId)
    setExcludedSections(dispenses.sousMatieres)
    setDispensedSubjects(dispenses.matieresEntieres)
    const valeurs = valeursApresRelecture(
      baseParCle(lecture.notes, g => cleParEleve(g.classSubjectId, g.sectionId)),
      remises ? { remises } : null,
    )
    // Une case remise a passé la validation à l'envoi : elle reste valide.
    setEntries(new Map([...valeurs].map(([cle, value]) => [cle, { value, isValid: true }])))
  }, [enrollmentId])

  // Jeton de lecture : seule la DERNIÈRE demande est appliquée. Un changement
  // d'étape, ou un enregistrement, périme les lectures en vol (R10).
  const derniereLecture = useRef(0)

  const loadGrades = useCallback(async (stepId: string) => {
    if (!stepId || !enrollment) return
    derniereLecture.current += 1
    const jeton = derniereLecture.current
    setLoadingGrades(true)
    try {
      const lecture = await lireEtape(stepId)
      if (jeton !== derniereLecture.current) return
      appliquerEtape(lecture, null)
    } catch (e) {
      if (jeton !== derniereLecture.current) return
      toast({ title: "Erreur", description: toMessage(e, "lors du chargement des notes"), variant: "destructive" })
    } finally {
      if (jeton === derniereLecture.current) setLoadingGrades(false)
    }
  }, [enrollment, lireEtape, appliquerEtape, toast])

  useEffect(() => {
    if (selectedStepId && enrollment) loadGrades(selectedStepId)
  }, [selectedStepId, enrollment, loadGrades])

  // ── Saisie ────────────────────────────────────────────────────────────────
  const setEntry = (key: string, value: string, max: number) => {
    if (saving) return // envoi ou relecture en cours : lecture seule (R8)
    setEntries(prev => {
      const next = new Map(prev)
      next.set(key, validate(value, max))
      return next
    })
  }

  // Matières visibles pour CET élève : tronc commun + celles de SA filière.
  // Un élève ne voit jamais les matières d'examen d'une autre filière.
  const visibleSubjects = useMemo(
    () => filterSubjectsByScope(classSubjects, scope, enrollment?.trackId),
    [classSubjects, scope, enrollment],
  )

  // Les matieres que CET eleve peut legitimement porter, filtre d'affichage
  // exclu. Le diff se calcule la-dessus, jamais sur `visibleSubjects` : sinon
  // basculer la portee avant d'enregistrer abandonne en silence les saisies
  // devenues invisibles, pendant que le toast annonce un succes.
  // La garde metier reste entiere : une matiere d'examen d'une autre filiere
  // n'est jamais dans cet ensemble.
  const savableSubjects = useMemo(
    () => filterSubjectsByScope(classSubjects, 'all', enrollment?.trackId),
    [classSubjects, enrollment],
  )

  // Les cles de saisie reellement affichees, dans la portee courante.
  const visibleKeys = useMemo(() => {
    const keys = new Set<string>()
    for (const cs of visibleSubjects) {
      const hasSections = cs.subject.hasSections && cs.subject.sections.length > 0
      if (!hasSections) { keys.add(cs.id); continue }
      for (const sec of cs.subject.sections) keys.add(`${cs.id}::${sec.id}`)
    }
    return keys
  }, [visibleSubjects])

  // Une erreur bloque l'enregistrement — mais une erreur INVISIBLE, masquee par
  // le filtre de portee, rendait le bouton mort sans qu'aucune bordure rouge ne
  // soit a l'ecran : indiscernable d'une panne. On separe donc les deux.
  const visibleErrorCount = useMemo(() => {
    let n = 0
    for (const [key, e] of entries) if (!e.isValid && visibleKeys.has(key)) n++
    return n
  }, [entries, visibleKeys])

  const hiddenErrorCount = useMemo(() => {
    let n = 0
    for (const [key, e] of entries) if (!e.isValid && !visibleKeys.has(key)) n++
    return n
  }, [entries, visibleKeys])

  const hasErrors = visibleErrorCount + hiddenErrorCount > 0

  const hasExamSubjects = useMemo(
    () => filterSubjectsByScope(classSubjects, 'exam', enrollment?.trackId).length > 0,
    [classSubjects, enrollment],
  )
  // Deux drapeaux distincts (RP-11c) : classe d'EXAMEN (isTerminal) et niveau à
  // FILIÈRE (hasTrack). Chaque aide ci-dessous lit celui qui la concerne.
  const isExamClass = enrollment?.classSession?.class?.classType?.isTerminal === true
  const hasTrack = enrollment?.classSession?.class?.classType?.hasTrack === true
  const anyExamSubjectInClass = useMemo(
    () => classSubjects.some(cs => cs.trackId != null),
    [classSubjects],
  )

  // Diff avec l'existant → create / update / delete
  // Basé sur les matières VISIBLES : on n'enregistre jamais une note pour une
  // matière masquée (autre filière, ou hors du filtre courant).
  const diff = useMemo(() => {
    const existingByKey = new Map<string, ApiGrade>()
    for (const g of existingGrades) {
      const key = g.sectionId ? `${g.classSubjectId}::${g.sectionId}` : g.classSubjectId
      existingByKey.set(key, g)
    }
    const toCreate: CreateGradePayload[] = []
    const toUpdate: { gradeId: string; studentScore: number }[] = []
    const toDelete: string[] = []
    // Les cases envoyées, avec le texte tapé (lot C, E85).
    const envoyees: CaseEnvoyee[] = []

    for (const cs of savableSubjects) {
      // Matière dispensée entière : ses notes restent en base, ni envoyées ni supprimées.
      if (dispensedSubjects.has(cs.id)) continue
      const hasSections = cs.subject.hasSections && cs.subject.sections.length > 0
      const targets = hasSections
        ? cs.subject.sections.map(sec => ({ key: `${cs.id}::${sec.id}`, sectionId: sec.id }))
        : [{ key: cs.id, sectionId: undefined as string | undefined }]

      for (const t of targets) {
        if (t.sectionId && excludedSections.has(t.sectionId)) continue // section dispensée : ignorer
        const entry = entries.get(t.key)
        const existing = existingByKey.get(t.key)
        const raw = entry?.value?.trim() ?? ""

        if (!raw) {
          if (existing) { toDelete.push(existing.id); envoyees.push({ cle: t.key, valeur: '' }) } // note effacée = suppression
          continue
        }
        if (!entry?.isValid) continue
        const score = parseScore(raw)
        if (score === null) continue
        if (!existing) {
          toCreate.push({
            enrollmentId,
            classSubjectId: cs.id,
            ...(t.sectionId && { sectionId: t.sectionId }),
            stepId: selectedStepId,
            studentScore: score,
            gradeType: "EXAM",
          })
          envoyees.push({ cle: t.key, valeur: raw })
        } else if (score !== Number(existing.studentScore)) {
          toUpdate.push({ gradeId: existing.id, studentScore: score })
          envoyees.push({ cle: t.key, valeur: raw })
        }
      }
    }
    return { toCreate, toUpdate, toDelete, envoyees }
  }, [savableSubjects, entries, existingGrades, excludedSections, dispensedSubjects, enrollmentId, selectedStepId])

  const dirtyCount = diff.toCreate.length + diff.toUpdate.length + diff.toDelete.length
  // L'alerte native ne couvre que la fermeture d'onglet, F5 et l'URL. Changer
  // d'etape ne quitte pas la page : `beforeunload` ne peut structurellement pas
  // se declencher, et loadGrades reecrivait `entries` sans un mot.
  useUnsavedChangesWarning(dirtyCount > 0)

  const [pendingStepId, setPendingStepId] = useState<string | null>(null)

  // Correction C1 : le bandeau dit que la saisie est « toujours à l'écran » ;
  // après un changement d'étape, c'est faux. « Revenir à la saisie » ne passe
  // pas par ici : le bandeau reste.
  function changerEtape(stepId: string) {
    setCompteRenduSaisie(null)
    setSelectedStepId(stepId)
  }

  function requestStepChange(stepId: string) {
    if (saving || stepId === selectedStepId) return
    if (dirtyCount > 0) { setPendingStepId(stepId); return }
    changerEtape(stepId)
  }

  // Contexte affiché, relu après l'envoi : une relecture n'est appliquée que
  // s'il n'a pas changé (R10).
  const contexteAffiche = useRef({ eleve: enrollmentId, etape: selectedStepId })
  useEffect(() => {
    contexteAffiche.current = { eleve: enrollmentId, etape: selectedStepId }
  }, [enrollmentId, selectedStepId])

  // Lot C (E85) : `Promise.all` s'arrêtait au premier échec, pendant que les
  // autres requêtes continuaient, et rien n'était relu : l'écran gardait des
  // notes périmées (une suppression déjà faite était renvoyée). Toutes les
  // opérations sont maintenant attendues, puis l'étape est relue ; les cases
  // envoyées encore en attente sont remises par-dessus. Si la relecture
  // échoue, rien n'est touché (R6).
  const handleSave = async () => {
    if (saving || hasErrors || dirtyCount === 0) return
    const contexte = { ...contexteAffiche.current }
    const stepId = contexte.etape
    const { toCreate, toUpdate, toDelete, envoyees } = diff
    derniereLecture.current += 1
    const jeton = derniereLecture.current
    setLoadingGrades(false)
    setSaving(true)
    setCompteRenduSaisie(null)

    // Compteurs created / replaced du serveur (null : ancien message).
    let createCounts: BulkCreateCounts | null = null
    const operations: Array<() => Promise<unknown>> = []
    if (toCreate.length > 0) operations.push(async () => { createCounts = await bulkCreateGrades(toCreate) })
    toUpdate.forEach(u => operations.push(() => updateGrade(u.gradeId, u.studentScore)))
    toDelete.forEach(id => operations.push(() => deleteGrade(id)))

    const resultat = await envoyerPuisRelire(
      operations,
      () => lireEtape(stepId),
      // Raison affichée sans contexte ajouté (correction C2).
      (e) => toMessage(e),
    )

    // Élève ou étape changé pendant l'envoi : la relecture n'appartient plus à
    // l'écran affiché (R10).
    if (jeton !== derniereLecture.current || !memeContexte(contexte, contexteAffiche.current)) {
      setSaving(false)
      return
    }

    let cr: CompteRendu
    if (resultat.relecture.ok) {
      const lecture = resultat.relecture.notes
      const reprise = reprendreApresRelecture(
        envoyees,
        baseParCle(lecture.notes, g => cleParEleve(g.classSubjectId, g.sectionId)),
      )
      appliquerEtape(lecture, reprise.remises)
      cr = compteRendu({ relue: true, restantes: reprise.restantes }, resultat.raisonsEchec)
    } else {
      cr = compteRendu({ relue: false }, resultat.raisonsEchec, { raisonRelecture: resultat.relecture.raison })
    }

    if (cr.succes) {
      const parts = resultat.raisonsEchec.length === 0
        ? [
            ...bulkCreateParts(toCreate.length, createCounts, false),
            toUpdate.length && `${toUpdate.length} modifiée${toUpdate.length > 1 ? "s" : ""}`,
            toDelete.length && `${toDelete.length} retirée${toDelete.length > 1 ? "s" : ""}`,
          ].filter(Boolean).join(", ")
        : cr.texte
      toast({ title: cr.titre, description: parts })
    } else {
      setCompteRenduSaisie(cr)
      toast({ title: cr.titre, description: cr.texte, variant: "destructive" })
    }
    setSaving(false)
  }

  // ── Rendu ───────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }

  const studentName = `${enrollment?.student?.user?.firstname ?? ""} ${enrollment?.student?.user?.lastname ?? ""}`.trim()
  // CLASSE et SALLE : deux champs, jamais « 1e AF A » en une chaîne. Voir
  // « La Règle des Deux Champs » dans DESIGN.md. La filière ne s'y ajoute pas :
  // elle vient de l'inscription (`enrollment.track`) et garde son propre badge.
  const { classe, salle } = libelleClasseSalle(enrollment?.classSession?.class)

  // Matières groupées par rubrique R1 → R2 → R3 (dans la portée choisie)
  const maxScoreByKey = new Map<string, number>()
  for (const cs of visibleSubjects) {
    const hasSections = cs.subject.hasSections && cs.subject.sections.length > 0
    if (!hasSections) { maxScoreByKey.set(cs.id, effectiveMaxScore(cs)); continue }
    for (const sec of cs.subject.sections) maxScoreByKey.set(`${cs.id}::${sec.id}`, sec.maxScore)
  }

  const orderedForKeys = [...visibleSubjects].sort((a, b) => {
    const ra = a.subject.rubric?.code ?? "ZZ"
    const rb = b.subject.rubric?.code ?? "ZZ"
    return ra.localeCompare(rb) || a.subject.name.localeCompare(b.subject.name, "fr")
  })

  // Ordre d'affichage des champs editables, de haut en bas. Les sous-matieres
  // dispensees n'ont pas de champ : elles ne prennent pas de rang.
  const inputOrder: string[] = []
  for (const cs of orderedForKeys) {
    if (dispensedSubjects.has(cs.id)) continue // matière dispensée : aucun champ éditable
    const hasSections = cs.subject.hasSections && cs.subject.sections.length > 0
    if (!hasSections) { inputOrder.push(cs.id); continue }
    for (const sec of [...cs.subject.sections].sort((a, b) => a.displayOrder - b.displayOrder)) {
      if (excludedSections.has(sec.id)) continue
      inputOrder.push(`${cs.id}::${sec.id}`)
    }
  }

  // Collage d'une colonne — depuis un tableur ou un releve recopie. Une seule
  // valeur garde le comportement natif ; a partir de deux, on distribue vers le
  // bas. Chaque valeur passe par setEntry, donc par DR-004 : le collage ne
  // contourne pas la validation.
  function handlePasteFrom(key: string, e: React.ClipboardEvent<HTMLInputElement>) {
    const tokens = e.clipboardData
      .getData('text')
      .split(/[\r\n\t;]+/)
      .map((t) => t.trim())
      .filter(Boolean)
    if (saving) { e.preventDefault(); return } // aucun collage pendant l'envoi (R8)
    if (tokens.length <= 1) return
    e.preventDefault()
    const start = inputOrder.indexOf(key)
    if (start < 0) return
    tokens.forEach((token, i) => {
      const targetKey = inputOrder[start + i]
      if (!targetKey) return
      const max = maxScoreByKey.get(targetKey)
      if (max === undefined) return
      setEntry(targetKey, token, max)
    })
  }

  const ordered = [...visibleSubjects].sort((a, b) => {
    const ra = a.subject.rubric?.code ?? "ZZ"
    const rb = b.subject.rubric?.code ?? "ZZ"
    return ra.localeCompare(rb) || a.subject.name.localeCompare(b.subject.name, "fr")
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {/* Inactif pendant l'envoi et la relecture (complément Q3 du lot C) :
              router.push n'est couvert par aucune alerte de sortie. */}
          <Button variant="ghost" size="sm" className="mb-1 -ml-2 text-muted-foreground" disabled={saving} onClick={() => router.push(`/admin/academic-year/${yearId}/grades`)}>
            <ArrowLeftIcon className="mr-1 h-4 w-4" /> Retour aux notes
          </Button>
          <h1 className="heading-2 break-words text-foreground">{studentName || "Élève sans nom"}</h1>
          {/* Identite de l'inscription : trois champs etiquetes, lisibles
              separement. La salle porte le meme badge monospace que la colonne
              Salle de la liste des eleves. */}
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="text-2xs uppercase tracking-wide">Classe</span>
              <span className={classe ? "font-medium text-foreground" : "italic"}>
                {classe || "non renseignée"}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-2xs uppercase tracking-wide">Salle</span>
              {salle ? (
                <span className="inline-flex items-center justify-center rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                  {salle}
                </span>
              ) : (
                <span className="italic">non attribuée</span>
              )}
            </span>
            {enrollment?.track && (
              <span className="inline-flex items-center gap-1.5">
                <span className="text-2xs uppercase tracking-wide">Filière</span>
                <span className="rounded border border-info-border bg-info-soft px-1.5 py-0.5 text-xs font-medium text-info-ink">
                  {enrollment.track.code}
                </span>
              </span>
            )}
          </div>
          <p className="mt-1 max-w-prose text-xs text-muted-foreground">
            Saisie des notes par élève
          </p>
          {enrollment?.status === "DROPPED" && (
            <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <LeftBadge leftAt={enrollment.leftAt} />
              {steps.length > 0
                ? "Saisie ouverte jusqu'à sa dernière étape suivie seulement."
                : "Départ à compléter : aucune saisie possible tant que la dernière étape suivie n'est pas renseignée."}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Select value={selectedStepId} onValueChange={requestStepChange} disabled={saving}>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="Étape" /></SelectTrigger>
            <SelectContent>
              {steps.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex flex-col items-end gap-1">
            {/* Pendant l'envoi, aria-disabled et non disabled : un bouton
                désactivé perd le focus clavier (R8). handleSave refuse tout
                second envoi. */}
            <Button
              onClick={handleSave}
              disabled={!saving && (hasErrors || dirtyCount === 0)}
              aria-disabled={saving || undefined}
              className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            >
              <SaveIcon className="mr-2 h-4 w-4" />
              {saving ? "Enregistrement..." : dirtyCount > 0 ? `Enregistrer (${dirtyCount})` : "Enregistrer"}
            </Button>
            {/* Un bouton desactive sans cause visible est indiscernable d'une
                panne — surtout quand la ligne fautive est masquee par le filtre
                de portee. */}
            {hiddenErrorCount > 0 && (
              <p role="alert" className="text-3xs text-destructive">
                {hiddenErrorCount} erreur{hiddenErrorCount > 1 ? "s" : ""} dans les matières masquées —
                affichez « Toutes » pour {hiddenErrorCount > 1 ? "les" : "la"} corriger.
              </p>
            )}
          </div>
        </div>
      </div>

      {compteRenduSaisie && (
        <CompteRenduSaisie compteRendu={compteRenduSaisie} onMasquer={() => setCompteRenduSaisie(null)} />
      )}

      <Card className="border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <h2 className="text-base font-semibold leading-none tracking-tight">Matières &amp; sous-matières</h2>
          <CardDescription>
            Videz une case pour retirer une note. Les sections dispensées sont grisées.
          </CardDescription>

          {/* Portée — seulement si l'élève a des matières d'examen officiel */}
          {hasExamSubjects && (
            <div className="mt-2 inline-flex rounded-lg border bg-muted/40 p-0.5">
              {([
                { key: 'all',    label: 'Toutes' },
                { key: 'common', label: 'Tronc commun' },
                { key: 'exam',   label: 'Examen officiel' },
              ] as const).map(opt => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setScope(opt.key)}
                  disabled={saving}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                    scope === opt.key
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Aide filière : niveau à filière mais filière de l'élève absente */}
          {hasTrack && !enrollment?.trackId && (
            <div className="mt-2 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-ink">
              Cet élève n&apos;a pas de filière définie pour cette année : ses matières
              d&apos;examen officiel ne peuvent pas s&apos;afficher. Définissez sa filière
              depuis la page <span className="font-medium">Élèves inscrits</span> (menu ⋮ → Définir la filière).
            </div>
          )}
          {isExamClass && hasTrack && enrollment?.trackId && !anyExamSubjectInClass && (
            <div className="mt-2 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-ink">
              Aucune matière d&apos;examen officiel n&apos;est encore rattachée à une filière
              dans cette classe. Assignez-en depuis <span className="font-medium">Configuration → Matières →
              Assigner des matières</span> (choisir « Examen officiel — filière »).
            </div>
          )}
        </CardHeader>
        {exclusionsUnavailable && (
          <div className="mx-4 mb-3 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-ink" role="alert">
            Les dispenses n&apos;ont pas pu être chargées. La saisie est bloquée : sans
            elles, une note pourrait être écrite sur une sous-matière dont cet élève
            est dispensé. Rechargez la page pour réessayer.
          </div>
        )}
        <CardContent className="p-0">
          {loadingGrades ? (
            <div className="p-6"><Skeleton className="h-64 w-full" /></div>
          ) : ordered.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-muted-foreground">
              Aucune matière assignée à cette classe.
            </p>
          ) : (
            <div className="cpmsl-scroll overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    <th scope="col" className="px-3 py-1.5 text-left font-semibold text-muted-foreground">Matière / sous-matière</th>
                    <th scope="col" className="px-3 py-1.5 text-left font-semibold text-muted-foreground min-w-[84px]">Rubrique</th>
                    <th scope="col" className="px-3 py-1.5 text-center font-semibold text-muted-foreground min-w-[96px]">Note</th>
                    <th scope="col" className="px-3 py-1.5 text-left font-semibold text-muted-foreground min-w-[84px]">/ Max</th>
                  </tr>
                </thead>
                <tbody>
                  {ordered.map((cs, ci) => {
                    // Le tri par rubrique existait deja ; sans en-tete de
                    // groupe, l'oeil devait lire quinze badges pour deviner ou
                    // R1 finit. On materialise la coupure, avec son poids.
                    const rubric = cs.subject.rubric?.code
                    const prevRubric = ci > 0 ? ordered[ci - 1].subject.rubric?.code : undefined
                    const startsGroup = ci === 0 || rubric !== prevRubric
                    const subj = cs.subject
                    const hasSections = subj.hasSections && subj.sections.length > 0
                    const rows: React.ReactNode[] = []
                    // Matière dispensée entière à l'étape (D-48) : note visible,
                    // grisée, non modifiable ; elle ne compte pas.
                    const dispensed = dispensedSubjects.has(cs.id)
                    const dispensedMark = dispensed && (
                      <span className="ml-2 rounded border border-warning-border bg-warning-soft px-1.5 py-0.5 text-3xs font-medium text-warning-ink">
                        Dispensé (matière)
                      </span>
                    )

                    if (startsGroup) {
                      rows.push(
                        <tr key={`grp-${rubric ?? 'none'}`} className="border-t bg-muted/60">
                          <th
                            scope="colgroup"
                            colSpan={4}
                            className="px-3 py-1 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground"
                          >
                            {rubric ? rubricLabel(rubric) : "Rubrique non définie"}
                          </th>
                        </tr>,
                      )
                    }

                    // Ligne matière
                    if (!hasSections) {
                      const key = cs.id
                      const entry = entries.get(key)
                      const err = entry && !entry.isValid
                      rows.push(
                        <tr key={cs.id} className={ci > 0 ? "border-t" : ""}>
                          <td className="px-3 py-1 font-semibold text-foreground">
                            {subj.name}
                            {cs.track && (
                              <span className="ml-2 rounded border border-info-border bg-info-soft px-1.5 py-0.5 text-3xs font-medium text-info-ink">
                                Examen · {cs.track.code}
                              </span>
                            )}
                            {dispensedMark}
                          </td>
                          <td className="px-3 py-1">
                            {subj.rubric?.code && <Badge variant="outline" className={RUBRIC_BADGE}>{rubricLabel(subj.rubric.code)}</Badge>}
                          </td>
                          <td className="px-3 py-1 text-center">
                            <Input
                              type="text" inputMode="decimal" autoComplete="off"
                              placeholder="—" disabled={dispensed || exclusionsUnavailable}
                              readOnly={saving}
                              title={dispensed ? "Matière dispensée à cette étape : note conservée, non comptée" : undefined}
                              value={entry?.value ?? ""}
                              onChange={e => setEntry(key, e.target.value, effectiveMaxScore(cs))}
                              onPaste={e => handlePasteFrom(key, e)}
                              data-grid-row={inputOrder.indexOf(key)}
                              aria-label={`${subj.name} — ${studentName}, sur ${effectiveMaxScore(cs)}${dispensed ? " — matière dispensée, note non comptée" : ""}`}
                              aria-invalid={!!err}
                              aria-describedby={err ? `err-${key}` : undefined}
                              className={`h-7 text-center tabular-nums ${dispensed ? "border-dashed bg-muted/40 text-muted-foreground" : ""} ${err ? "border-destructive focus-visible:ring-destructive" : ""}`}
                            />
                            {err && entry?.error && (
                              <p id={`err-${key}`} role="alert" className="mt-0.5 text-3xs text-destructive">
                                {entry.error}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-1 tabular-nums text-muted-foreground">/ {effectiveMaxScore(cs)}</td>
                        </tr>,
                      )
                    } else {
                      // Ligne parent (matière)
                      rows.push(
                        <tr key={cs.id} className={`bg-muted/20 ${ci > 0 ? "border-t" : ""}`}>
                          <td className="px-3 py-1 font-semibold text-foreground">
                            {subj.name}
                            {cs.track && (
                              <span className="ml-2 rounded border border-info-border bg-info-soft px-1.5 py-0.5 text-3xs font-medium text-info-ink">
                                Examen · {cs.track.code}
                              </span>
                            )}
                            {dispensedMark}
                          </td>
                          <td className="px-3 py-1">
                            {subj.rubric?.code && <Badge variant="outline" className={RUBRIC_BADGE}>{rubricLabel(subj.rubric.code)}</Badge>}
                          </td>
                          <td className="px-3 py-1 text-center text-muted-foreground" colSpan={2}>
                            <span className="text-xs">{subj.sections.length} sous-matière{subj.sections.length > 1 ? "s" : ""} · /{subj.maxScore}</span>
                          </td>
                        </tr>,
                      )
                      // Lignes sections
                      for (const sec of [...subj.sections].sort((a, b) => a.displayOrder - b.displayOrder)) {
                        const key = `${cs.id}::${sec.id}`
                        const entry = entries.get(key)
                        const err = entry && !entry.isValid
                        const excluded = excludedSections.has(sec.id)
                        rows.push(
                          <tr key={key} className="border-t">
                            <td className="px-3 py-1 pl-8 text-muted-foreground">
                              <span className="mr-1.5 text-muted-foreground" aria-hidden>└</span>
                              {sec.name}
                              {excluded && <span className="ml-2 text-xs text-warning-ink">(dispensé)</span>}
                            </td>
                            <td />
                            <td className="px-3 py-1 text-center">
                              <Input
                                type="text" inputMode="decimal" autoComplete="off"
                                placeholder="—"
                                disabled={dispensed || excluded || exclusionsUnavailable}
                                readOnly={saving}
                                title={dispensed ? "Matière dispensée à cette étape : note conservée, non comptée" : undefined}
                                value={valeurSousMatiere(entry?.value, dispensed, excluded)}
                                onChange={e => setEntry(key, e.target.value, sec.maxScore)}
                                onPaste={e => handlePasteFrom(key, e)}
                                data-grid-row={inputOrder.indexOf(key)}
                                aria-label={`${sec.name} — ${subj.name}, ${studentName}, sur ${sec.maxScore}${dispensed ? " — matière dispensée, note non comptée" : ""}`}
                                aria-invalid={!!err}
                                aria-describedby={err ? `err-${key}` : undefined}
                                className={`h-7 text-center tabular-nums ${dispensed ? "border-dashed bg-muted/40 text-muted-foreground" : ""} ${err ? "border-destructive focus-visible:ring-destructive" : ""}`}
                              />
                              {err && entry?.error && (
                                <p id={`err-${key}`} role="alert" className="mt-0.5 text-3xs text-destructive">
                                  {entry.error}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-1 tabular-nums text-muted-foreground">/ {sec.maxScore}</td>
                          </tr>,
                        )
                      }
                    }
                    return rows
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Changer d'etape recharge les notes et reecrit les saisies en cours. */}
      <AlertDialog
        open={pendingStepId !== null}
        onOpenChange={(o) => { if (!o) setPendingStepId(null) }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dirtyCount} modification{dirtyCount > 1 ? "s" : ""} non enregistrée{dirtyCount > 1 ? "s" : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Changer d&apos;étape recharge les notes de {studentName} et efface{" "}
              {dirtyCount > 1 ? "ces saisies" : "cette saisie"}. Enregistrez d&apos;abord
              pour {dirtyCount > 1 ? "les" : "la"} conserver.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Revenir à la saisie</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingStepId) changerEtape(pendingStepId)
                setPendingStepId(null)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Abandonner {dirtyCount > 1 ? "les modifications" : "la modification"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
