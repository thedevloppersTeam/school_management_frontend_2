"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import { useToast } from "@/components/ui/use-toast"
import { ApiError, clientFetch as apiFetch } from "@/lib/client-fetch"
import { parseDecimal } from "@/lib/decimal"
import { toMessage, messageForCode } from "@/lib/errors"
import { useAcademicYearContext } from "@/lib/contexts/academic-year-context"
import { cn } from "@/lib/utils"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

import { CPMSLSchoolInfoForm } from "@/components/school/cpmsl-school-info-form"
import { CPMSLCalendarManagement, type LectureCalendrier } from "@/components/school/cpmsl-calendar-management"
import { FilieresTab } from "@/components/school/filieres-tab"

import {
  PlusIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CheckCircle2Icon,
  ZapIcon,
  Trash2Icon,
  PencilIcon,
  BookOpenIcon,
  LayersIcon,
  SmileIcon,
  SchoolIcon as SchoolBuildingIcon,
  UploadCloudIcon,
} from "lucide-react"

import { CatalogImportModal } from "@/components/school/catalog-import-modal"
import { parseScore } from "@/lib/grades/score-input"
import { RUBRIQUE_BADGE_CLASS, rubriqueShare } from "@/lib/cpmsl-classes"
import { Pagination } from "@/components/ui/table-pagination"
import { useExamMarkerChange } from "@/components/school/exam-marker-confirm"
import {
  SANS_LIMITE,
  anneesTriees,
  borneVersChoix,
  choixVersBorne,
  libellePeriodeActuelle,
  validerPeriode,
  type AnneeScolaire,
} from "@/lib/validite-sous-matieres/periode"
import { messageValidite } from "@/lib/validite-sous-matieres/messages"

interface SchoolInfo  { name: string; motto?: string; foundedYear?: number; logo?: string; address?: string; phone?: string; email?: string }
interface Holiday     { id: string; name: string; date: string }
interface SchoolEvent { id: string; title: string; date: string; type: 'exam'|'holiday'|'meeting'|'other'|'ceremony'|'trip'; academicYearId: string }
interface Rubric      { id: string; name: string; code: string; description?: string }
interface Section     {
  id: string; name: string; code: string; maxScore: unknown; displayOrder: number; isExam?: boolean
  // Période de vigueur (SPEC-VALIDITE-SOUS-MATIERES, D-O5) : années, null = sans limite.
  validFromYearId?: string | null; validUntilYearId?: string | null
}
interface ApiSubject  {
  id: string; name: string; code: string
  maxScore: unknown; coefficient: unknown
  hasSections: boolean
  rubricId?: string
  classTypeId?: string | null
  classType?: { id: string; name: string } | null
}
interface Subject {
  id: string; name: string; code: string
  maxScore: number; coefficient: number
  hasSections: boolean
  rubricId?: string; rubric?: Rubric
  classTypeId?: string | null
  classTypeName?: string | null
  sections?: Section[]
}
interface ClassType   { id: string; name: string; code?: string; isTerminal: boolean; hasTrack?: boolean }
interface ApiClass    { id: string; classTypeId: string; letter: string; maxStudents?: number }
interface Class       { id: string; classTypeId: string; classType?: ClassType; letter: string; maxStudents?: number }
interface Attitude    { id: string; label: string; academicYearId: string }
interface RubricForm  { name: string; code: string; description: string }
interface SubjectForm { name: string; code: string; maxScore: string; coefficient: string; hasSections: boolean; rubricId: string; classTypeId: string }
// validFrom / validUntil : valeur des listes de période, SANS_LIMITE ou id d'année.
interface SectionForm { name: string; code: string; maxScore: string; cycles: string[]; isExam: boolean; validFrom: string; validUntil: string }
// Le niveau porte deux drapeaux DISTINCTS (RP-11c) : classe d'examen
// (isTerminal) et niveau à filière (hasTrack).
interface ClassForm   { maxStudents: string; isTerminal: boolean; hasTrack: boolean }

// ═══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════════

const CLASS_TYPES_SEED = [
  { name: '1ère AF', code: '1AF', isTerminal: false },
  { name: '2ème AF', code: '2AF', isTerminal: false },
  { name: '3ème AF', code: '3AF', isTerminal: false },
  { name: '4ème AF', code: '4AF', isTerminal: false },
  { name: '5ème AF', code: '5AF', isTerminal: false },
  { name: '6ème AF', code: '6AF', isTerminal: false },
  { name: '7ème AF', code: '7AF', isTerminal: false },
  { name: '8ème AF', code: '8AF', isTerminal: false },
  { name: '9ème AF', code: '9AF', isTerminal: true  },
  { name: 'NS1',     code: 'NS1', isTerminal: false },
  { name: 'NS2',     code: 'NS2', isTerminal: false },
  { name: 'NS3',     code: 'NS3', isTerminal: false },
  { name: 'NS4',     code: 'NS4', isTerminal: true  },
]

/** Niveaux à filière de la graine (RP-11c) : filière obligatoire à l'inscription. */
const SEED_LEVELS_WITH_TRACK = new Set(['NS3', 'NS4'])

const DEFAULT_SCHOOL_INFO: SchoolInfo = {
  name: "Cours Privé Mixte Saint Léonard",
  motto: "", foundedYear: undefined, logo: "", address: "", phone: "", email: "",
}

const CYCLES_MENFP = [
  { key: '1er Cycle',  label: '1er Cycle',  description: '1ère → 4ème AF' },
  { key: '2ème Cycle', label: '2ème Cycle', description: '5ème → 6ème AF' },
  { key: '3ème Cycle', label: '3ème Cycle', description: '7ème → 9ème AF' },
  { key: 'Secondaire', label: 'Secondaire', description: 'NS1 → NS4'      },
]

const TAB_LABELS: Record<string, string> = {
  general:     'Informations générales',
  calendar:    'Calendrier scolaire',
  referentiel: 'Matières & Rubriques',
  classes:     'Classes',
  filieres:    'Filières',
  attitudes:   'Attitudes',
}

const NONE_RUBRIC = "__none__"
const NONE_CLASSTYPE = "__no_classtype__"

// ═══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════════════

function getSectionCycles(sectionId: string): string[] {
  if (typeof window === "undefined") return []
  try {
    const raw = localStorage.getItem(`section-cycles-${sectionId}`)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveSectionCycles(sectionId: string, cycles: string[]): void {
  if (typeof window === "undefined") return
  localStorage.setItem(`section-cycles-${sectionId}`, JSON.stringify(cycles))
}

/**
 * Badge de rubrique.
 *
 * Un seul traitement pour R1, R2 et R3, aligne sur RUBRIQUE_BADGE_CLASS. Cette
 * fonction peignait R1 en `info`, R2 en `success` et R3 en `warning` : sur les
 * 162 lignes du referentiel, la colonne Rubrique se lisait comme une carte de
 * chaleur d'alertes, et l'ambre — reserve par DESIGN.md a l'annee archivee, la
 * note manquante et la session expiree — designait une categorie.
 *
 * Deux effets, les memes que sur la surface de configuration d'annee : le vert
 * cesse de designer a la fois « R2 » et « etape ouverte », et l'information ne
 * depend plus de la perception des couleurs (WCAG 1.4.1) puisque le code est
 * ecrit dans le badge.
 */
function rubricBadgeClasses(_code?: string): string {
  return `border-transparent ${RUBRIQUE_BADGE_CLASS}`
}

/**
 * Part d'une rubrique dans la moyenne d'etape.
 *
 * Delegue a rubriqueShare(), qui derive la valeur de RUBRIQUE_WEIGHTS
 * (lib/bulletin/compute.ts) — la source qui fait autorite au titre de BR-001.
 * Les chaines « 70% », « 25% », « 5% » etaient recopiees ici : la colonne
 * « Poids BR-001 » affirmait une regle qu'elle ne lisait pas, et aurait
 * continue a afficher 70/25/5 si la MOA en arbitrait une autre.
 */
function rubricWeight(code: string): string {
  return rubriqueShare(code) ?? "—"
}


function extractLetters(words: string[]): string {
  if (words.length === 1) return words[0].slice(0, 3)
  if (words.length === 2) return words[0].slice(0, 2) + words[1].slice(0, 1)
  return words.map((w) => w[0]).join("").slice(0, 3)
}

function generateCode(name: string, existingCount: number): string {
  const words = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z\s]/g, "")
    .toUpperCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return ""
  return `${extractLetters(words)}-${String(existingCount + 1).padStart(3, "0")}`
}

