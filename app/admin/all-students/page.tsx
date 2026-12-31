"use client"

import { clientFetch as apiFetch } from '@/lib/client-fetch'
import { useEffect, useState, useMemo, useCallback } from "react"
import { useToast } from "@/components/ui/use-toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { LeftBadge } from "@/components/school/left-badge"
import {
  DEFAULT_PRESENCE_FILTER,
  PRESENCE_FILTERS,
  matchesPresence,
  type PresenceFilter,
} from "@/lib/departures/presence"
import Link from "next/link"
import {
  PlusIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
  BadgeAlertIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  MoreHorizontalIcon,
  PencilIcon,
  FileTextIcon,
  CameraIcon,
  SettingsIcon,
  UploadCloudIcon,
  Trash2Icon,
  KeyRoundIcon,
} from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { ArchivedYearBanner } from "@/components/school/archived-year-banner"
import { StudentEnrollForm } from "@/components/school/students/student-enroll-form"
import { EditStudentModal } from "@/components/school/edit-student-modal"
import { enregistrerProfil, lireProfilEleve } from "@/lib/api/students"
import type { CorpsModificationProfil, ProfilEdition } from "@/lib/students/profil"
import { PromotionPhotoModal } from "@/components/school/promotion-photo-modal"
import { lireRenouvellements, type Renouvellements } from "@/lib/photos/lecture"
import {
  correspondAuFiltre,
  optionsFiltrePhoto,
  texteBadgeRenouvellement,
  type FiltrePhoto,
} from "@/lib/photos/renouvellement"
import { normalizeUploadUrl } from "@/lib/upload-url"
import { StatCard } from "@/components/school/stat-card"
import { type AcademicYear } from "@/lib/api/dashboard"
import { useAcademicYearContext } from "@/lib/contexts/academic-year-context"
import { cn } from "@/lib/utils"
import { estArchivee } from "@/lib/academic-years/status"
import { libelleClasseSalle } from "@/lib/classes/labels"
import { isNisuValid, NISU_RULE_LABEL } from "@/lib/nisu"
import { deleteFailures, type DeleteFailure } from "@/lib/students/delete-report"
import { toMessage } from "@/lib/errors"

// ── Types locaux ──────────────────────────────────────────────────────────────

type EnrollmentStatus = 'ACTIVE' | 'TRANSFERRED' | 'DROPPED' | 'GRADUATED'

interface StudentRow {
  studentId:     string
  userId?:       string
  studentCode:   string
  nisu:          string
  firstname:     string
  lastname:      string
  profilePhoto?: string
  /** Photo de l'année active (année courante). */
  promotionPhotoUrl?: string | null
  /**
   * L'élève a une inscription dans l'année active, quel que soit son statut :
   * condition de « Ajouter la photo » (le serveur refuse sinon,
   * PHOTO_ANNEE_SANS_INSCRIPTION).
   */
  inscritAnneeActive?: boolean
  // Latest enrollment (any year) — may be absent if the student was never enrolled
  enrollmentId?:   string
  classSessionId?: string
  // Forme fusionnee (« 2ème AF A ») : CLE DE TRI uniquement, jamais affichee.
  // Les deux champs lus a l'ecran sont `classTypeName` et `salleLabel`.
  className?:      string
  classTypeName?:  string         // la CLASSE, ex. « 2ème AF »
  salleLabel?:     string         // la SALLE, ex. « A » — jamais une filiere
  yearString?:     string
  yearId?:         string
  status?:         EnrollmentStatus
  /** Départ de la dernière inscription (D-22). */
  leftAt?:         string | null
  enrollmentDate?: string
  /**
   * Plusieurs inscriptions non transferees sur la meme annee scolaire. Le
   * departage ci-dessous n'est alors pas fiable : on affiche le conflit au lieu
   * de choisir en silence.
   */
  conflitInscriptions?: string
  registrationDate?: string       // student creation date (Student.registrationDate)
  address?:      string
  motherName?:   string
  fatherName?:   string
  phone1?:       string
  phone2?:       string
  parentsEmail?: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

type PromotionPhotoListItem = {
  studentId?: string
  academicYearId?: string
  photoUrl?: string
}

function normalizePromotionPhotos(value: unknown): PromotionPhotoListItem[] {
  const rawItems = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? ["photos", "promotionPhotos", "data", "items"]
          .map((key) => (value as Record<string, unknown>)[key])
          .find(Array.isArray) ?? []
      : []

  return rawItems.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const record = item as Record<string, unknown>
    const studentId = typeof record.studentId === "string" ? record.studentId : undefined
    const academicYearId = typeof record.academicYearId === "string" ? record.academicYearId : undefined
    const photoUrl = typeof record.photoUrl === "string" ? record.photoUrl.trim() : undefined
    return photoUrl ? [{ studentId, academicYearId, photoUrl }] : []
  })
}

function StatusBadge({ status }: { status?: EnrollmentStatus }) {
  if (!status) return <Badge variant="outline" className="border-border bg-muted text-muted-foreground">Non inscrit</Badge>
  switch (status) {
    case 'ACTIVE':
      return (
        <Badge className="border-success-border bg-success-soft text-success-ink hover:bg-success-soft">
          Actif
        </Badge>
      )
    case 'DROPPED':
      return <Badge variant="secondary">Désactivé</Badge>
    case 'TRANSFERRED':
      return (
        <Badge className="border-info-border bg-info-soft text-info-ink hover:bg-info-soft">
          Transféré
        </Badge>
      )
    case 'GRADUATED':
      return (
        <Badge className="border-success-border bg-success-soft text-success-ink hover:bg-success-soft">
          Diplômé
        </Badge>
      )
  }
}

// Hors du rendu de la page (react-hooks/static-components) : la colonne triée
// et le sens viennent en props.
function SortIcon<C extends string>({ col, sortCol, sortDir }: {
  col: C; sortCol: C | null; sortDir: 'asc' | 'desc' | null
}) {
  if (sortCol !== col) {
    return null
  }
  return sortDir === 'asc'
    ? <ArrowUpIcon className="h-3 w-3 inline ml-1" />
    : <ArrowDownIcon className="h-3 w-3 inline ml-1" />
}

// Lecture du profil complet à l'ouverture du modal (MPE-12) : la liste ne
// charge ni le courriel, ni la date de naissance, ni le sexe de chaque élève
// (ProfilEdition, lib/students/profil.ts).

// ── Page ──────────────────────────────────────────────────────────────────────

export default function StudentsManagementPage() {
  const { toast } = useToast()

  // ── État ────────────────────────────────────────────────────────────────────
  const [year, setYear]               = useState<AcademicYear | null>(null)
  const [noCurrentYear, setNoCurrentYear] = useState(false)
  const [students, setStudents]       = useState<StudentRow[]>([])
  const [loading, setLoading]         = useState(true)
  const [enrollOpen, setEnrollOpen]   = useState(false)
  // D-22 : filtre Actifs / Partis / Tous sur la dernière inscription, défaut Tous.
  const [presence, setPresence] = useState<PresenceFilter>(DEFAULT_PRESENCE_FILTER)

  // Filtres
  const [searchQuery, setSearchQuery]   = useState("")
  const [selectedClass, setSelectedClass] = useState("all")        // classe (classType name)
  const [selectedSalle, setSelectedSalle] = useState("all")        // salle (letter or track code)
  const [currentPage, setCurrentPage]   = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(15)
  const PAGE_SIZE_OPTIONS = [15, 25, 50, 100]

  // Désactivation

  // Photo de l'année active
  const [photoTarget, setPhotoTarget] = useState<StudentRow | null>(null)
  // Renouvellement des photos (R7) : undefined = lecture en cours ; null = en
  // échec ou illisible (le signal est alors indisponible, jamais un faux zéro).
  const [renouvellements, setRenouvellements] = useState<Renouvellements | null | undefined>(undefined)
  const [filtrePhoto, setFiltrePhoto] = useState<FiltrePhoto>("TOUTES")

  // Modification profil
  const [editingStudent, setEditingStudent]     = useState<StudentRow | null>(null)
  const [editSubmitting, setEditSubmitting]     = useState(false)
  const [profilEdition, setProfilEdition]       = useState<ProfilEdition | null>(null)

  // Transfert

  // Suppression (sélection multiple + confirmation par mot de passe)
  const [selectedIds, setSelectedIds]   = useState<Set<string>>(new Set())
  const [deleteOpen, setDeleteOpen]     = useState(false)
  const [deletePassword, setDeletePassword] = useState("")
  const [deleting, setDeleting]         = useState(false)
  const [deleteError, setDeleteError]   = useState<string | null>(null)
  // Échecs de la dernière suppression, élève par élève : restent affichés
  // au-dessus de la liste (un toast disparaît avant d'être lu).
  const [deleteReport, setDeleteReport] = useState<DeleteFailure[]>([])

  // Tri
  type SortCol = 'nisu' | 'name' | 'class' | 'date'
  const [sortCol, setSortCol]   = useState<SortCol | null>(null)
  const [sortDir, setSortDir]   = useState<'asc' | 'desc' | null>(null)
  const { activeYear: contextYear, loading: yearLoading } = useAcademicYearContext()

  // ── Chargement ───────────────────────────────────────────────────────────────
  // Signal de renouvellement : lu à part, jamais bloquant. Son échec laisse
  // l'écran entier utilisable.
  const chargerRenouvellements = useCallback(async () => {
    try {
      const index = lireRenouvellements(await apiFetch<unknown>("/api/promotion-photos/renouvellements", { cache: "no-store" }))
      setRenouvellements(index)
      if (!index) setFiltrePhoto("TOUTES")
    } catch (error) {
      console.error("[all-students] photo renewals load failed:", error)
      setRenouvellements(null)
      setFiltrePhoto("TOUTES")
    }
  }, [])

  const loadStudents = useCallback(async () => {
    setLoading(true)
    setNoCurrentYear(false)
    try {
      // 1. Année courante — lue dans le contexte, plus par un fetch propre à
      // cet écran. `loadStudents` est rappelée après chaque mutation d'élève
      // (lignes 470, 523, 646) : elle relisait donc l'année à chaque fois, sans
      // que l'année ait pu changer. Le contexte la donne sans requête.
      const yearData = contextYear
      setYear(yearData)
      setNoCurrentYear(!yearData)

      // La liste des salles n'est plus chargée ici : elle n'alimentait que le
      // modale de transfert, qui n'existe plus.

      // 2. Liste de tous les élèves du système (un seul appel)
      const studentsData = await apiFetch<Array<{
        id: string
        studentCode?: string
        nisu?: string
        address?: string
        motherName?: string
        fatherName?: string
        phone1?: string
        phone2?: string
        parentsEmail?: string
        registrationDate?: string
        user?: { id?: string; firstname?: string; lastname?: string; profilePhoto?: string }
      }>>("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })

      // 4. Toutes les inscriptions, toutes années confondues (pour résoudre la situation actuelle de chaque élève)
      const allEnrollments = await apiFetch<Array<{
        id: string
        studentId: string
        classSessionId: string
        enrollmentDate?: string
        status: EnrollmentStatus
        leftAt?: string | null
        classSession?: {
          id: string
          // Pas de `track` ici : une SALLE n'a pas de filiere. Le modele ne la
          // porte ni sur `Class` ni sur `ClassSession` — elle vit sur
          // l'inscription de l'eleve (`Enrollment.trackId`). Le champ etait
          // declare et lu plus bas ; le backend ne l'a jamais envoye.
          class?: {
            letter?: string
            classType?: { name?: string }
          }
          academicYear?: { id?: string; yearString?: string; name?: string; isCurrent?: boolean }
        }
      }>>("/api/enrollments")

      // 5. Photos de promotion pour l'année courante uniquement
      const photoByStudent = new Map<string, string>()
      if (yearData) {
        try {
          const photoPayload = await apiFetch<unknown>(
            `/api/promotion-photos?academicYearId=${yearData.id}&_t=${Date.now()}`,
            { cache: "no-store" }
          )
          const photos = normalizePromotionPhotos(photoPayload)
          photos.forEach((p) => {
            if (p.studentId && p.photoUrl) photoByStudent.set(p.studentId, p.photoUrl)
          })
        } catch (error) {
          console.error("[all-students] promotion photos load failed:", error)
        }
      }

      // 6. Pour chaque élève, on retient l'inscription la plus récente.
      //
      //    Les inscriptions TRANSFERRED sont d'abord ecartees : elles sont
      //    rendues caduques par un ancien transfert et n'ont pas a departager
      //    la ligne affichee. Le filtre est negatif, pas `=== 'ACTIVE'` : une
      //    inscription DROPPED ou GRADUATED reste la bonne ligne pour un eleve
      //    parti ou diplome.
      const enrollmentsRetenues = allEnrollments.filter(
        (e) => e.status !== "TRANSFERRED"
      )

      //    Le departage s'appuie sur `enrollmentDate`, une date SANS heure
      //    comparee comme du texte : deux inscriptions creees le meme jour se
      //    departagent par l'ordre d'arrivee du tableau, donc pas du tout. On
      //    releve donc les eleves qui gardent plusieurs inscriptions sur une
      //    meme annee, pour l'afficher plutot que de trancher au hasard.
      const anneesParEleve = new Map<string, Map<string, number>>()
      for (const enr of enrollmentsRetenues) {
        const annee = enr.classSession?.academicYear?.yearString
        if (!annee) continue
        if (!anneesParEleve.has(enr.studentId)) anneesParEleve.set(enr.studentId, new Map())
        const m = anneesParEleve.get(enr.studentId)!
        m.set(annee, (m.get(annee) ?? 0) + 1)
      }
      const conflitsParEleve = new Map<string, string>()
      for (const [studentId, parAnnee] of anneesParEleve) {
        const enDouble = [...parAnnee.entries()].filter(([, n]) => n > 1).map(([a]) => a).sort()
        if (enDouble.length > 0) conflitsParEleve.set(studentId, enDouble.join(", "))
      }

      // Inscription dans l'année active, tous statuts (TRANSFERRED compris) :
      // le serveur accepte l'ajout pour toute année où l'élève a une inscription.
      const inscritsAnneeActive = new Set(
        yearData
          ? allEnrollments.filter((e) => e.classSession?.academicYear?.id === yearData.id).map((e) => e.studentId)
          : []
      )

      const latestByStudent = new Map<string, typeof allEnrollments[number]>()
      for (const enr of enrollmentsRetenues) {
        const prev = latestByStudent.get(enr.studentId)
        const enrDate = enr.enrollmentDate ?? ""
        const prevDate = prev?.enrollmentDate ?? ""
        if (!prev || enrDate > prevDate) {
          latestByStudent.set(enr.studentId, enr)
        }
      }

      const rows: StudentRow[] = studentsData.map((s) => {
        const latest = latestByStudent.get(s.id)
        // Deux champs distincts, composes en un seul point (lib/classes/labels).
        // Le repli `track?.code ?? letter` qui vivait ici etait une branche
        // morte : `Class` ne porte pas de filiere, l'expression valait toujours
        // `letter`. Voir « La Regle des Deux Champs » dans DESIGN.md.
        const { classe, salle } = libelleClasseSalle(latest?.classSession?.class)
        const classTypeName = classe || undefined
        const salleLabel = salle || undefined
        // Fusion conservee pour la seule CLE DE TRI de la colonne Classe.
        const className = classTypeName
          ? `${classTypeName}${salleLabel ? ` ${salleLabel}` : ""}`
          : undefined
        return {
          studentId: s.id,
          userId: s.user?.id,
          studentCode: s.studentCode || "—",
          nisu: s.nisu || "",
          firstname: s.user?.firstname || "",
          lastname: s.user?.lastname || "",
          profilePhoto: s.user?.profilePhoto,
          promotionPhotoUrl: photoByStudent.get(s.id) ?? null,
          inscritAnneeActive: inscritsAnneeActive.has(s.id),
          enrollmentId: latest?.id,
          classSessionId: latest?.classSessionId,
          className,
          classTypeName,
          salleLabel,
          yearString: latest?.classSession?.academicYear?.yearString,
          yearId: latest?.classSession?.academicYear?.id,
          status: latest?.status,
          leftAt: latest?.leftAt ?? null,
          enrollmentDate: latest?.enrollmentDate,
          conflitInscriptions: conflitsParEleve.get(s.id),
          registrationDate: s.registrationDate,
          address: s.address || "",
          motherName: s.motherName || "",
          fatherName: s.fatherName || "",
          phone1: s.phone1 || "",
          phone2: s.phone2 || "",
          parentsEmail: s.parentsEmail || "",
        }
      })

      setStudents(rows)
    } catch (err) {
      console.error("[all-students] load failed:", err)
      toast({ title: "Erreur", description: "Impossible de charger les élèves", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }, [toast, contextYear])

  // `yearLoading` garde l'appel : sans elle, le premier rendu partirait avec
  // `contextYear` à null et afficherait « aucune année active » à tort.
  // L'appel part d'une micro-tâche, pas du corps de l'effet
  // (react-hooks/set-state-in-effect) ; `loadStudents` est inchangée.
  useEffect(() => { if (!yearLoading) void Promise.resolve().then(loadStudents) }, [loadStudents, yearLoading])
  useEffect(() => { if (!yearLoading) void Promise.resolve().then(chargerRenouvellements) }, [chargerRenouvellements, yearLoading])

  // ── KPIs ─────────────────────────────────────────────────────────────────────
  const totalStudents       = students.length
  const currentYearId       = year?.id
  const withPromotionPhoto  = students.filter(s => !!s.promotionPhotoUrl)
  // NISU is optional now — only flag a NISU that is present AND malformed.
  const withInvalidNisu     = students.filter(s => !!s.nisu && !isNisuValid(s.nisu))
  // "Inclure désactivés" toggle compte les DROPPED de l'année courante (uniquement informatif)
  const droppedCurrentYear  = students.filter(s => s.status === 'DROPPED' && s.yearId === currentYearId && !!currentYearId)

  // ── Données filtrées ─────────────────────────────────────────────────────────
  const displayed = useMemo(() => {
    // D-22 : par défaut, tout le monde, élèves partis compris.
    let result = students.filter(s => matchesPresence(s.status, presence))
    result = result.filter(s => correspondAuFiltre(s.studentId, filtrePhoto, renouvellements))

    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      result = result.filter(s =>
        s.firstname.toLowerCase().includes(q) ||
        s.lastname.toLowerCase().includes(q) ||
        s.nisu.includes(q) ||
        s.studentCode.toLowerCase().includes(q)
      )
    }

    if (selectedClass !== 'all') {
      result = result.filter(s => (s.classTypeName ?? '—') === selectedClass)
    }
    if (selectedSalle !== 'all') {
      result = result.filter(s => (s.salleLabel ?? '—') === selectedSalle)
    }

    if (sortCol && sortDir) {
      result = [...result].sort((a, b) => {
        const val = (s: StudentRow) => {
          if (sortCol === 'nisu') return s.nisu
          if (sortCol === 'name') return `${s.lastname} ${s.firstname}`.toLowerCase()
          if (sortCol === 'date') return s.registrationDate ?? ''   // ISO date sorts chronologically
          return (s.className ?? '').toLowerCase()
        }
        const av = val(a), bv = val(b)
        const comparison = av.localeCompare(bv)
        return sortDir === 'asc' ? comparison : -comparison
      })
    }
    return result
  }, [students, presence, filtrePhoto, renouvellements, searchQuery, selectedClass, selectedSalle, sortCol, sortDir])

  const totalPages        = Math.ceil(displayed.length / itemsPerPage)
  const paginated         = displayed.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const classTypeOptions = useMemo(
    () => [...new Set(students.map(s => s.classTypeName).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b)),
    [students]
  )
  const salleOptions = useMemo(() => {
    const filtered = selectedClass === 'all'
      ? students
      : students.filter(s => s.classTypeName === selectedClass)
    return [...new Set(filtered.map(s => s.salleLabel).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b))
  }, [students, selectedClass])

  // ── Tri ──────────────────────────────────────────────────────────────────────
  const handleSort = (col: SortCol) => {
    if (sortCol === col) {
      if (sortDir === 'asc') setSortDir('desc')
      else { setSortCol(null); setSortDir(null) }
    } else {
      setSortCol(col)
      setSortDir('asc')
    }
  }

  // ── Désactivation ─────────────────────────────────────────────────────────────

  // ── Modification profil ────────────────────────────────────────────────────
  // Le modal s'ouvre tout de suite en « Chargement… » ; la réponse d'un élève
  // n'écrit que si c'est toujours lui qui est ouvert.
  const openEditStudent = async (student: StudentRow) => {
    const studentId = student.studentId
    setEditingStudent(student)
    setProfilEdition({ studentId, statut: 'chargement' })
    try {
      const profil = await lireProfilEleve(studentId)
      setProfilEdition(prev => prev?.studentId === studentId ? { studentId, statut: 'pret', profil } : prev)
    } catch (err) {
      const message = toMessage(err, "lors de la lecture du profil")
      setProfilEdition(prev => prev?.studentId === studentId ? { studentId, statut: 'erreur', message } : prev)
    }
  }

  const closeEditStudent = () => {
    setEditingStudent(null)
    setProfilEdition(null)
  }

  const handleEditStudent = async (corps: CorpsModificationProfil) => {
    if (!editingStudent) return
    setEditSubmitting(true)
    try {
      await enregistrerProfil(editingStudent.studentId, corps)
      toast({ title: "Profil mis à jour" })
      closeEditStudent()
      loadStudents()
    } catch (err) {
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la modification du profil"),
        variant: "destructive",
      })
    } finally {
      setEditSubmitting(false)
    }
  }

  // ── Suppression ──────────────────────────────────────────────────────────────
  function toggleSelected(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function openDeleteDialog() {
    setDeletePassword("")
    setDeleteError(null)
    setDeleteOpen(true)
  }

  const handleDelete = async () => {
    if (selectedIds.size === 0 || !deletePassword) return
    setDeleting(true)
    setDeleteError(null)
    setDeleteReport([])
    try {
      const res = await fetch('/api/students/delete', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentIds: Array.from(selectedIds), password: deletePassword }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        // 403 = wrong password — keep the dialog open so they can retry.
        const msg = data?.message || "Échec de la suppression"
        setDeleteError(msg === "Mot de passe incorrect" ? "Mot de passe incorrect." : msg)
        return
      }
      const deleted = data?.summary?.deleted ?? 0
      const failed = data?.summary?.failed ?? 0
      const byId = new Map(students.map(s => [s.studentId, `${s.lastname} ${s.firstname}`.trim()]))
      const failures = deleteFailures(data, id => byId.get(id) || null)
      setDeleteReport(failures)
      toast({
        title: `${deleted} élève(s) supprimé(s)`,
        description: failed > 0
          ? `${failed} suppression(s) en échec.${failures.length > 0 ? " Le détail reste affiché au-dessus de la liste." : ""}`
          : undefined,
        variant: failed > 0 ? "destructive" : undefined,
      })
      setDeleteOpen(false)
      setSelectedIds(new Set())
      setDeletePassword("")
      loadStudents()
    } catch {
      setDeleteError("Impossible de contacter le serveur.")
    } finally {
      setDeleting(false)
    }
  }

  // ── Rendu ─────────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="space-y-8">
        <div className="space-y-1">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-5 w-64" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-[104px] rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    )
  }

  const isArchived = year ? estArchivee(year) : false

  // Pagination window (up to 5 numbered pages with ellipsis)
  const paginationWindow = (() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1)
    if (currentPage <= 3) return [1, 2, 3, 4, 'ellipsis-right', totalPages]
    if (currentPage >= totalPages - 2) {
      return [1, 'ellipsis-left', totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
    }
    return [1, 'ellipsis-left', currentPage - 1, currentPage, currentPage + 1, 'ellipsis-right', totalPages]
  })()

  return (
    <div className="space-y-8">
      {/* ── Header ── */}
      <div>
        <h1 className="heading-1 text-foreground">Élèves</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Tous les élèves enregistrés dans le système — toutes années confondues</span>
          {year && (
            <>
              <span>&middot;</span>
              <Badge variant="secondary" className="align-middle">
                Année courante : {year.name}
              </Badge>
            </>
          )}
        </div>
      </div>

      {noCurrentYear && (
        <div className="rounded-md border border-warning-border bg-warning-soft p-4 text-sm text-warning-ink">
          Aucune année scolaire courante n&apos;est définie. Les actions d&apos;inscription, de transfert et de photo de promotion sont désactivées.
          {" "}<a href="/admin/academic-years" className="font-semibold underline">Configurer une année</a>.
        </div>
      )}

      {isArchived && year && <ArchivedYearBanner yearName={year.name} />}

      {/* Suppressions refusées : élève, motif du serveur, et pour un élève qui a
          un historique scolaire, l'invitation à déclarer un départ. */}
      {deleteReport.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive bg-destructive/5 p-3">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-semibold text-destructive">
              {deleteReport.length} suppression{deleteReport.length > 1 ? "s" : ""} refusée{deleteReport.length > 1 ? "s" : ""}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setDeleteReport([])}>
              Masquer
            </Button>
          </div>
          <ul className="cpmsl-scroll mt-2 max-h-48 space-y-1.5 overflow-y-auto">
            {deleteReport.map((f, i) => (
              <li key={f.studentId || i} className="text-xs">
                <span className="font-medium text-destructive">{f.name}</span>
                <span className="text-destructive"> — {f.reason}</span>
                {f.hint && <span className="block text-muted-foreground">{f.hint}</span>}
                {f.link && (
                  <Link href={f.link.href} className="block font-medium underline underline-offset-2">
                    {f.link.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total élèves"
          value={totalStudents}
          icon={UsersIcon}
          iconClassName="text-primary"
          iconBgClassName="bg-primary/10"
        />
        <StatCard
          label={year ? `Avec photo (${year.yearString})` : "Avec photo de promotion"}
          value={withPromotionPhoto.length}
          icon={UserIcon}
          iconClassName="text-success"
          iconBgClassName="bg-success-soft"
        />
        <StatCard
          label="NISU invalide"
          value={withInvalidNisu.length}
          icon={BadgeAlertIcon}
          iconClassName="text-error"
          iconBgClassName="bg-error-soft"
        />
      </div>

      {/* ── Table Card ── */}
      <Card className="border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-semibold">Liste des élèves</CardTitle>
              <CardDescription>
                {displayed.length} élève{displayed.length > 1 ? 's' : ''}
                {selectedClass !== 'all' && ` — ${selectedClass}`}
                {selectedSalle !== 'all' && ` ${selectedSalle}`}
                {searchQuery && ` — recherche : "${searchQuery}"`}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/inscription-form">
                  <SettingsIcon className="mr-2 h-4 w-4" />
                  Configurer le formulaire
                </Link>
              </Button>
              {!isArchived && year && (
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/inscription-import">
                    <UploadCloudIcon className="mr-2 h-4 w-4" />
                    Importer (CSV)
                  </Link>
                </Button>
              )}
              {!isArchived && year && (
                <StudentEnrollForm
                  open={enrollOpen}
                  onOpenChange={setEnrollOpen}
                  academicYearId={year.id}
                  onSuccess={() => { setEnrollOpen(false); loadStudents() }}
                  onEnrolled={() => { loadStudents() }}
                  trigger={
                    <Button size="sm" onClick={() => setEnrollOpen(true)}>
                      <PlusIcon className="mr-2 h-4 w-4" />
                      Inscrire un élève
                    </Button>
                  }
                />
              )}
            </div>
          </div>
        </CardHeader>

        <Separator />

        {/* Toolbar */}
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher par nom, NISU ou code..."
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1) }}
              className="pl-9"
            />
          </div>

          <Select
            value={selectedClass}
            onValueChange={v => {
              setSelectedClass(v)
              setSelectedSalle('all')
              setCurrentPage(1)
            }}
          >
            <SelectTrigger className="w-full sm:w-[180px]">
              <SelectValue placeholder="Toutes les classes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les classes</SelectItem>
              {classTypeOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select
            value={selectedSalle}
            onValueChange={v => { setSelectedSalle(v); setCurrentPage(1) }}
            disabled={selectedClass === 'all' && salleOptions.length === 0}
          >
            <SelectTrigger className="w-full sm:w-[140px]">
              <SelectValue placeholder="Toutes les salles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les salles</SelectItem>
              {salleOptions.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={filtrePhoto} onValueChange={v => { setFiltrePhoto(v as FiltrePhoto); setCurrentPage(1) }}>
            <SelectTrigger className="w-full sm:w-[200px]" aria-label="Filtrer par photo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {optionsFiltrePhoto(students.length, renouvellements).map(o => (
                <SelectItem key={o.valeur} value={o.valeur} disabled={o.indisponible}>
                  {o.libelle}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={presence} onValueChange={v => { setPresence(v as PresenceFilter); setCurrentPage(1) }}>
            <SelectTrigger className="w-full sm:w-[160px]" aria-label="Filtrer par présence">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESENCE_FILTERS.map(f => (
                <SelectItem key={f.value} value={f.value}>
                  {f.value === 'LEFT' ? `${f.label} (${droppedCurrentYear.length} cette année)` : f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Separator />

        <CardContent className="p-0">
          {selectedIds.size > 0 && (
            <div className="flex items-center justify-between gap-3 border-b bg-error-soft/60 px-4 py-2.5">
              <span className="text-sm font-medium text-error-ink">
                {selectedIds.size} élève(s) sélectionné(s)
              </span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                  Annuler
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={openDeleteDialog}
                >
                  <Trash2Icon className="mr-2 h-4 w-4" />
                  Supprimer la sélection
                </Button>
              </div>
            </div>
          )}
          {displayed.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                <UserIcon className="h-7 w-7 text-muted-foreground" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-foreground">
                {searchQuery || selectedClass !== 'all' || selectedSalle !== 'all' ? "Aucun élève trouvé" : "Aucun élève inscrit"}
              </h2>
              <p className="mt-1 max-w-[320px] text-center text-sm text-muted-foreground">
                {searchQuery || selectedClass !== 'all' || selectedSalle !== 'all'
                  ? "Modifiez vos critères de recherche."
                  : "Commencez par inscrire le premier élève pour cette année."}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[44px] pl-6">
                    <Checkbox
                      aria-label="Tout sélectionner sur la page"
                      checked={paginated.length > 0 && paginated.every(s => selectedIds.has(s.studentId))}
                      onCheckedChange={(v) => {
                        setSelectedIds(prev => {
                          const next = new Set(prev)
                          if (v === true) paginated.forEach(s => next.add(s.studentId))
                          else paginated.forEach(s => next.delete(s.studentId))
                          return next
                        })
                      }}
                    />
                  </TableHead>
                  <TableHead className="w-[60px] font-semibold">Élève</TableHead>
                  <TableHead className="hidden font-semibold md:table-cell">Code</TableHead>
                  <TableHead
                    className="cursor-pointer select-none font-semibold"
                    onClick={() => handleSort('nisu')}
                  >
                    NISU <SortIcon col="nisu" sortCol={sortCol} sortDir={sortDir} />
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none font-semibold"
                    onClick={() => handleSort('name')}
                  >
                    Nom complet <SortIcon col="name" sortCol={sortCol} sortDir={sortDir} />
                  </TableHead>
                  <TableHead
                    className="cursor-pointer select-none font-semibold"
                    onClick={() => handleSort('class')}
                  >
                    Classe <SortIcon col="class" sortCol={sortCol} sortDir={sortDir} />
                  </TableHead>
                  <TableHead className="font-semibold">Salle</TableHead>
                  <TableHead className="font-semibold">Statut</TableHead>
                  <TableHead
                    className="cursor-pointer select-none font-semibold"
                    onClick={() => handleSort('date')}
                  >
                    Inscrit le <SortIcon col="date" sortCol={sortCol} sortDir={sortDir} />
                  </TableHead>
                  <TableHead className="pr-6 text-right font-semibold">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginated.map(student => {
                  const nisuInvalid = !!student.nisu && !isNisuValid(student.nisu)
                  const isActive = student.status === 'ACTIVE'
                  const avatarSrc = normalizeUploadUrl(student.promotionPhotoUrl ?? student.profilePhoto)
                  const badgePhoto = texteBadgeRenouvellement(renouvellements?.parEleve.get(student.studentId))

                  return (
                    <TableRow
                      key={student.studentId}
                      data-state={selectedIds.has(student.studentId) ? "selected" : undefined}
                      className={cn((!isActive && student.status) && "opacity-60")}
                    >
                      <TableCell className="pl-6">
                        <Checkbox
                          aria-label={`Sélectionner ${student.firstname} ${student.lastname}`}
                          checked={selectedIds.has(student.studentId)}
                          onCheckedChange={() => toggleSelected(student.studentId)}
                        />
                      </TableCell>
                      <TableCell>
                        <Avatar
                          className={cn(
                            "h-9 w-9",
                            student.promotionPhotoUrl &&
                              "ring-2 ring-success-border ring-offset-1 ring-offset-background"
                          )}
                          title={student.promotionPhotoUrl ? "Photo de promotion" : undefined}
                        >
                          <AvatarImage src={avatarSrc ?? undefined} />
                          <AvatarFallback className="bg-muted text-muted-foreground">
                            <UserIcon className="h-4 w-4" />
                          </AvatarFallback>
                        </Avatar>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                          {student.studentCode}
                        </code>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span
                            className={cn(
                              "tabular-nums",
                              nisuInvalid ? "font-medium text-destructive" : "text-foreground"
                            )}
                          >
                            {student.nisu || '—'}
                          </span>
                          {nisuInvalid && (
                            <span className="text-2xs text-destructive">
                              {NISU_RULE_LABEL}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium text-foreground">{student.lastname}</span>
                          <span className="text-xs text-muted-foreground">{student.firstname}</span>
                          {badgePhoto && (
                            <Badge
                              variant="outline"
                              className="mt-0.5 w-fit border-warning-border bg-warning-soft text-2xs font-medium text-warning-ink"
                              title={badgePhoto.accessible}
                            >
                              <span aria-hidden="true">{badgePhoto.visible}</span>
                              <span className="sr-only">{badgePhoto.accessible}</span>
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className={cn(student.classTypeName ? "text-foreground" : "text-muted-foreground italic")}>
                            {student.classTypeName ?? "Aucune classe"}
                          </span>
                          {student.yearString && (
                            <span className="text-2xs text-muted-foreground tabular-nums">
                              {student.yearString}
                            </span>
                          )}
                          {/* Le departage par `enrollmentDate` n'est pas fiable
                              a l'interieur d'une meme journee : on dit le
                              conflit au lieu de choisir en silence. */}
                          {student.conflitInscriptions && (
                            <span
                              className="text-2xs font-medium text-error-ink"
                              title={`Plusieurs inscriptions non transferees sur ${student.conflitInscriptions}. La classe affichee peut ne pas etre la bonne.`}
                            >
                              ⚠ Inscriptions multiples : {student.conflitInscriptions}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {student.salleLabel ? (
                          <span className="inline-flex items-center justify-center rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                            {student.salleLabel}
                          </span>
                        ) : (
                          <span className="text-xs italic text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-0.5">
                          <StatusBadge status={student.status} />
                          {student.status === 'DROPPED' && <LeftBadge leftAt={student.leftAt} />}
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm tabular-nums text-muted-foreground">
                          {student.registrationDate
                            ? new Date(student.registrationDate).toLocaleDateString('fr-FR')
                            : '—'}
                        </span>
                      </TableCell>
                      <TableCell className="pr-6 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontalIcon className="h-4 w-4" />
                              <span className="sr-only">Ouvrir le menu</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                              <Link href={`/admin/all-students/${student.studentId}/transcript`}>
                                <FileTextIcon className="mr-2 h-4 w-4" />
                                Voir le relevé de notes
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {/* R5 : « Corriger » dès qu'une photo de l'année existe ;
                                « Ajouter » seulement avec une inscription dans l'année. */}
                            {year && (student.promotionPhotoUrl || student.inscritAnneeActive) && (
                              <DropdownMenuItem onClick={() => setPhotoTarget(student)}>
                                <CameraIcon className="mr-2 h-4 w-4" />
                                {student.promotionPhotoUrl
                                  ? `Corriger la photo ${year.yearString}`
                                  : `Ajouter la photo ${year.yearString}`}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onClick={() => { void openEditStudent(student) }}>
                              <PencilIcon className="mr-2 h-4 w-4" />
                              Modifier le profil
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => { setSelectedIds(new Set([student.studentId])); openDeleteDialog() }}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2Icon className="mr-2 h-4 w-4" />
                              Supprimer définitivement
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>

        {/* Pagination footer — affiché uniquement si > 15 résultats */}
        {displayed.length > 15 && (
          <>
            <Separator />
            <div className="flex flex-col items-center justify-between gap-3 px-4 py-3 sm:flex-row">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Afficher</span>
                  <Select
                    value={String(itemsPerPage)}
                    onValueChange={v => { setItemsPerPage(Number(v)); setCurrentPage(1) }}
                  >
                    <SelectTrigger className="h-8 w-[72px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PAGE_SIZE_OPTIONS.map(size => (
                        <SelectItem key={size} value={String(size)}>
                          {size}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-xs text-muted-foreground">
                  Page <span className="font-medium text-foreground tabular-nums">{currentPage}</span>{" "}
                  sur <span className="font-medium text-foreground tabular-nums">{totalPages}</span>
                  {" "}&middot; {displayed.length} résultat(s)
                </p>
              </div>

              {totalPages > 1 && (
                <Pagination className="mx-0 w-auto justify-end">
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#"
                        onClick={e => {
                          e.preventDefault()
                          if (currentPage > 1) setCurrentPage(p => p - 1)
                        }}
                        className={cn(currentPage === 1 && "pointer-events-none opacity-50")}
                      />
                    </PaginationItem>
                    {paginationWindow.map((p, idx) => {
                      if (typeof p === 'string') {
                        return (
                          <PaginationItem key={`${p}-${idx}`}>
                            <PaginationEllipsis />
                          </PaginationItem>
                        )
                      }
                      return (
                        <PaginationItem key={p}>
                          <PaginationLink
                            href="#"
                            isActive={currentPage === p}
                            onClick={e => {
                              e.preventDefault()
                              setCurrentPage(p)
                            }}
                          >
                            {p}
                          </PaginationLink>
                        </PaginationItem>
                      )
                    })}
                    <PaginationItem>
                      <PaginationNext
                        href="#"
                        onClick={e => {
                          e.preventDefault()
                          if (currentPage < totalPages) setCurrentPage(p => p + 1)
                        }}
                        className={cn(currentPage === totalPages && "pointer-events-none opacity-50")}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Modal suppression définitive (confirmation par mot de passe admin) */}
      <Dialog open={deleteOpen} onOpenChange={(o) => { if (!o) { setDeleteOpen(false); setDeletePassword(""); setDeleteError(null) } }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="text-destructive">Supprimer définitivement</DialogTitle>
            <DialogDescription>
              Cette action est <strong>irréversible</strong>. Elle supprime le compte, le profil élève,
              toutes ses inscriptions, notes et bulletins archivés.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="rounded-md border border-error-border bg-error-soft px-3 py-2 text-sm text-error-ink">
              {selectedIds.size} élève(s) seront supprimé(s) :
              <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs">
                {students.filter(s => selectedIds.has(s.studentId)).slice(0, 50).map(s => (
                  <li key={s.studentId}>{s.lastname} {s.firstname}{s.nisu ? ` — ${s.nisu}` : ""}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="delete-password" className="flex items-center gap-1.5 text-sm font-medium">
                <KeyRoundIcon className="h-3.5 w-3.5" />
                Confirmez avec votre mot de passe
              </Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => { setDeletePassword(e.target.value); setDeleteError(null) }}
                onKeyDown={(e) => { if (e.key === "Enter" && deletePassword && !deleting) handleDelete() }}
                placeholder="Votre mot de passe administrateur"
              />
              {deleteError && <p className="text-xs text-destructive">{deleteError}</p>}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting || !deletePassword || selectedIds.size === 0}
            >
              {deleting ? "Suppression..." : `Supprimer ${selectedIds.size} élève(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal modification profil */}
      {editingStudent && (
        <EditStudentModal
          key={editingStudent.studentId}
          open={!!editingStudent}
          onOpenChange={open => !open && closeEditStudent()}
          studentName={`${editingStudent.firstname} ${editingStudent.lastname}`}
          studentCode={editingStudent.studentCode}
          initialData={profilEdition?.statut === 'pret' ? profilEdition.profil : null}
          loadError={profilEdition?.statut === 'erreur' ? profilEdition.message : null}
          submitting={editSubmitting}
          onSubmit={handleEditStudent}
        />
      )}

      {/* Modal photo de promotion */}
      {year && photoTarget && (
        <PromotionPhotoModal
          open={!!photoTarget}
          onOpenChange={(o) => !o && setPhotoTarget(null)}
          studentId={photoTarget.studentId}
          studentName={`${photoTarget.firstname} ${photoTarget.lastname}`.trim()}
          studentCode={photoTarget.studentCode}
          academicYearId={year.id}
          academicYearLabel={year.yearString}
          currentPhotoUrl={photoTarget.promotionPhotoUrl ?? null}
          onUploaded={(envoi) => {
            // R3 : l'avatar suit la photo de profil RENDUE par le serveur.
            setStudents((prev) =>
              prev.map((s) =>
                s.studentId === photoTarget.studentId
                  ? {
                      ...s,
                      promotionPhotoUrl: envoi.academicYearId === year.id ? envoi.photoUrl : s.promotionPhotoUrl,
                      profilePhoto: envoi.photoDeProfil ?? s.profilePhoto,
                    }
                  : s
              )
            )
            void chargerRenouvellements()
          }}
        />
      )}
    </div>
  )
}