function normalizeSubject(s: ApiSubject, rubric?: Rubric): Subject {
  return {
    id: s.id,
    name: s.name,
    code: s.code,
    maxScore: parseDecimal(s.maxScore) ?? 0,
    coefficient: parseDecimal(s.coefficient) ?? 1,
    hasSections: s.hasSections,
    rubricId: s.rubricId,
    rubric,
    classTypeId: s.classTypeId ?? null,
    classTypeName: s.classType?.name ?? null,
    sections: [],
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// HOOK
// ═══════════════════════════════════════════════════════════════════════════════

function useSchoolSettings() {
  const { toast } = useToast()

  // data
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo>(DEFAULT_SCHOOL_INFO)
  const [loadingSchoolInfo, setLoadingSchoolInfo] = useState(false)
  const [schoolInfoLoaded, setSchoolInfoLoaded] = useState(false)
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [events, setEvents] = useState<SchoolEvent[]>([])
  const [rubrics, setRubrics] = useState<Rubric[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loadingRef, setLoadingRef] = useState(false)
  const [referentielLoaded, setReferentielLoaded] = useState(false)
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(new Set())
  const [classTypes, setClassTypes] = useState<ClassType[]>([])
  const [classes, setClasses] = useState<Class[]>([])
  const [loadingClasses, setLoadingClasses] = useState(false)
  const [classesLoaded, setClassesLoaded] = useState(false)
  const [initializing, setInitializing] = useState(false)
  const [attitudes, setAttitudes] = useState<Attitude[]>([])
  const [loadingAttitudes, setLoadingAttitudes] = useState(false)
  const [attitudesLoaded, setAttitudesLoaded] = useState(false)
  const [calendarLoaded, setCalendarLoaded] = useState(false)
  const [lectureCalendrier, setLectureCalendrier] = useState<LectureCalendrier>("chargement")
  const [currentYearId, setCurrentYearId] = useState<string | null>(null)
  const { activeYear } = useAcademicYearContext()
  const [activeTab, setActiveTab] = useState("general")

  // modals
  const [rubricModal, setRubricModal] = useState(false)
  const [subjectModal, setSubjectModal] = useState(false)
  const [sectionModal, setSectionModal] = useState(false)
  const [attitudeModal, setAttitudeModal] = useState(false)
  const [classModal, setClassModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [editingRubric, setEditingRubric] = useState<Rubric | null>(null)
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null)
  const [editingClass, setEditingClass] = useState<Class | null>(null)
  const [editingAttitude, setEditingAttitude] = useState<Attitude | null>(null)
  const [sectionParentId, setSectionParentId] = useState<string | null>(null)
  const [editingSection, setEditingSection] = useState<Section | null>(null)
  const [deletingSection, setDeletingSection] = useState<Section | null>(null)
  const [deleteAttitudeTarget, setDeleteAttitudeTarget] = useState<Attitude | null>(null)
  const [rubricForm, setRubricForm] = useState<RubricForm>({ name: "", code: "", description: "" })
  const [subjectForm, setSubjectForm] = useState<SubjectForm>({ name: "", code: "", maxScore: "100", coefficient: "1", hasSections: false, rubricId: "", classTypeId: NONE_CLASSTYPE })
  const [sectionForm, setSectionForm] = useState<SectionForm>({ name: "", code: "", maxScore: "100", cycles: [], isExam: false, validFrom: SANS_LIMITE, validUntil: SANS_LIMITE })
  // Années scolaires des listes de période, triées par date de début ; null si
  // la lecture a échoué (la période n'est alors ni modifiable ni envoyée).
  const [annees, setAnnees] = useState<AnneeScolaire[] | null>(null)
  // Sous-matière d'examen (lot M1) : décompte des notes par année, confirmation, journal serveur.
  const examMarker = useExamMarkerChange()
  const [classForm, setClassForm] = useState<ClassForm>({ maxStudents: "30", isTerminal: false, hasTrack: false })
  const [attitudeLabel, setAttitudeLabel] = useState("")

  // ── Loaders ────────────────────────────────────────────────────────────────

  const loadReferentiel = useCallback(async () => {
    setLoadingRef(true)
    try {
      const [rubricsData, subjectsData, classTypesData] = await Promise.all([
        apiFetch<Rubric[]>("/api/subject-rubrics"),
        apiFetch<ApiSubject[]>("/api/subjects"),
        // Niveau picker in the Subject modal needs the list; reuse the
        // existing classTypes state so we don't fetch twice when the user
        // visits the Classes tab.
        apiFetch<ClassType[]>("/api/class-types").catch(() => [] as ClassType[]),
      ])
      // Années de la période de vigueur : un échec n'empêche pas le référentiel.
      void apiFetch<unknown>("/api/academic-years")
        .then((raw) => setAnnees(anneesTriees(raw)))
        .catch(() => setAnnees(null))
      setRubrics(rubricsData)
      setClassTypes((prev) => (prev.length > 0 ? prev : classTypesData))
      setSubjects(
        subjectsData.map((s) =>
          normalizeSubject(s, rubricsData.find((r) => r.id === s.rubricId))
        )
      )
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors du chargement du référentiel"),
        variant: "destructive",
      })
    } finally {
      setLoadingRef(false)
    }
  }, [toast])

  const loadClasses = useCallback(async () => {
    setLoadingClasses(true)
    try {
      const [ctData, clData] = await Promise.all([
        apiFetch<ClassType[]>("/api/class-types"),
        apiFetch<ApiClass[]>("/api/classes"),
      ])
      setClassTypes(ctData)
      setClasses(clData.map((c) => ({ ...c, classType: ctData.find((ct) => ct.id === c.classTypeId) })))
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors du chargement des classes"),
        variant: "destructive",
      })
    } finally {
      setLoadingClasses(false)
    }
  }, [toast])

  /**
   * Charge le calendrier d'une annee.
   *
   * Cet onglet n'appelait aucun serveur : ses handlers etaient des `setState`
   * purs, et le commentaire l'assumait — « local-state only — persisted by the
   * component itself if needed ». Il ne l'etait pas. L'ecran affichait des
   * toasts de succes et un tableau qui se remplissait, et tout disparaissait au
   * rechargement.
   */
  const loadCalendar = useCallback(async (yearId: string): Promise<boolean> => {
    // Une relecture garde la liste affichée ; seul un échec précédent la remplace.
    setLectureCalendrier((etat) => (etat === "erreur" ? "chargement" : etat))
    try {
      const [h, e] = await Promise.all([
        apiFetch<Holiday[]>(`/api/academic-years/${yearId}/holidays`),
        apiFetch<SchoolEvent[]>(`/api/academic-years/${yearId}/events`),
      ])
      setHolidays(Array.isArray(h) ? h : [])
      setEvents(Array.isArray(e) ? e : [])
      setLectureCalendrier("lu")
      return true
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors du chargement du calendrier"),
        variant: "destructive",
      })
      setLectureCalendrier("erreur")
      return false
    }
  }, [toast])

  const loadAttitudes = useCallback(async (yearId: string) => {
    setLoadingAttitudes(true)
    try {
      const data = await apiFetch<Attitude[]>(`/api/attitudes?academicYearId=${yearId}`)
      setAttitudes(Array.isArray(data) ? data : [])
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors du chargement des attitudes"),
        variant: "destructive",
      })
    } finally {
      setLoadingAttitudes(false)
    }
  }, [toast])

  // ── Effects ────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (activeTab === "referentiel" && !referentielLoaded) { loadReferentiel(); setReferentielLoaded(true) }
    if (activeTab === "classes" && !classesLoaded) { loadClasses(); setClassesLoaded(true) }
    // L'annee active vient du contexte, plus d'un `apiFetch` direct. Cet ecran
    // etait le seul a court-circuiter `lib/api/dashboard.ts` pour lire la meme
    // donnee, avec sa propre forme de repli — une incoherence de chemin qui
    // n'avait aucune raison metier, seulement l'anciennete.
    if (activeTab === "calendar" && !calendarLoaded && activeYear?.id) {
      setCalendarLoaded(true)
      setCurrentYearId(activeYear.id)
      loadCalendar(activeYear.id)
    }
    if (activeTab === "attitudes" && !attitudesLoaded && activeYear?.id) {
      setAttitudesLoaded(true)
      setCurrentYearId(activeYear.id)
      loadAttitudes(activeYear.id)
    }
  }, [activeTab, referentielLoaded, classesLoaded, attitudesLoaded, calendarLoaded, loadReferentiel, loadClasses, loadAttitudes, loadCalendar, activeYear])

  useEffect(() => {
    if (activeTab !== "general" || schoolInfoLoaded) return
    setSchoolInfoLoaded(true)
    setLoadingSchoolInfo(true)
    apiFetch<SchoolInfo & { logoUrl?: string }>("/api/school-info")
      .then((data) => {
        if (data) {
          setSchoolInfo({
            name: data.name ?? DEFAULT_SCHOOL_INFO.name,
            motto: data.motto ?? "",
            foundedYear: data.foundedYear,
            logo: data.logo ?? data.logoUrl ?? "",
            address: data.address ?? "",
            phone: data.phone ?? "",
            email: data.email ?? "",
          })
        }
      })
      .catch(() => {
        // singleton — empty on first run is fine
      })
      .finally(() => setLoadingSchoolInfo(false))
  }, [activeTab, schoolInfoLoaded])

  // ── School info ────────────────────────────────────────────────────────────

  const handleSaveSchoolInfo = async (info: SchoolInfo) => {
    setSchoolInfo(info)
    try {
      // Backend field is `logoUrl` (the form uses `logo` internally).
      const { logo, ...rest } = info
      const payload = { ...rest, logoUrl: logo || null }
      await apiFetch("/api/school-info/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      toast({ title: "Paramètres enregistrés" })
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la sauvegarde"),
        variant: "destructive",
      })
    }
  }

  // ── Calendrier scolaire ────────────────────────────────────────────────────
  //
  // Chaque handler ecrit sur le serveur puis recharge depuis lui. Aucun
  // `setState` optimiste : sur un ecran qui a menti pendant des mois en
  // affichant « enregistre » sans rien enregistrer, l'etat affiche doit venir
  // de ce que la base a reellement accepte.

  const requireYear = (): string | null => {
    if (!currentYearId) {
      toast({
        title: "Aucune année active",
        description: "Activez une année scolaire avant de configurer son calendrier.",
        variant: "destructive",
      })
      return null
    }
    return currentYearId
  }

  const calendarWrite = async (
    run: () => Promise<unknown>,
    successTitle: string,
    context: string,
  ): Promise<boolean> => {
    const yearId = requireYear()
    if (!yearId) return false
    try {
      await run()
      const relu = await loadCalendar(yearId)
      toast({
        title: successTitle,
        description: relu
          ? undefined
          : "C'est fait, mais la liste n'a pas pu être relue. Ne recommencez pas : relisez la liste.",
      })
      return true
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, context),
        variant: "destructive",
      })
      return false
    }
  }

  const handleAddHoliday = (d: { name: string; date: string }) =>
    calendarWrite(
      () => apiFetch(`/api/academic-years/${currentYearId}/holidays/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      }),
      "Jour férié ajouté",
      "lors de l'ajout du jour férié",
    )

  const handleEditHoliday = (id: string, d: { name: string; date: string }) =>
    calendarWrite(
      () => apiFetch(`/api/academic-years/holidays/update/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      }),
      "Jour férié modifié",
      "lors de la modification du jour férié",
    )

  const handleDeleteHoliday = (id: string) =>
    calendarWrite(
      () => apiFetch(`/api/academic-years/holidays/delete/${id}`, { method: "POST" }),
      "Jour férié supprimé",
      "lors de la suppression du jour férié",
    )

  const handleAddEvent = (d: { title: string; date: string; type: SchoolEvent["type"] }) =>
    calendarWrite(
      () => apiFetch(`/api/academic-years/${currentYearId}/events/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      }),
      "Événement ajouté",
      "lors de l'ajout de l'événement",
    )

  const handleEditEvent = (id: string, d: { title: string; date: string; type: SchoolEvent["type"] }) =>
    calendarWrite(
      () => apiFetch(`/api/academic-years/events/update/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(d),
      }),
      "Événement modifié",
      "lors de la modification de l'événement",
    )

  const handleDeleteEvent = (id: string) =>
    calendarWrite(
      () => apiFetch(`/api/academic-years/events/delete/${id}`, { method: "POST" }),
      "Événement supprimé",
      "lors de la suppression de l'événement",
    )

  // ── Rubric handlers ────────────────────────────────────────────────────────

  const openCreateRubric = () => { setEditingRubric(null); setRubricForm({ name: "", code: "", description: "" }); setRubricModal(true) }
  const openEditRubric   = (r: Rubric) => { setEditingRubric(r); setRubricForm({ name: r.name, code: r.code, description: r.description || "" }); setRubricModal(true) }

  const handleSaveRubric = async () => {
    setSubmitting(true)
    try {
      const url = editingRubric ? `/api/subject-rubrics/update/${editingRubric.id}` : "/api/subject-rubrics/create"
      await apiFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rubricForm),
      })
      toast({ title: editingRubric ? "Rubrique modifiée" : "Rubrique créée" })
      setRubricModal(false)
      await loadReferentiel()
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, editingRubric ? "lors de la modification" : "lors de la création"),
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  // ── Subject handlers ───────────────────────────────────────────────────────

  const openCreateSubject = () => {
    setEditingSubject(null)
    setSubjectForm({ name: "", code: "", maxScore: "100", coefficient: "1", hasSections: false, rubricId: "", classTypeId: NONE_CLASSTYPE })
    setSubjectModal(true)
  }
  const openEditSubject = (s: Subject) => {
    setEditingSubject(s)
    setSubjectForm({
      name: s.name,
      code: s.code,
      maxScore: String(s.maxScore),
      coefficient: String(s.coefficient),
      hasSections: s.hasSections,
      // "" et non NONE_RUBRIC : cette valeur n'est plus dans la liste, le
      // selecteur rendrait vide et sans placeholder. Une matiere existante
      // sans rubrique force donc desormais a en choisir une avant
      // d'enregistrer — c'est voulu, elle n'apparait sur aucun bulletin.
      rubricId: s.rubricId || "",
      classTypeId: s.classTypeId || NONE_CLASSTYPE,
    })
    setSubjectModal(true)
  }

  const handleSubjectNameChange = (name: string) => {
    setSubjectForm((f) => ({ ...f, name, ...(!editingSubject && { code: generateCode(name, subjects.length) }) }))
  }

  const handleSaveSubject = async () => {
    setSubmitting(true)
    try {
      // parseFloat lisait « 15,5 » comme 15 : un bareme tronque fausse TOUTES
      // les moyennes qui s'appuient dessus, en silence. parseScore refuse la
      // saisie au lieu de la tronquer.
      const maxScore = parseScore(subjectForm.maxScore)
      const coefficient = parseScore(subjectForm.coefficient)
      if (maxScore === null || coefficient === null) {
        toast({
          title: "Valeur invalide",
          description: "La note max et le coefficient doivent être des nombres (ex. 20 ou 7,5).",
          variant: "destructive",
        })
        setSubmitting(false)
        return
      }
      const body = {
        name: subjectForm.name,
        code: subjectForm.code,
        maxScore,
        coefficient,
        hasSections: subjectForm.hasSections,
        rubricId:
          subjectForm.rubricId && subjectForm.rubricId !== NONE_RUBRIC
            ? subjectForm.rubricId
            : null,
        classTypeId: subjectForm.classTypeId === NONE_CLASSTYPE ? null : subjectForm.classTypeId,
      }
      const url = editingSubject ? `/api/subjects/update/${editingSubject.id}` : "/api/subjects/create"
      await apiFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      toast({ title: editingSubject ? "Matière modifiée" : "Matière créée" })
      setSubjectModal(false)
      await loadReferentiel()
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, editingSubject ? "lors de la modification" : "lors de la création"),
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  // ── Section handlers ───────────────────────────────────────────────────────

  const openCreateSection = (subjectId: string) => {
    setSectionParentId(subjectId)
    setEditingSection(null)
    setSectionForm({ name: "", code: "", maxScore: "100", cycles: [], isExam: false, validFrom: SANS_LIMITE, validUntil: SANS_LIMITE })
    setSectionModal(true)
  }

  const openEditSection = (parentId: string, section: Section) => {
    setSectionParentId(parentId)
    setEditingSection(section)
    setSectionForm({
      name: section.name,
      code: section.code,
      maxScore: String(parseDecimal(section.maxScore) ?? 0),
      cycles: getSectionCycles(section.id),
      isExam: section.isExam === true,
      validFrom: borneVersChoix(section.validFromYearId),
      validUntil: borneVersChoix(section.validUntilYearId),
    })
    setSectionModal(true)
  }

  const handleSectionNameChange = (name: string) => {
    const parent = subjects.find((s) => s.id === sectionParentId)
    setSectionForm((f) => ({ ...f, name, code: generateCode(name, parent?.sections?.length || 0) }))
  }

  const toggleSectionCycle = (key: string, checked: boolean) => {
    setSectionForm((f) => ({ ...f, cycles: checked ? [...f.cycles, key] : f.cycles.filter((c) => c !== key) }))
  }

  const handleSaveSection = async () => {
    if (!sectionParentId) return
    // Période de vigueur (D-O5) : contrôlée avant envoi, envoyée seulement si les
    // années ont été lues ; sinon les bornes enregistrées restent inchangées.
    const refusPeriode = annees ? validerPeriode(sectionForm.validFrom, sectionForm.validUntil, annees) : null
    if (refusPeriode) {
      toast({ title: "Période refusée", description: refusPeriode, variant: "destructive" })
      return
    }
    const periode = annees
      ? { validFromYearId: choixVersBorne(sectionForm.validFrom), validUntilYearId: choixVersBorne(sectionForm.validUntil) }
      : {}
    setSubmitting(true)
    try {
      if (editingSection) {
        // ── UPDATE path ── code and subjectId are immutable on the backend.
        await apiFetch(`/api/subjects/sections/update/${editingSection.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: sectionForm.name,
            maxScore: parseScore(sectionForm.maxScore) ?? Number.NaN,
            ...periode,
          }),
        })
        // Cycles are stored client-side (localStorage). Persist the new list.
        saveSectionCycles(editingSection.id, sectionForm.cycles)
        toast({ title: "Sous-matière modifiée" })
        // Marqueur d'examen : geste à part, après les autres champs. La
        // sous-matière appartient au référentiel du niveau : le changement vaut
        // pour TOUTES les années ; confirmation si des notes sont touchées.
        if (sectionForm.isExam !== (editingSection.isExam === true)) {
          void examMarker.request(
            { kind: "section", id: editingSection.id, label: sectionForm.name, next: sectionForm.isExam },
            () => void loadReferentiel(),
          )
        }
      } else {
        // ── CREATE path ──
        const parent = subjects.find((s) => s.id === sectionParentId)
        const result = await apiFetch<{ section?: { id: string } }>(`/api/subjects/${sectionParentId}/sections/create`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: sectionForm.name,
            code: sectionForm.code,
            maxScore: parseScore(sectionForm.maxScore) ?? Number.NaN,
            displayOrder: (parent?.sections?.length || 0) + 1,
            ...periode,
          }),
        })
        const sectionId = result?.section?.id
        if (sectionId && sectionForm.cycles.length > 0) saveSectionCycles(sectionId, sectionForm.cycles)
        toast({ title: "Sous-matière créée" })
      }
      setSectionModal(false)
      setEditingSection(null)
      await loadReferentiel()
    } catch (err) {
      toast({
        title: "Erreur",
        // Refus de validité annuelle (période, notes exclues…) : message en clair.
        description:
          (err instanceof ApiError ? messageValidite(err.body) : null) ??
          toMessage(err, editingSection ? "lors de la modification de la sous-matière" : "lors de la création de la sous-matière"),
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteSection = async () => {
    if (!deletingSection) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/subjects/sections/delete/${deletingSection.id}`, {
        method: "POST",
        credentials: "include",
      })
      const body = await res.json().catch(() => null)
      // 409 SOUS_MATIERE_REFERENCEE (notes, référentiel MENFP) : libellé du code.
      if (!res.ok) throw new Error(messageForCode(body) ?? (body?.message || "Échec de la suppression"))
      toast({ title: "Sous-matière supprimée" })
      setDeletingSection(null)
      await loadReferentiel()
    } catch (err) {
      toast({
        title: "Suppression impossible",
        description: err instanceof Error ? err.message : "Échec",
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  // ── Expand ─────────────────────────────────────────────────────────────────

  const toggleExpand = async (subjectId: string) => {
    setExpandedSubjects((prev) => {
      const n = new Set(prev)
      if (n.has(subjectId)) n.delete(subjectId)
      else n.add(subjectId)
      return n
    })
    const subject = subjects.find((s) => s.id === subjectId)
    if (subject?.hasSections && (!subject.sections || subject.sections.length === 0)) {
      try {
        const sections = await apiFetch<Section[]>(`/api/subjects/${subjectId}/sections`)
        setSubjects((prev) => prev.map((s) => (s.id === subjectId ? { ...s, sections } : s)))
      } catch {
        /* ignore */
      }
    }
  }

  // ── Attitude handlers ──────────────────────────────────────────────────────

  const openCreateAttitude = () => { setEditingAttitude(null); setAttitudeLabel(""); setAttitudeModal(true) }
  const openEditAttitude   = (a: Attitude) => { setEditingAttitude(a); setAttitudeLabel(a.label); setAttitudeModal(true) }

  const handleSaveAttitude = async () => {
    if (!attitudeLabel.trim() || !currentYearId) return
    setSubmitting(true)
    try {
      if (editingAttitude) {
        await apiFetch(`/api/attitudes/update/${editingAttitude.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: attitudeLabel.trim() }),
        })
        toast({ title: "Attitude modifiée" })
      } else {
        await apiFetch("/api/attitudes/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: attitudeLabel.trim(), academicYearId: currentYearId }),
        })
        toast({ title: "Attitude créée" })
      }
      setAttitudeModal(false)
      await loadAttitudes(currentYearId)
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, editingAttitude ? "lors de la modification" : "lors de la création"),
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  const confirmDeleteAttitude = async () => {
    if (!deleteAttitudeTarget || !currentYearId) return
    try {
      await apiFetch(`/api/attitudes/delete/${deleteAttitudeTarget.id}`, { method: "POST" })
      toast({ title: "Attitude supprimée" })
      setDeleteAttitudeTarget(null)
      await loadAttitudes(currentYearId)
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la suppression"),
        variant: "destructive",
      })
    }
  }

  // ── Class handlers ─────────────────────────────────────────────────────────

  const handleInitializeClasses = async () => {
    setInitializing(true)
    try {
      const createdTypes: Array<{ classType?: { id: string }; id?: string }> = []
      for (const ct of CLASS_TYPES_SEED) {
        const res = await apiFetch<{ classType?: { id: string }; id?: string }>("/api/class-types/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...ct, hasTrack: SEED_LEVELS_WITH_TRACK.has(ct.name) }),
        })
        createdTypes.push(res)
      }
      await Promise.all(
        createdTypes.map((res) => {
          const id = res?.classType?.id ?? res?.id
          if (!id) return Promise.resolve()
          return apiFetch("/api/classes/create", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ classTypeId: id, letter: "A", maxStudents: 30 }),
          })
        })
      )
      toast({ title: "Initialisation réussie", description: "13 niveaux et 13 classes créés." })
      setClassesLoaded(false)
      await loadClasses()
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de l'initialisation"),
        variant: "destructive",
      })
    } finally {
      setInitializing(false)
    }
  }

  const openEditClass = (c: Class) => {
    setEditingClass(c)
    setClassForm({
      maxStudents: String(c.maxStudents || 30),
      isTerminal: c.classType?.isTerminal === true,
      hasTrack: c.classType?.hasTrack === true,
    })
    setClassModal(true)
  }

  const handleSaveClass = async () => {
    if (!editingClass) return
    setSubmitting(true)
    try {
      await apiFetch(`/api/classes/update/${editingClass.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxStudents: parseInt(classForm.maxStudents) || undefined }),
      })
      const ct = editingClass.classType
      if (ct && (ct.isTerminal !== classForm.isTerminal || (ct.hasTrack === true) !== classForm.hasTrack)) {
        await apiFetch(`/api/class-types/update/${ct.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isTerminal: classForm.isTerminal, hasTrack: classForm.hasTrack }),
        })
      }
      toast({ title: "Classe modifiée" })
      setClassModal(false)
      setClassesLoaded(false)
      await loadClasses()
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la modification"),
        variant: "destructive",
      })
    } finally {
      setSubmitting(false)
    }
  }

  return {
    activeTab, setActiveTab,
    schoolInfo, loadingSchoolInfo, handleSaveSchoolInfo,
    lectureCalendrier, loadCalendar,
    holidays, events, handleAddHoliday, handleEditHoliday, handleDeleteHoliday, handleAddEvent, handleEditEvent, handleDeleteEvent,
    loadingRef, rubrics, subjects, expandedSubjects, toggleExpand, loadReferentiel,
    openCreateRubric, openEditRubric, openCreateSubject, openEditSubject, openCreateSection, openEditSection,
    editingSection, deletingSection, setDeletingSection, handleDeleteSection,
    examMarkerDialog: examMarker.dialog,
    loadingClasses, classTypes, classes, initializing, handleInitializeClasses, openEditClass,
    loadingAttitudes, attitudes, currentYearId, openCreateAttitude, openEditAttitude,
    deleteAttitudeTarget, setDeleteAttitudeTarget, confirmDeleteAttitude,
    rubricModal, setRubricModal, subjectModal, setSubjectModal, sectionModal, setSectionModal,
    attitudeModal, setAttitudeModal, classModal, setClassModal, submitting,
    editingRubric, editingSubject, editingClass, editingAttitude,
    rubricForm, setRubricForm, subjectForm, setSubjectForm, sectionForm, setSectionForm, classForm, setClassForm,
    attitudeLabel, setAttitudeLabel, sectionParentId, annees,
    handleSubjectNameChange, handleSectionNameChange, toggleSectionCycle,
    handleSaveRubric, handleSaveSubject, handleSaveSection, handleSaveAttitude, handleSaveClass,
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION HEADER (reusable card head with title/desc/action)
// ═══════════════════════════════════════════════════════════════════════════════

function SectionCard({
  icon: Icon,
  title,
  description,
  action,
  children,
}: {
  icon?: React.ElementType
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card className="border bg-card shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              {Icon && <Icon className="h-4 w-4 text-primary" />}
              {title}
            </CardTitle>
            {description && <CardDescription className="mt-0.5">{description}</CardDescription>}
          </div>
          {action}
        </div>
      </CardHeader>
      <Separator />
      <CardContent className="p-0">{children}</CardContent>
    </Card>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// TAB COMPONENTS
// ═══════════════════════════════════════════════════════════════════════════════

// ── Tri de tableau (partagé) ────────────────────────────────────────────────
type TableSort = { col: string; dir: "asc" | "desc" }
function nextSort(cur: TableSort | null, col: string): TableSort | null {
  if (!cur || cur.col !== col) return { col, dir: "asc" }
  if (cur.dir === "asc") return { col, dir: "desc" }
  return null
}
function SortHead({
  label, col, sort, setter, align = "left",
}: {
  label: string
  col: string
  sort: TableSort | null
  setter: (s: TableSort | null) => void
  align?: "left" | "right"
}) {
  const active = sort?.col === col
  return (
    <TableHead className={cn("font-semibold", align === "right" && "text-right")}>
      <button
        type="button"
        onClick={() => setter(nextSort(sort, col))}
        className={cn(
          "inline-flex items-center gap-1 select-none hover:text-foreground",
          align === "right" && "flex-row-reverse",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {label}
        {active ? (
          sort?.dir === "asc" ? <ArrowUpIcon className="h-3.5 w-3.5" /> : <ArrowDownIcon className="h-3.5 w-3.5" />
        ) : (
          <ChevronsUpDownIcon className="h-3.5 w-3.5 opacity-40" />
        )}
      </button>
    </TableHead>
  )
}

interface ReferentielTabProps {
  loading: boolean
  rubrics: Rubric[]
  subjects: Subject[]
  expandedSubjects: Set<string>
  onCreateRubric: () => void
  onEditRubric: (r: Rubric) => void
  onCreateSubject: () => void
  onEditSubject: (s: Subject) => void
  onCreateSection: (id: string) => void
  onEditSection: (parentId: string, section: Section) => void
  onDeleteSection: (section: Section) => void
  onToggleExpand: (id: string) => void
  onOpenImport: () => void
}

function ReferentielTab({
  loading, rubrics, subjects, expandedSubjects,
  onCreateRubric, onEditRubric, onCreateSubject, onEditSubject,
  onCreateSection, onEditSection, onDeleteSection,
  onToggleExpand, onOpenImport,
}: ReferentielTabProps) {
  const [sort, setSort] = useState<TableSort | null>(null)
  const [page, setPage] = useState(1)
  // Changer le tri reordonne tout : rester page 4 ferait reprendre la lecture
  // au milieu d'un classement qu'on vient de demander.
  const handleSort = (next: TableSort | null) => { setSort(next); setPage(1) }
  const sortedSubjects = useMemo(() => {
    if (!sort) return subjects
    const val = (s: Subject) => {
      if (sort.col === "code") return s.code
      if (sort.col === "niveau") return s.classTypeName || "￿" // "tous niveaux" en dernier
      if (sort.col === "rubrique") return s.rubric?.code ?? "￿"
      if (sort.col === "maxScore") return s.maxScore
      return s.name
    }
    return [...subjects].sort((a, b) => {
      const av = val(a), bv = val(b)
      const r =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), "fr", { numeric: true })
      return sort.dir === "asc" ? r : -r
    })
  }, [subjects, sort])

  // Pagination du referentiel : 162 matieres empilees faisaient 8708 px, soit
  // pres de dix ecrans de defilement pour retrouver une ligne et corriger un
  // bareme. La page effective est bornee ici plutot que corrigee apres coup :
  // un tri qui reduit la liste ne peut pas laisser l'affichage sur une page
  // vide.
  const SUBJECTS_PER_PAGE = 25
  const pageCount = Math.max(1, Math.ceil(sortedSubjects.length / SUBJECTS_PER_PAGE))
  const currentPage = Math.min(page, pageCount)
  const rangeStart = (currentPage - 1) * SUBJECTS_PER_PAGE
  const pagedSubjects = sortedSubjects.slice(rangeStart, rangeStart + SUBJECTS_PER_PAGE)

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3">
        <div className="flex items-start gap-2">
          <UploadCloudIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
          <div>
            <p className="text-sm font-medium text-foreground">Import en masse (CSV)</p>
            <p className="text-xs text-muted-foreground">
              Rubriques, matières et sous-matières en un seul fichier. Idempotent — les entrées existantes ne sont pas dupliquées.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={onOpenImport} className="">
          <UploadCloudIcon className="mr-2 h-4 w-4" />
          Importer CSV
        </Button>
      </div>

      <SectionCard
        icon={LayersIcon}
        title={`Rubriques (${rubrics.length})`}
        description="Formule BR-001 : R1 × 70% + R2 × 25% + R3 × 5%"
        action={
          <Button
            size="sm"
            onClick={onCreateRubric}
            disabled={rubrics.length >= 3}
            title={rubrics.length >= 3 ? "Maximum 3 rubriques" : undefined}
            className=""
          >
            <PlusIcon className="mr-2 h-4 w-4" />
            Nouvelle rubrique
          </Button>
        }
      >
        {rubrics.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-muted-foreground">
            Aucune rubrique — créez R1, R2 et R3 pour commencer.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-6 font-semibold">Code</TableHead>
                <TableHead className="font-semibold">Nom</TableHead>
                <TableHead className="font-semibold">Description</TableHead>
                <TableHead className="font-semibold">Poids BR-001</TableHead>
                <TableHead className="pr-6 text-right font-semibold">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rubrics.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="pl-6">
                    <Badge variant="outline" className={cn("font-bold", rubricBadgeClasses(r.code))}>{r.code}</Badge>
                  </TableCell>
                  <TableCell className="font-medium text-foreground">{r.name}</TableCell>
                  <TableCell className="text-muted-foreground">{r.description || "—"}</TableCell>
                  <TableCell className="font-semibold tabular-nums">{rubricWeight(r.code)}</TableCell>
                  <TableCell className="pr-6 text-right">
                    <Button variant="ghost" size="sm" onClick={() => onEditRubric(r)}>
                      <PencilIcon className="mr-1 h-3.5 w-3.5" />
                      Modifier
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>

      <SectionCard
        icon={BookOpenIcon}
        title={`Matières (${subjects.length})`}
        description="Référentiel global — assignées aux classes dans la configuration de l'année"
        action={
          <Button
            size="sm"
            onClick={onCreateSubject}
            disabled={rubrics.length === 0}
            title={rubrics.length === 0 ? "Créez d'abord les rubriques" : undefined}
            className=""
          >
            <PlusIcon className="mr-2 h-4 w-4" />
            Nouvelle matière
          </Button>
        }
      >
        {subjects.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-muted-foreground">
            {rubrics.length === 0 ? "Créez d'abord les rubriques (R1, R2, R3)." : "Aucune matière — créez la première."}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[40px] pl-6"></TableHead>
                <SortHead label="Code" col="code" sort={sort} setter={handleSort} />
                <SortHead label="Nom" col="nom" sort={sort} setter={handleSort} />
                <SortHead label="Niveau" col="niveau" sort={sort} setter={handleSort} />
                <SortHead label="Rubrique" col="rubrique" sort={sort} setter={handleSort} />
                <SortHead label="Note max" col="maxScore" sort={sort} setter={handleSort} align="right" />
                <TableHead className="pr-6 text-right font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedSubjects.map((subject) => {
                const isExpanded = expandedSubjects.has(subject.id)
                return (
                  <React.Fragment key={subject.id}>
                    <TableRow>
                      <TableCell className="pl-6">
                        {subject.hasSections && (
                          <button
                            type="button"
                            onClick={() => onToggleExpand(subject.id)}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            {isExpanded ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronRightIcon className="h-4 w-4" />}
                          </button>
                        )}
                      </TableCell>
                      <TableCell>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                          {subject.code}
                        </code>
                      </TableCell>
                      <TableCell className="font-medium text-foreground">{subject.name}</TableCell>
                      <TableCell>
                        {subject.classTypeName ? (
                          <Badge variant="outline" className="border-info-border bg-info-soft text-info-ink font-medium">
                            {subject.classTypeName}
                          </Badge>
                        ) : (
                          <span className="text-xs italic text-muted-foreground">tous niveaux</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {subject.rubric ? (
                          <Badge variant="outline" className={cn("font-bold", rubricBadgeClasses(subject.rubric.code))}>
                            {subject.rubric.code}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{subject.maxScore}</TableCell>
                      <TableCell className="pr-6 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => onCreateSection(subject.id)}>
                            <PlusIcon className="mr-1 h-3.5 w-3.5" />
                            Section
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => onEditSubject(subject)}>
                            <PencilIcon className="mr-1 h-3.5 w-3.5" />
                            Modifier
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    {isExpanded &&
                      subject.sections?.map((section) => {
                        const cycles = getSectionCycles(section.id)
                        const secMax = parseDecimal(section.maxScore) ?? 0
                        return (
                          <TableRow key={section.id} className="bg-muted/30">
                            <TableCell></TableCell>
                            <TableCell className="pl-6">
                              <code className="font-mono text-2xs text-muted-foreground">
                                <span className="text-muted-foreground/60">└ </span>
                                {section.code}
                              </code>
                            </TableCell>
                            <TableCell className="text-sm">
                              <span className="inline-flex items-center gap-2">
                                {section.name}
                                {section.isExam && (
                                  <span className="rounded border border-info-border bg-info-soft px-1.5 py-0.5 text-2xs font-semibold uppercase text-info-ink">
                                    examen
                                  </span>
                                )}
                              </span>
                            </TableCell>
                            <TableCell></TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {cycles.length > 0 ? (
                                  cycles.map((cyc) => (
                                    <Badge
                                      key={cyc}
                                      variant="outline"
                                      className="border-info-border bg-info-soft text-3xs text-info-ink"
                                    >
                                      {cyc}
                                    </Badge>
                                  ))
                                ) : (
                                  <span className="text-xs text-muted-foreground">Tous les cycles</span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                              {secMax}
                            </TableCell>
                            <TableCell className="pr-6 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => onEditSection(subject.id, section)}
                                  title="Modifier la sous-matière"
                                >
                                  <PencilIcon className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => onDeleteSection(section)}
                                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  title="Supprimer la sous-matière"
                                >
                                  <Trash2Icon className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                  </React.Fragment>
                )
              })}
            </TableBody>
          </Table>
        )}
        <Pagination
          page={currentPage}
          pageCount={pageCount}
          onPageChange={setPage}
          rangeStart={rangeStart + 1}
          rangeEnd={rangeStart + pagedSubjects.length}
          total={sortedSubjects.length}
          label="Pagination du référentiel des matières"
          unit="matières"
        />
      </SectionCard>
    </div>
  )
}

function ClassesTab({
  loading, classTypes, classes, initializing, onInitialize, onEditClass,
}: {
  loading: boolean
  classTypes: ClassType[]
  classes: Class[]
  initializing: boolean
  onInitialize: () => void
  onEditClass: (c: Class) => void
}) {
  if (loading) return <Skeleton className="h-64 w-full rounded-xl" />

  const configuredLevelCount = classTypes.filter((ct) =>
    classes.some((c) => c.classTypeId === ct.id)
  ).length
  const totalLevelCount = classTypes.length || 13

  return (
    <SectionCard
      icon={SchoolBuildingIcon}
      title={`Niveaux configurés (${configuredLevelCount} / ${totalLevelCount})`}
      description={`Référentiel permanent — ${classes.length} classe(s) configurée(s)`}
      action={
        classTypes.length === 0 ? (
          <Button
            size="sm"
            onClick={onInitialize}
            disabled={initializing}
            className=""
          >
            <ZapIcon className="mr-2 h-4 w-4" />
            {initializing ? "Initialisation..." : "Initialiser niveaux & classes"}
          </Button>
        ) : (
          <div className="flex items-center gap-1.5 text-sm font-medium text-success-ink">
            <CheckCircle2Icon className="h-4 w-4" />
            Classes initialisées
          </div>
        )
      }
    >
      {classTypes.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-12 text-center">
          <p className="text-sm font-semibold text-foreground">Aucun niveau configuré</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Cliquez sur &quot;Initialiser niveaux &amp; classes&quot; pour créer les 13 niveaux MENFP.
          </p>
          <Button
            onClick={onInitialize}
            disabled={initializing}
            className="mt-4 "
          >
            <ZapIcon className="mr-2 h-4 w-4" />
            {initializing ? "Initialisation en cours..." : "Initialiser niveaux & classes"}
          </Button>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-6 font-semibold">Niveau</TableHead>
              <TableHead className="font-semibold">Type</TableHead>
              <TableHead className="text-right font-semibold">Max élèves</TableHead>
              <TableHead className="text-center font-semibold">Statut</TableHead>
              <TableHead className="pr-6 text-right font-semibold">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {classTypes.map((ct) => {
              const cls = classes.find((c) => c.classTypeId === ct.id)
              return (
                <TableRow key={ct.id}>
                  <TableCell className="pl-6 font-medium text-foreground">{ct.name}</TableCell>
                  <TableCell>
                    {ct.isTerminal ? (
                      <Badge variant="outline" className="border-warning-border bg-warning-soft text-warning-ink">
                        Examen
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-border bg-muted text-foreground">
                        Standard
                      </Badge>
                    )}
                    {ct.hasTrack && (
                      <Badge variant="outline" className="ml-1.5 border-border bg-muted text-foreground">
                        Filière
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right text-sm tabular-nums text-muted-foreground">
                    {cls?.maxStudents ?? "—"}
                  </TableCell>
                  <TableCell className="text-center">
                    {cls ? (
                      <Badge className="border-success-border bg-success-soft text-success-ink hover:bg-success-soft">
                        Créée
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-warning-border bg-warning-soft text-warning-ink">
                        En attente
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    {cls ? (
                      <Button variant="ghost" size="sm" onClick={() => onEditClass(cls)}>
                        <PencilIcon className="mr-1 h-3.5 w-3.5" />
                        Modifier
                      </Button>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  )
}

function AttitudesTab({
  loading, attitudes, currentYearId,
  onCreateAttitude, onEditAttitude, onDeleteAttitude,
}: {
  loading: boolean
  attitudes: Attitude[]
  currentYearId: string | null
  onCreateAttitude: () => void
  onEditAttitude: (a: Attitude) => void
  onDeleteAttitude: (a: Attitude) => void
}) {
  if (loading) return <Skeleton className="h-64 w-full rounded-xl" />

  return (
    <SectionCard
      icon={SmileIcon}
      title={`Attitudes (${attitudes.length})`}
      description="Caractéristiques de comportement — Oui / Non par élève"
      action={
        <Button
          size="sm"
          onClick={onCreateAttitude}
          disabled={!currentYearId}
          title={!currentYearId ? "Aucune année active" : undefined}
          className=""
        >
          <PlusIcon className="mr-2 h-4 w-4" />
          Nouvelle attitude
        </Button>
      }
    >
      {!currentYearId ? (
        <div className="px-6 py-10 text-center text-sm text-warning-ink">
          Aucune année scolaire active. Activez une année dans la configuration.
        </div>
      ) : attitudes.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-12 text-center">
          <p className="text-sm font-semibold text-foreground">Aucune attitude configurée</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Exemples : Respectueux(se), Ponctuel(le), Attentif(ve)
          </p>
          <Button
            onClick={onCreateAttitude}
            className="mt-4 "
          >
            <PlusIcon className="mr-2 h-4 w-4" />
            Créer la première attitude
          </Button>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-[60px] pl-6 font-semibold">#</TableHead>
              <TableHead className="font-semibold">Libellé</TableHead>
              <TableHead className="pr-6 text-right font-semibold">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {attitudes.map((att, i) => (
              <TableRow key={att.id}>
                <TableCell className="pl-6 text-sm tabular-nums text-muted-foreground">{i + 1}</TableCell>
                <TableCell className="font-medium text-foreground">{att.label}</TableCell>
                <TableCell className="pr-6 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => onEditAttitude(att)}>
                      <PencilIcon className="mr-1 h-3.5 w-3.5" />
                      Modifier
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDeleteAttitude(att)}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2Icon className="mr-1 h-3.5 w-3.5" />
                      Supprimer
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════════════════════════════════

function RubricModal({ open, onOpenChange, form, onChange, editing, submitting, onSave }: {
  open: boolean; onOpenChange: (v: boolean) => void
  form: RubricForm; onChange: (f: RubricForm) => void
  editing: Rubric | null; submitting: boolean; onSave: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier la rubrique" : "Nouvelle rubrique"}</DialogTitle>
          <DialogDescription>
            Les rubriques permettent de pondérer les matières (BR-001 : R1 × 70% + R2 × 25% + R3 × 5%).
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="rubric-code">
              Code <span className="text-destructive">*</span>{" "}
              <span className="text-muted-foreground">(ex: R1)</span>
            </Label>
            <Input
              id="rubric-code"
              value={form.code}
              onChange={(e) => onChange({ ...form, code: e.target.value.toUpperCase() })}
              disabled={!!editing}
              placeholder="R1"
              maxLength={10}
            />
            {editing && <p className="text-2xs text-muted-foreground">Le code ne peut pas être modifié</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="rubric-name">
              Nom <span className="text-destructive">*</span>
            </Label>
            <Input
              id="rubric-name"
              value={form.name}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              placeholder="Ex: Évaluation continue"
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="rubric-description">Description</Label>
            <Input
              id="rubric-description"
              value={form.description}
              onChange={(e) => onChange({ ...form, description: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button
            onClick={onSave}
            disabled={submitting || !form.name || !form.code}
            className=""
          >
            {submitting ? "En cours..." : editing ? "Enregistrer" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SubjectModal({ open, onOpenChange, form, onChange, onNameChange, rubrics, classTypes, editing, submitting, onSave }: {
  open: boolean; onOpenChange: (v: boolean) => void
  form: SubjectForm; onChange: (f: SubjectForm) => void
  onNameChange: (name: string) => void
  rubrics: Rubric[]; classTypes: ClassType[]
  editing: Subject | null; submitting: boolean; onSave: () => void
}) {
  const sortedClassTypes = [...classTypes].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier la matière" : "Nouvelle matière"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Le code est immuable après création."
              : "Le code est généré automatiquement depuis le nom et ne pourra plus être modifié."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="subj-name">
              Nom <span className="text-destructive">*</span>
            </Label>
            <Input
              id="subj-name"
              value={form.name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Ex: Mathématiques"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subj-code">Code</Label>
            <Input
              id="subj-code"
              value={form.code}
              readOnly={!editing}
              disabled={!editing}
              onChange={(e) => editing && onChange({ ...form, code: e.target.value.toUpperCase() })}
            />
            {!editing && <p className="text-2xs text-muted-foreground">Généré automatiquement</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="subj-rubric">
              Rubrique <span className="text-destructive">*</span>
            </Label>
            <Select value={form.rubricId} onValueChange={(v) => onChange({ ...form, rubricId: v })}>
              <SelectTrigger id="subj-rubric">
                <SelectValue placeholder="Sélectionner une rubrique" />
              </SelectTrigger>
              <SelectContent>
                {/* Pas d'entree « Aucune » : une matiere sans rubrique ne
                    tombe dans aucun des trois seaux 70/25/5 et disparait de la
                    moyenne imprimee, sans erreur ni alerte. CLAUDE.md : « Chaque
                    matiere est rattachee a une rubrique R1, R2 ou R3. » */}
                {rubrics.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.code} — {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="subj-classtype">
              Niveau <span className="text-destructive">*</span>
            </Label>
            <Select value={form.classTypeId} onValueChange={(v) => onChange({ ...form, classTypeId: v })}>
              <SelectTrigger id="subj-classtype">
                <SelectValue placeholder="Sélectionner un niveau" />
              </SelectTrigger>
              <SelectContent>
                {sortedClassTypes.map((ct) => (
                  <SelectItem key={ct.id} value={ct.id}>
                    {ct.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-2xs text-muted-foreground">
              La matière n&apos;apparaîtra que pour les classes de ce niveau dans la configuration de l&apos;année.
            </p>
          </div>
          {/* Coefficient masqué : non utilisé pour le moment — la valeur
              existante (ou 1 par défaut) est conservée à l'enregistrement. */}
          <div className="space-y-2">
            <Label htmlFor="subj-max">Note max</Label>
            <Input
              id="subj-max"
              type="number"
              min="0"
              step="0.01"
              value={form.maxScore}
              onChange={(e) => onChange({ ...form, maxScore: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-3 rounded-md border bg-muted/30 px-3 py-2 sm:col-span-2">
            <Switch
              id="subj-sections"
              checked={form.hasSections}
              onCheckedChange={(v) => onChange({ ...form, hasSections: v })}
            />
            <Label htmlFor="subj-sections" className="cursor-pointer text-sm">
              Cette matière a des sous-matières (sections)
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button
            onClick={onSave}
            disabled={
              submitting ||
              !form.name ||
              !form.code ||
              !form.rubricId ||
              form.rubricId === NONE_RUBRIC ||
              !form.classTypeId ||
              form.classTypeId === NONE_CLASSTYPE
            }
            className=""
          >
            {submitting ? "En cours..." : editing ? "Enregistrer" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SectionModal({ open, onOpenChange, form, onChange, onNameChange, onToggleCycle, submitting, onSave, editing, annees }: {
  open: boolean; onOpenChange: (v: boolean) => void
  form: SectionForm; onChange: (f: SectionForm) => void
  onNameChange: (name: string) => void; onToggleCycle: (key: string, checked: boolean) => void
  submitting: boolean; onSave: () => void
  editing: Section | null
  annees: AnneeScolaire[] | null
}) {
  const refusPeriode = annees ? validerPeriode(form.validFrom, form.validUntil, annees) : null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier la sous-matière" : "Nouvelle sous-matière"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Le code est immuable. Le nom, la note max, la période de vigueur et les cycles peuvent être modifiés."
              : "Une sous-matière permet de découper une matière (ex: Algèbre / Géométrie / Analyse)."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sec-name">
                Nom <span className="text-destructive">*</span>
              </Label>
              <Input
                id="sec-name"
                value={form.name}
                onChange={(e) => editing ? onChange({ ...form, name: e.target.value }) : onNameChange(e.target.value)}
                placeholder="Ex: Algèbre"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sec-code">Code</Label>
              <Input id="sec-code" value={form.code} readOnly disabled />
              <p className="text-2xs text-muted-foreground">{editing ? "Immuable" : "Généré automatiquement"}</p>
            </div>
            {editing && (
              <div className="space-y-1 sm:col-span-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5">
                  <Checkbox
                    id="sec-exam"
                    checked={form.isExam}
                    onCheckedChange={(v) => onChange({ ...form, isExam: v === true })}
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-medium">Sous-matière d&apos;examen</span>
                    <span className="block text-2xs text-muted-foreground">
                      Retenue seule à l&apos;étape d&apos;examen blanc des classes d&apos;examen, écartée des étapes
                      ordinaires (RS-03). Vaut pour toutes les années de ce niveau.
                    </span>
                  </span>
                </label>
              </div>
            )}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="sec-max">Note max</Label>
              <Input
                id="sec-max"
                type="number"
                min="0"
                step="0.01"
                value={form.maxScore}
                onChange={(e) => onChange({ ...form, maxScore: e.target.value })}
              />
            </div>
          </div>

          {/* Période de vigueur (SPEC-VALIDITE-SOUS-MATIERES, D-O5) */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">
              Période de vigueur{" "}
              <span className="text-xs font-normal text-muted-foreground">
                — Années scolaires où cette sous-matière est enseignée
              </span>
            </Label>
            {editing && annees && (
              <p className="text-xs text-muted-foreground">
                Période actuelle : {libellePeriodeActuelle(editing, annees)}.
              </p>
            )}
            {annees ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="sec-valid-from">En vigueur à partir de</Label>
                  <Select value={form.validFrom} onValueChange={(v) => onChange({ ...form, validFrom: v })}>
                    <SelectTrigger id="sec-valid-from">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SANS_LIMITE}>Sans limite</SelectItem>
                      {annees.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.libelle}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sec-valid-until">Jusqu&apos;à</Label>
                  <Select value={form.validUntil} onValueChange={(v) => onChange({ ...form, validUntil: v })}>
                    <SelectTrigger id="sec-valid-until">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={SANS_LIMITE}>Sans limite</SelectItem>
                      {annees.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.libelle}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : (
              <p className="text-2xs text-warning-ink">
                Années scolaires indisponibles : la période de vigueur ne peut pas être modifiée pour
                l&apos;instant ; elle reste inchangée.
              </p>
            )}
            {refusPeriode && (
              <p className="text-2xs text-destructive" role="alert">{refusPeriode}</p>
            )}
            <p className="text-2xs text-muted-foreground">
              Hors de cette période, la sous-matière n&apos;apparaît ni à la saisie, ni au calcul, ni au bulletin.
              Ses notes ne sont jamais supprimées.
            </p>
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium">
              Cycles applicables{" "}
              <span className="text-xs font-normal text-muted-foreground">
                — Dans quels cycles cette sous-matière est enseignée ?
              </span>
            </Label>
            <div className="overflow-hidden rounded-md border">
              {CYCLES_MENFP.map((cycle, i) => {
                const isChecked = form.cycles.includes(cycle.key)
                return (
                  <label
                    key={cycle.key}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors",
                      i > 0 && "border-t",
                      isChecked ? "bg-primary/5" : "hover:bg-muted/30"
                    )}
                  >
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(v) => onToggleCycle(cycle.key, v === true)}
                    />
                    <div className="flex-1">
                      <span className="text-sm font-semibold text-foreground">{cycle.label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{cycle.description}</span>
                    </div>
                  </label>
                )
              })}
            </div>
            {form.cycles.length === 0 && (
              <p className="text-2xs text-warning-ink">
                Aucun cycle sélectionné — la sous-matière s&apos;appliquera à toutes les classes.
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button
            onClick={onSave}
            disabled={submitting || !form.name || !form.code || !!refusPeriode}
            className=""
          >
            {submitting ? "En cours..." : editing ? "Enregistrer" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AttitudeModal({ open, onOpenChange, label, onLabelChange, editing, submitting, onSave }: {
  open: boolean; onOpenChange: (v: boolean) => void
  label: string; onLabelChange: (v: string) => void
  editing: Attitude | null; submitting: boolean; onSave: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier l'attitude" : "Nouvelle attitude"}</DialogTitle>
          <DialogDescription>
            L&apos;attitude sera évaluée Oui / Non pour chaque élève dans le bulletin.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="att-label">
              Libellé <span className="text-destructive">*</span>
            </Label>
            <Input
              id="att-label"
              value={label}
              onChange={(e) => onLabelChange(e.target.value)}
              placeholder="Ex: Respectueux(se), Ponctuel(le)..."
              onKeyDown={(e) => e.key === "Enter" && onSave()}
              autoFocus
            />
          </div>
          <div className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Exemples :</span>{" "}
            Respectueux(se) · Ponctuel(le) · Attentif(ve) · Travailleur(se) · Perturbateur(trice)
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button
            onClick={onSave}
            disabled={submitting || !label.trim()}
            className=""
          >
            {submitting ? "En cours..." : editing ? "Enregistrer" : "Créer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ClassModal({ open, onOpenChange, form, onChange, editing, submitting, onSave }: {
  open: boolean; onOpenChange: (v: boolean) => void
  form: ClassForm; onChange: (f: ClassForm) => void
  editing: Class | null; submitting: boolean; onSave: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Modifier la classe</DialogTitle>
          <DialogDescription>Ajustez la capacité d&apos;accueil de la classe et la nature de son niveau.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border bg-muted/30 px-3 py-2">
            <p className="text-2xs uppercase tracking-wide text-muted-foreground">Classe</p>
            <p className="text-base font-semibold text-foreground">{editing?.classType?.name} — Salle A</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="class-max">Max élèves</Label>
            <Input
              id="class-max"
              type="number"
              min="1"
              value={form.maxStudents}
              onChange={(e) => onChange({ ...form, maxStudents: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              Niveau {editing?.classType?.name}
              <span className="ml-1 font-normal text-muted-foreground">— s&apos;applique à toutes ses salles</span>
            </p>
            <div className="flex items-center gap-3 rounded-md border bg-muted/30 px-3 py-2">
              <Switch
                id="level-exam"
                checked={form.isTerminal}
                onCheckedChange={(v) => onChange({ ...form, isTerminal: v })}
              />
              <Label htmlFor="level-exam" className="cursor-pointer text-sm">
                Classe d&apos;examen <span className="text-muted-foreground">(examen blanc, bulletin d&apos;examen)</span>
              </Label>
            </div>
            <div className="flex items-center gap-3 rounded-md border bg-muted/30 px-3 py-2">
              <Switch
                id="level-track"
                checked={form.hasTrack}
                onCheckedChange={(v) => onChange({ ...form, hasTrack: v })}
              />
              <Label htmlFor="level-track" className="cursor-pointer text-sm">
                Niveau à filière <span className="text-muted-foreground">(filière obligatoire à l&apos;inscription)</span>
              </Label>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button
            onClick={onSave}
            disabled={submitting}
            className=""
          >
            {submitting ? "En cours..." : "Enregistrer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// PAGE
// ═══════════════════════════════════════════════════════════════════════════════

export default function SchoolSettingsPage() {
  const s = useSchoolSettings()
  const { activeYear, loading: yearLoading } = useAcademicYearContext()
  const [catalogImportOpen, setCatalogImportOpen] = useState(false)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="heading-1 text-foreground">Établissement</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Paramètres et référentiel de votre établissement
        </p>
      </div>

      <Tabs value={s.activeTab} onValueChange={s.setActiveTab} className="space-y-6">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-muted/40 p-1">
          {Object.entries(TAB_LABELS).map(([value, label]) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <CPMSLSchoolInfoForm
            schoolInfo={s.schoolInfo}
            onSave={s.handleSaveSchoolInfo}
            loading={s.loadingSchoolInfo}
          />
        </TabsContent>

        <TabsContent value="calendar" className="space-y-6">
          <CPMSLCalendarManagement
            annee={activeYear}
            lecture={activeYear ? s.lectureCalendrier : yearLoading ? "chargement" : "lu"}
            onRelire={() => { if (activeYear) void s.loadCalendar(activeYear.id) }}
            holidays={s.holidays}
            events={s.events}
            onAddHoliday={s.handleAddHoliday}
            onEditHoliday={s.handleEditHoliday}
            onDeleteHoliday={s.handleDeleteHoliday}
            onAddEvent={s.handleAddEvent}
            onEditEvent={s.handleEditEvent}
            onDeleteEvent={s.handleDeleteEvent}
          />
        </TabsContent>

        <TabsContent value="referentiel" className="space-y-6">
          <ReferentielTab
            loading={s.loadingRef}
            rubrics={s.rubrics}
            subjects={s.subjects}
            expandedSubjects={s.expandedSubjects}
            onCreateRubric={s.openCreateRubric}
            onEditRubric={s.openEditRubric}
            onCreateSubject={s.openCreateSubject}
            onEditSubject={s.openEditSubject}
            onCreateSection={s.openCreateSection}
            onEditSection={s.openEditSection}
            onDeleteSection={s.setDeletingSection}
            onToggleExpand={s.toggleExpand}
            onOpenImport={() => setCatalogImportOpen(true)}
          />
        </TabsContent>

        <TabsContent value="classes" className="space-y-6">
          <ClassesTab
            loading={s.loadingClasses}
            classTypes={s.classTypes}
            classes={s.classes}
            initializing={s.initializing}
            onInitialize={s.handleInitializeClasses}
            onEditClass={s.openEditClass}
          />
        </TabsContent>

        <TabsContent value="filieres" className="space-y-6">
          <FilieresTab />
        </TabsContent>

        <TabsContent value="attitudes" className="space-y-6">
          <AttitudesTab
            loading={s.loadingAttitudes}
            attitudes={s.attitudes}
            currentYearId={s.currentYearId}
            onCreateAttitude={s.openCreateAttitude}
            onEditAttitude={s.openEditAttitude}
            onDeleteAttitude={s.setDeleteAttitudeTarget}
          />
        </TabsContent>
      </Tabs>

      <CatalogImportModal
        open={catalogImportOpen}
        onOpenChange={setCatalogImportOpen}
        onSuccess={() => { s.loadReferentiel() }}
      />

      <RubricModal
        open={s.rubricModal}
        onOpenChange={s.setRubricModal}
        form={s.rubricForm}
        onChange={s.setRubricForm}
        editing={s.editingRubric}
        submitting={s.submitting}
        onSave={s.handleSaveRubric}
      />
      <SubjectModal
        open={s.subjectModal}
        onOpenChange={s.setSubjectModal}
        form={s.subjectForm}
        onChange={s.setSubjectForm}
        onNameChange={s.handleSubjectNameChange}
        rubrics={s.rubrics}
        classTypes={s.classTypes}
        editing={s.editingSubject}
        submitting={s.submitting}
        onSave={s.handleSaveSubject}
      />
      <SectionModal
        open={s.sectionModal}
        onOpenChange={s.setSectionModal}
        form={s.sectionForm}
        onChange={s.setSectionForm}
        onNameChange={s.handleSectionNameChange}
        onToggleCycle={s.toggleSectionCycle}
        submitting={s.submitting}
        onSave={s.handleSaveSection}
        editing={s.editingSection}
        annees={s.annees}
      />
      {s.examMarkerDialog}

      {/* Delete confirmation for sub-subjects */}
      <AlertDialog open={!!s.deletingSection} onOpenChange={(o) => !o && s.setDeletingSection(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {s.deletingSection?.name} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette sous-matière sera retirée définitivement. Si des notes y sont déjà
              rattachées, la suppression sera refusée.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={s.submitting}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={s.handleDeleteSection}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AttitudeModal
        open={s.attitudeModal}
        onOpenChange={s.setAttitudeModal}
        label={s.attitudeLabel}
        onLabelChange={s.setAttitudeLabel}
        editing={s.editingAttitude}
        submitting={s.submitting}
        onSave={s.handleSaveAttitude}
      />
      <ClassModal
        open={s.classModal}
        onOpenChange={s.setClassModal}
        form={s.classForm}
        onChange={s.setClassForm}
        editing={s.editingClass}
        submitting={s.submitting}
        onSave={s.handleSaveClass}
      />

      <AlertDialog
        open={!!s.deleteAttitudeTarget}
        onOpenChange={(o) => !o && s.setDeleteAttitudeTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette attitude ?</AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;attitude <span className="font-medium text-foreground">{s.deleteAttitudeTarget?.label}</span>{" "}
              sera retirée des évaluations à venir. Les évaluations déjà saisies ne seront pas affectées.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={s.confirmDeleteAttitude}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
