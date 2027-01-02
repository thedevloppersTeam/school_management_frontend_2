"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/ui/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  PlusIcon,
  SearchIcon,
  LockIcon,
  UnlockIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  CopyIcon,
} from "lucide-react";
import { ClosePeriodModal } from "@/components/school/close-period-modal";
import { ReopenPeriodModalV2 } from "@/components/school/reopen-period-modal-v2";
import { CreatePeriodModalV2 } from "@/components/school/create-period-modal-v2";
import { AddClassSessionModal } from "@/components/school/add-class-session-modal";
import { DeleteClassroomModal } from "@/components/school/delete-classroom-modal";
import { EditClassroomModal } from "@/components/school/edit-classroom-modal";
import { CreateLevelModalV2 } from "@/components/school/create-level-modal-v2";
import { EditLevelModal } from "@/components/school/edit-level-modal";
import { DeleteLevelModal } from "@/components/school/delete-level-modal";
import { CreateSubjectParentModal } from "@/components/school/create-subject-parent-modal";
import { AddSubjectChildModal } from "@/components/school/add-subject-child-modal";
import { EditSubjectParentModal } from "@/components/school/edit-subject-parent-modal";
import { DeleteSubjectParentModal } from "@/components/school/delete-subject-parent-modal";
import { EditSubjectChildModal } from "@/components/school/edit-subject-child-modal";
import { DeleteSubjectChildModal } from "@/components/school/delete-subject-child-modal";
import { toMessage } from "@/lib/errors";
import { clientFetch } from "@/lib/client-fetch";
import { lireFiches, type FicheLigne } from "@/lib/enseignants/fiches";
import { lireEnseignantAffecte } from "@/lib/affectations/enseignant";
import { AffectationEnseignantCell } from "@/components/school/affectation-enseignant-cell";
import {
  computeClassroomStatuses,
  type ClassroomStatus,
} from "@/lib/api/close-readiness";
import {
  TH_CLASS,
  TABLE_HEAD_ROW_CLASS,
  TABLE_WRAPPER_CLASS,
  FIELD_LABEL_CLASS,
  INPUT_CLASS,
  BTN_PRIMARY_CLASS,
  BTN_DIALOG_PRIMARY_CLASS,
  BTN_OUTLINE_CLASS,
  LINK_BTN_CLASS,
  SECTION_HEADER_TITLE_CLASS,
  SECTION_HEADER_SUBTITLE_CLASS,
  RUBRIQUE_BADGE_CLASS,
  rubriqueShare,
} from "@/lib/cpmsl-classes";
import { Pagination } from "@/components/ui/table-pagination";
import { parseScore } from "@/lib/grades/score-input";
import { useExamMarkerChange } from "@/components/school/exam-marker-confirm";
import { showExamSubjectCheckbox } from "@/lib/exam-markers/markers";
import { examGroups, mixedMention } from "@/lib/exam-markers/subject-group";

// ═══════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════

interface Period {
  id: string;
  name: string;
  status: "open" | "closed";
  /** Étape d'examen blanc (RS-06, pose manuelle — D3). */
  isExamBlanc?: boolean;
}
interface Track {
  id: string;
  code: string;
  name: string;
}
interface Level {
  id: string;
  name: string;
  niveau: string;
  // Pas de champ `filiere` ici : un NIVEAU n'en porte pas. La filière vit sur
  // l'inscription (`Enrollment.trackId`) et sur l'affectation de matière
  // (`ClassSubject.trackId`). Retiré le 2026-09-19 : ni écrivain, ni lecteur.
  description?: string;
  category?: "fondamental" | "ns-tronc" | "ns-filiere";
  isTerminal?: boolean; // classe d'EXAMEN (examen blanc, bulletin d'examen)
  hasTrack?: boolean; // niveau à FILIÈRE → matières rattachables à une filière (RP-11c)
}
interface Classroom {
  id: string;
  /**
   * Libellé fusionné (« NS3 A »), réservé aux usages où la fusion est admise :
   * valeur d'`<option>`, libellé de radio, titre de modale, prose. L'arbre des
   * niveaux lit `salle` — « La Règle des Deux Champs », DESIGN.md.
   */
  name: string;
  /**
   * La lettre de salle, seule. L'arbre n'a pas besoin du niveau : sa ligne
   * parente le porte déjà. Pas de champ `classe` ici pour cette raison, et
   * aucun champ de filière : une salle n'en a pas.
   */
  salle: string;
  levelId: string;
  capacity: number;
  description?: string;
}
interface Student {
  id: string;
  classroomId: string;
  levelId: string;
}
interface SubjectParent {
  id: string;
  code: string;
  name: string;
  rubrique: "R1" | "R2" | "R3";
  coefficient: number;
  classTypeId?: string | null;
}
interface SubjectChild {
  id: string;
  code: string;
  parentId: string;
  name: string;
  type: "L" | "C" | "N" | "P" | "T";
  coefficient: number;
  /** Sous-matière d'examen : posée dans le RÉFÉRENTIEL, lue seulement ici (M1). */
  isExam?: boolean;
}

interface CPMSLYearConfigTabsProps {
  yearName: string;
  yearId: string;
  isArchived?: boolean;
  periods: Period[];
  levels: Level[];
  subjectParents: SubjectParent[];
  subjectChildren: SubjectChild[];
  classrooms: Classroom[];
  students: Student[];
  tracks?: Track[];
  onAddPeriod?: (data: {
    name: string;
    type: "normal" | "blanc";
    startDate: string;
    endDate: string;
    description?: string;
  }) => void;
  onClosePeriod?: (periodId: string) => void;
  onReopenPeriod?: (periodId: string, reason: string) => void;
  onMergePeriods?: (
    sourceId: string,
    targetId: string,
    newName?: string,
  ) => Promise<void> | void;
  onAddLevel?: (data: {
    niveau: "Fondamentale" | "Nouveau Secondaire";
    name: string;
    filieres?: string[];
    description?: string;
  }) => void;
  onAddSubjectParent?: (data: {
    name: string;
    code: string;
    rubrique: "R1" | "R2" | "R3";
    coefficient: number;
  }) => void;
  onAddSubjectChild?: (
    parentId: string,
    data: {
      name: string;
      code: string;
      type: "L" | "C" | "N" | "P" | "T";
      coefficient: number;
      maxScore?: number;
    },
  ) => void;
  onEditSubjectParent?: (
    parentId: string,
    data: { name: string; rubrique: "R1" | "R2" | "R3"; coefficient: number },
  ) => void;
  onDeleteSubjectParent?: (parentId: string) => void;
  onEditSubjectChild?: (
    childId: string,
    data: {
      name: string;
      type: "L" | "C" | "N" | "P" | "T";
      coefficient: number;
    },
  ) => void;
  onDeleteSubjectChild?: (childId: string) => void;
  // Une salle n'a qu'une lettre. Pas de `trackId` : la filiere vit sur
  // l'inscription de l'eleve, jamais sur la salle.
  onAddClassroom?: (
    levelId: string,
    data: { letter?: string },
  ) => Promise<void> | void;
  onEditClassroom?: (classroomId: string) => void;
  onDeleteClassroom?: (classroomId: string) => void;
  onEditLevel?: (levelId: string, data: { description?: string }) => void;
  onDeleteLevel?: (levelId: string) => void;
  /** Appelé après un changement de marqueur d'examen (étape, affectation) : recharger l'année et RS-07. */
  onExamMarkerChanged?: () => void;
}

// En-tête de colonne triable réutilisable (défini au niveau module).
type TableSort = { col: string; dir: "asc" | "desc" };
function nextSort(cur: TableSort | null, col: string): TableSort | null {
  if (!cur || cur.col !== col) return { col, dir: "asc" };
  if (cur.dir === "asc") return { col, dir: "desc" };
  return null;
}
function SortableTH({
  label,
  col,
  sort,
  setter,
  className = "",
  align = "left",
}: {
  label: string;
  col: string;
  sort: TableSort | null;
  setter: (s: TableSort | null) => void;
  className?: string;
  align?: "left" | "center";
}) {
  const active = sort?.col === col;
  return (
    <th
      scope="col"
      className={`${TH_CLASS} px-4 py-3 ${align === "center" ? "text-center" : "text-left"} ${className}`}
    >
      <button
        type="button"
        onClick={() => setter(nextSort(sort, col))}
        className={`inline-flex items-center gap-1 select-none hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-primary-500 rounded ${align === "center" ? "justify-center" : ""} ${active ? "text-primary-700" : ""}`}
        aria-label={`Trier par ${label}`}
      >
        {label}
        {active ? (
          sort?.dir === "asc" ? (
            <ArrowUpIcon className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ArrowDownIcon className="h-3.5 w-3.5" aria-hidden="true" />
          )
        ) : (
          <ChevronsUpDownIcon className="h-3.5 w-3.5 text-neutral-300" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

/**
 * Cellule « Actions » d'une ligne de tableau.
 *
 * Elle prend une liste d'actions et n'affiche que celles qui existent
 * réellement : une entrée dont le handler est absent est filtrée, séparateurs
 * compris. C'est ce qui garantit qu'on ne propose jamais un bouton que le
 * produit ne sait pas honorer — le cas du « Supprimer » qui répondait
 * « disponible prochainement » après une confirmation par saisie du nom.
 *
 * Le jour où le handler existe, l'action revient seule. Rien à réactiver.
 */
type RowAction = {
  key: string;
  label: string;
  onClick?: () => void;
  tone?: "default" | "destructive";
  icon?: React.ReactNode;
};

function RowActions({ actions }: { actions: RowAction[] }) {
  const available = actions.filter((a) => typeof a.onClick === "function");
  if (available.length === 0) return null;
  return (
    <div className="flex items-center justify-center gap-2">
      {available.map((action, i) => (
        <React.Fragment key={action.key}>
          {i > 0 && (
            <span className="text-neutral-300" aria-hidden="true">
              |
            </span>
          )}
          <button
            type="button"
            onClick={action.onClick}
            className={`${LINK_BTN_CLASS} inline-flex items-center gap-1 ${
              action.tone === "destructive"
                ? "text-destructive focus-visible:outline-destructive"
                : "text-primary-500 focus-visible:outline-primary-500"
            }`}
          >
            {action.icon}
            {action.label}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}


// ═══════════════════════════════════════════════════════════════════════════
// COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

export function CPMSLYearConfigTabs({
  yearName,
  yearId,
  isArchived,
  periods,
  levels,
  subjectParents,
  subjectChildren,
  classrooms,
  students,
  tracks = [],
  onAddPeriod,
  onClosePeriod,
  onReopenPeriod,
  onMergePeriods,
  onAddLevel,
  onAddSubjectParent,
  onAddSubjectChild,
  onEditSubjectParent,
  onDeleteSubjectParent,
  onEditSubjectChild,
  onDeleteSubjectChild,
  onAddClassroom,
  onEditClassroom,
  onDeleteClassroom,
  onEditLevel,
  onDeleteLevel,
  onExamMarkerChanged,
}: CPMSLYearConfigTabsProps) {
  const { toast } = useToast();
  // Marqueurs d'examen (lot M1) : décompte des notes, confirmation, journal serveur.
  const examMarker = useExamMarkerChange();

  const [searchClass, setSearchClass] = useState("");
  const [searchSubject, setSearchSubject] = useState("");
  const [subjectPage, setSubjectPage] = useState(1);
  const [expandedLevels, setExpandedLevels] = useState<Set<string>>(new Set());

  // ── Tri des tableaux ─────────────────────────────────────────────────────
  type SortDir = "asc" | "desc";
  const [classSort, setClassSort] = useState<TableSort | null>(null);
  const [subjectSort, setSubjectSort] = useState<TableSort | null>(null);
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(
    new Set(),
  );

  // ── Modaux périodes ──────────────────────────────────────────────────────
  const [closePeriodModalOpen, setClosePeriodModalOpen] = useState(false);
  const [reopenPeriodModalOpen, setReopenPeriodModalOpen] = useState(false);
  const [createPeriodModalOpen, setCreatePeriodModalOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState<Period | null>(null);
  const [closeReadiness, setCloseReadiness] = useState<ClassroomStatus[]>([]);
  const [readinessLoading, setReadinessLoading] = useState(false);

  // ── Modaux classes ───────────────────────────────────────────────────────
  const [addClassroomModalOpen, setAddClassroomModalOpen] = useState(false);
  const [addClassroomSubmitting, setAddClassroomSubmitting] = useState(false);
  const [deleteClassroomModalOpen, setDeleteClassroomModalOpen] =
    useState(false);
  const [editClassroomModalOpen, setEditClassroomModalOpen] = useState(false);
  const [createLevelModalOpen, setCreateLevelModalOpen] = useState(false);
  const [editLevelModalOpen, setEditLevelModalOpen] = useState(false);
  const [deleteLevelModalOpen, setDeleteLevelModalOpen] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState<Level | null>(null);
  const [selectedClassroom, setSelectedClassroom] = useState<Classroom | null>(
    null,
  );

  // ── Modaux matières ──────────────────────────────────────────────────────
  const [createSubjectParentModalOpen, setCreateSubjectParentModalOpen] =
    useState(false);
  const [addSubjectChildModalOpen, setAddSubjectChildModalOpen] =
    useState(false);
  const [editSubjectParentModalOpen, setEditSubjectParentModalOpen] =
    useState(false);
  const [deleteSubjectParentModalOpen, setDeleteSubjectParentModalOpen] =
    useState(false);
  const [editSubjectChildModalOpen, setEditSubjectChildModalOpen] =
    useState(false);
  const [deleteSubjectChildModalOpen, setDeleteSubjectChildModalOpen] =
    useState(false);
  const [selectedSubjectParent, setSelectedSubjectParent] =
    useState<SubjectParent | null>(null);
  const [selectedSubjectChild, setSelectedSubjectChild] =
    useState<SubjectChild | null>(null);

  // ── Affectation matières ─────────────────────────────────────────────────
  const [selectedSessionForAssign, setSelectedSessionForAssign] = useState("");
  const [classSubjects, setClassSubjects] = useState<
    Array<{
      id: string;
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      rubriqueCode?: string;
      trackCode?: string | null; // null = tronc commun
      coefficient: number;
      coefficientOverride: number | null;
      subjectMaxScore: number;
      maxScoreOverride: number | null; // note max propre à cette affectation
      hasSections: boolean;
      isExam: boolean; // matière d'examen (RS-03), classes d'examen seulement
      teacherId: string | null; // fiche enseignant en place (teachers.id), null = aucun
    }>
  >([]);
  const [loadingClassSubjects, setLoadingClassSubjects] = useState(false);

  // ── Enseignant d'une affectation (lot ID-T-F-3) ──────────────────────────
  // Toutes les fiches, inactives comprises : la liste ne propose que les actives,
  // mais le nom d'un enseignant inactif déjà affecté reste lisible (A6). Chargées
  // une fois, au premier choix d'une salle. Le nom ne vient jamais de
  // GET /api/class-subjects (Q-2 : le relais en retire `teacher`).
  const [fichesEnseignants, setFichesEnseignants] = useState<FicheLigne[] | null>(null);
  const [erreurFichesEnseignants, setErreurFichesEnseignants] = useState<string | null>(null);
  const [annonceEnseignant, setAnnonceEnseignant] = useState("");
  React.useEffect(() => {
    if (!selectedSessionForAssign || fichesEnseignants !== null) return;
    let actif = true;
    clientFetch<unknown>("/api/teachers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then((brut) => {
        if (!actif) return;
        setFichesEnseignants(lireFiches(brut));
        setErreurFichesEnseignants(null);
      })
      .catch((err) => {
        if (actif) setErreurFichesEnseignants(toMessage(err, "lors du chargement des enseignants"));
      });
    return () => {
      actif = false;
    };
  }, [selectedSessionForAssign, fichesEnseignants]);
  // Région d'annonce partagée (A3) : vidée puis réécrite, pour qu'un message
  // identique au précédent (deux échecs au même motif) soit annoncé lui aussi.
  const annoncerEnseignant = (message: string) => {
    setAnnonceEnseignant("");
    window.setTimeout(() => setAnnonceEnseignant(message), 50);
  };
  // Mise à jour LOCALE de la ligne après un geste réussi (A2) : le tableau n'est
  // pas rechargé, le focus et la position restent.
  const handleEnseignantEnregistre = (classSubjectId: string, teacherId: string | null) => {
    setClassSubjects((lignes) =>
      lignes.map((l) => (l.id === classSubjectId ? { ...l, teacherId } : l)),
    );
  };
  // Case « Matière d'examen » : seulement pour une salle de niveau is_terminal (RS-03).
  const showExamColumn = showExamSubjectCheckbox(
    levels.find((l) => l.id === classrooms.find((c) => c.id === selectedSessionForAssign)?.levelId),
  );
  // Une case par MATIÈRE (défaut du 2026-11-15, salle à filières) : elle marque
  // toutes les affectations de la matière, toutes filières confondues. Les lignes
  // d'une même matière sont rapprochées pour que la case couvre leur groupe ;
  // une salle sans filière (une affectation par matière) garde son ordre.
  const examGroupsOfSession = showExamColumn ? examGroups(classSubjects) : [];
  const examGroupBySubject = new Map(examGroupsOfSession.map((g) => [g.subjectId, g]));
  const classSubjectRows = showExamColumn
    ? examGroupsOfSession.flatMap((g) => g.members)
    : classSubjects;

  // ── Modal assignation (classe d'abord, puis plusieurs matières) ──────────
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignClassSessionId, setAssignClassSessionId] = useState("");
  const [assignSelectedSubjects, setAssignSelectedSubjects] = useState<
    Set<string>
  >(new Set());
  const [assignSubjectSearch, setAssignSubjectSearch] = useState("");
  // Filière de l'assignation : "" = matière commune (tous les élèves de la
  // salle), sinon matière d'examen officiel réservée aux élèves de cette filière.
  const [assignTrackId, setAssignTrackId] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // ── Modal edit coefficient override ──────────────────────────────────────
  const [editCoeffModalOpen, setEditCoeffModalOpen] = useState(false);
  const [editCoeffClassSubject, setEditCoeffClassSubject] = useState<{
    id: string;
    subjectId: string;
    subjectName: string;
    coefficient: number;
    coefficientOverride: number | null;
    subjectMaxScore: number;
    maxScoreOverride: number | null;
    trackCode?: string | null;
    hasSections: boolean;
  } | null>(null);
  const [editCoeffValue, setEditCoeffValue] = useState("");
  const [editMaxScoreGlobalValue, setEditMaxScoreGlobalValue] = useState("");
  const [editMaxScoreOverrideValue, setEditMaxScoreOverrideValue] = useState("");
  const [globalMaxAcknowledged, setGlobalMaxAcknowledged] = useState(false);
  const [editCoeffSubmitting, setEditCoeffSubmitting] = useState(false);

  // ── Modal copie de matières ──────────────────────────────────────────────
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copySourceSessionId, setCopySourceSessionId] = useState("");
  const [copySourceCounts, setCopySourceCounts] = useState<
    Record<string, number>
  >({});
  const [copySubmitting, setCopySubmitting] = useState(false);

  // ── Helpers ──────────────────────────────────────────────────────────────
  const getClassroomsForLevel = (levelId: string) =>
    classrooms.filter((c) => c.levelId === levelId);
  const getStudentCountForClassroom = (classroomId: string) =>
    students.filter((s) => s.classroomId === classroomId).length;
  const getTotalStudentCountForLevel = (levelId: string) =>
    students.filter((s) => s.levelId === levelId).length;
  const didAutoExpandClassLevels = React.useRef(false);
  const totalClassrooms = classrooms.length;
  const r1Count = subjectParents.filter((s) => s.rubrique === "R1").length;
  const r2Count = subjectParents.filter((s) => s.rubrique === "R2").length;
  const r3Count = subjectParents.filter((s) => s.rubrique === "R3").length;

  React.useEffect(() => {
    if (didAutoExpandClassLevels.current || classrooms.length === 0) return;

    didAutoExpandClassLevels.current = true;
    setExpandedLevels(
      new Set(
        levels
          .filter((level) =>
            classrooms.some((classroom) => classroom.levelId === level.id),
          )
          .map((level) => level.id),
      ),
    );
  }, [classrooms, levels]);

  const toggleLevelExpansion = (levelId: string) => {
    setExpandedLevels((prev) => {
      const n = new Set(prev);
      if (n.has(levelId)) n.delete(levelId);
      else n.add(levelId);
      return n;
    });
  };
  const toggleSubjectExpansion = (subjectId: string) => {
    setExpandedSubjects((prev) => {
      const n = new Set(prev);
      if (n.has(subjectId)) n.delete(subjectId);
      else n.add(subjectId);
      return n;
    });
  };

  // ── Handlers périodes ────────────────────────────────────────────────────
  // Jeton : seul l'état de la DERNIÈRE étape demandée est appliqué.
  const dernierEtatCloture = React.useRef(0);
  const handleClosePeriod = async (p: Period) => {
    dernierEtatCloture.current += 1;
    const jeton = dernierEtatCloture.current;
    setSelectedPeriod(p);
    setCloseReadiness([]);
    setReadinessLoading(true);
    setClosePeriodModalOpen(true);
    try {
      const statuses = await computeClassroomStatuses(classrooms, levels, yearId, p.id);
      if (jeton !== dernierEtatCloture.current) return;
      setCloseReadiness(statuses);
    } catch (err) {
      if (jeton !== dernierEtatCloture.current) return;
      // Sans état lu, la fenêtre annoncerait « prêt à clôturer » sur une liste vide.
      setClosePeriodModalOpen(false);
      toast({
        title: "Erreur",
        description: toMessage(err, "lors du calcul de l'état de clôture"),
        variant: "destructive",
      });
    } finally {
      if (jeton === dernierEtatCloture.current) setReadinessLoading(false);
    }
  };
  const handleReopenPeriod = (p: Period) => {
    setSelectedPeriod(p);
    setReopenPeriodModalOpen(true);
  };

  // ── Fusion d'étapes (fonction CPMSL, optionnelle) ─────────────────────────
  const [mergeSource, setMergeSource] = useState<Period | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeNewName, setMergeNewName] = useState("");
  const [mergeSubmitting, setMergeSubmitting] = useState(false);

  const mergeAutoName = React.useMemo(() => {
    if (!mergeSource || !mergeTargetId) return "";
    const target = periods.find((p) => p.id === mergeTargetId);
    if (!target) return "";
    const collectNumbers = (value: string) =>
      Array.from(value.matchAll(/\d+/g)).map((match) => Number(match[0]));
    const numbers = new Set<number>([
      ...collectNumbers(mergeSource.name),
      ...collectNumbers(target.name),
    ]);
    if (numbers.size === 0) return "";
    return `Étape ${Array.from(numbers).sort((a, b) => a - b).join(" & ")}`;
  }, [mergeSource, mergeTargetId, periods]);

  const openMergeDialog = (period: Period) => {
    setMergeSource(period);
    setMergeTargetId("");
    setMergeNewName("");
  };

  const closeMergeDialog = () => {
    setMergeSource(null);
    setMergeTargetId("");
    setMergeNewName("");
  };

  const runMerge = async () => {
    if (!mergeSource || !mergeTargetId || !onMergePeriods) return;
    setMergeSubmitting(true);
    try {
      await onMergePeriods(
        mergeSource.id,
        mergeTargetId,
        mergeNewName.trim() || undefined,
      );
      closeMergeDialog();
    } catch (err) {
      console.error("[merge-periods]", err);
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la fusion des étapes"),
        variant: "destructive",
      });
    } finally {
      setMergeSubmitting(false);
    }
  };

  // ── Handlers classes ─────────────────────────────────────────────────────
  const handleAddClassroom = (l: Level) => {
    setSelectedLevel(l);
    setAddClassroomModalOpen(true);
  };
  const handleEditClassroom = (c: Classroom, l: Level) => {
    setSelectedClassroom(c);
    setSelectedLevel(l);
    setEditClassroomModalOpen(true);
  };
  const handleDeleteClassroom = (c: Classroom, l: Level) => {
    setSelectedClassroom(c);
    setSelectedLevel(l);
    setDeleteClassroomModalOpen(true);
  };
  const handleEditLevel = (l: Level) => {
    setSelectedLevel(l);
    setEditLevelModalOpen(true);
  };
  const handleDeleteLevel = (l: Level) => {
    setSelectedLevel(l);
    setDeleteLevelModalOpen(true);
  };

  // ── Handlers matières ────────────────────────────────────────────────────
  const handleAddSubjectChild = (p: SubjectParent) => {
    setSelectedSubjectParent(p);
    setAddSubjectChildModalOpen(true);
  };
  const handleEditSubjectParent = (p: SubjectParent) => {
    setSelectedSubjectParent(p);
    setEditSubjectParentModalOpen(true);
  };
  const handleDeleteSubjectParent = (p: SubjectParent) => {
    setSelectedSubjectParent(p);
    setDeleteSubjectParentModalOpen(true);
  };
  const handleEditSubjectChild = (c: SubjectChild) => {
    setSelectedSubjectChild(c);
    setEditSubjectChildModalOpen(true);
  };
  const handleDeleteSubjectChild = (c: SubjectChild) => {
    setSelectedSubjectChild(c);
    setDeleteSubjectChildModalOpen(true);
  };

  // ── Chargement matières d'une classe ─────────────────────────────────────
  const loadClassSubjects = async (sessionId: string) => {
    setLoadingClassSubjects(true);
    try {
      const res = await fetch(
        `/api/class-subjects?classSessionId=${sessionId}`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error(`Échec du chargement (HTTP ${res.status})`);
      const data = await res.json();
      setClassSubjects(
        data.map(
          (cs: {
            id: string;
            subjectId: string;
            trackId?: string | null;
            track?: { id: string; code: string; name: string } | null;
            subject?: {
              name?: string;
              code?: string;
              hasSections?: boolean;
              rubric?: { code?: string };
              coefficient?: { d?: number[] } | number;
              maxScore?: { d?: number[] } | number;
            };
            coefficientOverride?: { d?: number[] } | number | null;
            maxScoreOverride?: { d?: number[] } | number | null;
            isExam?: boolean;
          }) => ({
            isExam: cs.isExam === true,
            // `teacherId` seulement, jamais l'objet `teacher` (Q-2).
            teacherId: lireEnseignantAffecte(cs),
            id: cs.id,
            subjectId: cs.subjectId,
            subjectName: cs.subject?.name || "—",
            subjectCode: cs.subject?.code || "—",
            rubriqueCode: cs.subject?.rubric?.code,
            trackCode: cs.track?.code ?? null,
            hasSections: cs.subject?.hasSections === true,
            coefficient:
              Number(
                (cs.subject?.coefficient as { d?: number[] })?.d?.[0] ??
                  cs.subject?.coefficient,
              ) || 1,
            coefficientOverride:
              cs.coefficientOverride != null
                ? Number(
                    (cs.coefficientOverride as { d?: number[] })?.d?.[0] ??
                      cs.coefficientOverride,
                  )
                : null,
            subjectMaxScore:
              Number(
                (cs.subject?.maxScore as { d?: number[] })?.d?.[0] ??
                  cs.subject?.maxScore,
              ) || 0,
            maxScoreOverride:
              cs.maxScoreOverride != null
                ? Number(
                    (cs.maxScoreOverride as { d?: number[] })?.d?.[0] ??
                      cs.maxScoreOverride,
                  )
                : null,
          }),
        ),
      );
    } catch (err) {
      console.error("[affectation] erreur chargement class-subjects:", err);
      toast({
        title: "Erreur",
        description: toMessage(
          err,
          "lors du chargement des matières de la classe",
        ),
        variant: "destructive",
      });
      setClassSubjects([]);
    } finally {
      setLoadingClassSubjects(false);
    }
  };

  const handleSessionChangeForAssign = (sessionId: string) => {
    setSelectedSessionForAssign(sessionId);
    if (sessionId) loadClassSubjects(sessionId);
    else setClassSubjects([]);
  };

  // ── Modal edit coefficient override ──────────────────────────────────────
  const openEditCoeffModal = (cs: (typeof classSubjects)[0]) => {
    setEditCoeffClassSubject({
      id: cs.id,
      subjectId: cs.subjectId,
      subjectName: cs.subjectName,
      coefficient: cs.coefficient,
      coefficientOverride: cs.coefficientOverride ?? null,
      subjectMaxScore: cs.subjectMaxScore,
      maxScoreOverride: cs.maxScoreOverride ?? null,
      trackCode: cs.trackCode ?? null,
      hasSections: cs.hasSections,
    });
    setEditCoeffValue(
      cs.coefficientOverride != null ? String(cs.coefficientOverride) : "",
    );
    setEditMaxScoreGlobalValue(
      cs.subjectMaxScore > 0 ? String(cs.subjectMaxScore) : "",
    );
    setEditMaxScoreOverrideValue(
      cs.maxScoreOverride != null ? String(cs.maxScoreOverride) : "",
    );
    setGlobalMaxAcknowledged(false);
    setEditCoeffModalOpen(true);
  };

  const handleSaveCoeffOverride = async () => {
    if (!editCoeffClassSubject) return;
    setEditCoeffSubmitting(true);
    try {
      const rawMaxScore = editMaxScoreGlobalValue.trim();
      const newGlobalMaxScore =
        rawMaxScore !== "" ? (parseScore(rawMaxScore) ?? Number.NaN) : Number.NaN;
      const globalMaxScoreChanged =
        Number.isFinite(newGlobalMaxScore) &&
        newGlobalMaxScore >= 0 &&
        newGlobalMaxScore !== editCoeffClassSubject.subjectMaxScore;

      if (rawMaxScore !== "" && !Number.isFinite(newGlobalMaxScore)) {
        throw new Error("La note globale doit être un nombre valide.");
      }

      // Garde-fou : le bouton est déjà désactivé sans acquittement, mais
      // l'écriture globale ne doit dépendre d'aucun état d'affichage.
      if (globalMaxScoreChanged && !globalMaxAcknowledged) {
        throw new Error(
          "Acquittez la portée avant de modifier la note maximale de la matière.",
        );
      }

      if (globalMaxScoreChanged) {
        const globalRes = await fetch(
          `/api/subjects/update/${editCoeffClassSubject.subjectId}`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ maxScore: newGlobalMaxScore }),
          },
        );
        if (!globalRes.ok) {
          throw new Error(
            `Échec de la mise à jour de la note globale (HTTP ${globalRes.status})`,
          );
        }
      }

      const rawOverride = editCoeffValue.trim();
      const newOverride =
        rawOverride !== "" ? parseScore(rawOverride) : null;

      if (rawOverride !== "" && !Number.isFinite(newOverride)) {
        throw new Error("Le coefficient doit être un nombre valide.");
      }

      const overrideChanged =
        newOverride !== editCoeffClassSubject.coefficientOverride;

      // Note max propre à cette affectation (par filière)
      const rawMaxOverride = editMaxScoreOverrideValue.trim();
      const newMaxOverride =
        rawMaxOverride !== "" ? parseScore(rawMaxOverride) : null;
      if (rawMaxOverride !== "" && (!Number.isFinite(newMaxOverride) || (newMaxOverride as number) <= 0)) {
        throw new Error("La note max de la filière doit être un nombre positif.");
      }
      const maxOverrideChanged =
        newMaxOverride !== editCoeffClassSubject.maxScoreOverride;

      if (overrideChanged || maxOverrideChanged) {
        const res = await fetch(
          `/api/class-subjects/update/${editCoeffClassSubject.id}`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(overrideChanged && { coefficientOverride: newOverride }),
              ...(maxOverrideChanged && { maxScoreOverride: newMaxOverride }),
            }),
          },
        );
        if (!res.ok) {
          throw new Error(`Échec de la mise à jour (HTTP ${res.status})`);
        }
      }

      if (!globalMaxScoreChanged && !overrideChanged && !maxOverrideChanged) {
        toast({ title: "Aucun changement" });
      } else {
        toast({
          title: "Modifications enregistrées",
          description: globalMaxScoreChanged
            ? `La note maximale de ${editCoeffClassSubject.subjectName} est passée à ${newGlobalMaxScore} pour toutes les classes.`
            : maxOverrideChanged
              ? "La nouvelle note maximale ne s'applique qu'à cette classe."
              : undefined,
        });
      }

      setEditCoeffModalOpen(false);
      if (selectedSessionForAssign)
        await loadClassSubjects(selectedSessionForAssign);
    } catch (err) {
      console.error("[coeff-override]", err);
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la modification du coefficient"),
        variant: "destructive",
      });
    } finally {
      setEditCoeffSubmitting(false);
    }
  };

  // ── Modal assignation (classe d'abord, puis plusieurs matières) ──────────
  const openAssignModal = () => {
    // Pré-sélectionne la salle déjà consultée dans le tableau, le cas échéant.
    setAssignClassSessionId(selectedSessionForAssign || "");
    setAssignSelectedSubjects(new Set());
    setAssignSubjectSearch("");
    setAssignTrackId(""); // par défaut : matière commune
    setAssignModalOpen(true);
  };

  const handleAssignClassChange = (classSessionId: string) => {
    setAssignClassSessionId(classSessionId);
    setAssignTrackId(""); // la filière dépend de la classe → réinitialiser
    // Retire les matières devenues incompatibles avec le niveau de la classe.
    const classroom = classrooms.find((c) => c.id === classSessionId);
    setAssignSelectedSubjects((prev) => {
      if (!classroom) return new Set();
      const compatibleIds = new Set(
        subjectParents
          .filter((s) => !s.classTypeId || s.classTypeId === classroom.levelId)
          .map((s) => s.id),
      );
      return new Set(Array.from(prev).filter((id) => compatibleIds.has(id)));
    });
  };

  const toggleAssignSubject = (subjectId: string) => {
    setAssignSelectedSubjects((prev) => {
      const n = new Set(prev);
      if (n.has(subjectId)) n.delete(subjectId);
      else n.add(subjectId);
      return n;
    });
  };

  const toggleSelectAllSubjects = () => {
    if (assignableSubjects.length === 0) return;
    const allSelected = assignableSubjects.every((s) =>
      assignSelectedSubjects.has(s.id),
    );
    if (allSelected) {
      setAssignSelectedSubjects((prev) => {
        const next = new Set(prev);
        assignableSubjects.forEach((s) => next.delete(s.id));
        return next;
      });
    } else {
      setAssignSelectedSubjects(
        new Set(assignableSubjects.map((s) => s.id)),
      );
    }
  };

  const handleAssignSubjectsToClass = async () => {
    if (!assignClassSessionId || assignSelectedSubjects.size === 0) return;
    setAssignSubmitting(true);
    try {
      // Chaque matière est comptée sur ce que le serveur a réellement répondu.
      // Un 409 signifie « déjà assignée » : l'opération est idempotente, ce
      // n'est pas une erreur. Un 500, lui, est une panne — il était auparavant
      // avalé avec le 409, et l'écran annonçait « N matières assignées » alors
      // que le serveur n'en avait écrit aucune.
      const outcomes = await Promise.all(
        Array.from(assignSelectedSubjects).map(async (subjectId) => {
          const payload = {
            classSessionId: assignClassSessionId,
            subjectId,
            teacherId: null,
            coefficientOverride: null,
            // null = matière commune ; sinon matière d'examen de cette filière
            trackId: assignTrackId || null,
          };
          const res = await fetch("/api/class-subjects/create", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (res.ok) return { status: "assigned" as const };
          if (res.status === 409) return { status: "already" as const };
          const err = await res.json().catch(() => ({}));
          return {
            status: "failed" as const,
            reason: err.message || `HTTP ${res.status}`,
          };
        }),
      );

      const assigned = outcomes.filter((o) => o.status === "assigned").length;
      const already = outcomes.filter((o) => o.status === "already").length;
      const failures = outcomes.filter((o) => o.status === "failed");

      if (failures.length === outcomes.length) {
        throw new Error(failures[0].reason ?? "le serveur a refusé l'écriture");
      }

      const trackLabel = assignTrackId
        ? tracks.find((t) => t.id === assignTrackId)?.code
        : null;
      const scope = trackLabel
        ? ` — filière ${trackLabel} (examen officiel)`
        : " — tronc commun";

      toast({
        title: failures.length
          ? "Assignation partielle"
          : "Matières assignées",
        description:
          [
            assigned > 0
              ? `${assigned} matière${assigned > 1 ? "s" : ""} assignée${assigned > 1 ? "s" : ""}${scope}`
              : null,
            already > 0
              ? `${already} déjà présente${already > 1 ? "s" : ""}`
              : null,
            failures.length > 0
              ? `${failures.length} en échec (${failures[0].reason}) — à réessayer`
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined,
        variant: failures.length ? "destructive" : undefined,
      });
      setAssignModalOpen(false);
      // Affiche la classe qu'on vient de configurer et rafraîchit sa liste.
      setSelectedSessionForAssign(assignClassSessionId);
      await loadClassSubjects(assignClassSessionId);
    } catch (err) {
      console.error("[affectation] erreur:", err);
      toast({
        title: "Erreur assignation",
        description: toMessage(err, "lors de l'assignation des matières"),
        variant: "destructive",
      });
    } finally {
      setAssignSubmitting(false);
    }
  };

  // ── Copie de matières depuis une autre salle ─────────────────────────────
  const copyTargetClassroom = classrooms.find(
    (c) => c.id === selectedSessionForAssign,
  );
  const copySourceCandidates = copyTargetClassroom
    ? getClassroomsForLevel(copyTargetClassroom.levelId).filter(
        (c) => c.id !== copyTargetClassroom.id,
      )
    : [];

  const openCopyModal = async () => {
    setCopySourceSessionId("");
    setCopySourceCounts({});
    setCopyModalOpen(true);
    const counts: Record<string, number> = {};
    await Promise.all(
      copySourceCandidates.map(async (classroom) => {
        try {
          const res = await fetch(
            `/api/class-subjects?classSessionId=${classroom.id}`,
            { credentials: "include" },
          );
          if (res.ok) counts[classroom.id] = ((await res.json()) as unknown[]).length;
        } catch {
          // décompte indisponible — la salle reste sélectionnable
        }
      }),
    );
    setCopySourceCounts(counts);
  };

  const handleCopySubjects = async () => {
    if (!copySourceSessionId || !selectedSessionForAssign) return;
    setCopySubmitting(true);
    try {
      const res = await fetch("/api/class-subjects/copy", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceClassSessionId: copySourceSessionId,
          targetClassSessionId: selectedSessionForAssign,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.message || `Échec de la copie (HTTP ${res.status})`,
        );
      }
      toast({
        title: "Matières copiées",
        description: `${data.copied} matière${data.copied > 1 ? "s" : ""} copiée${data.copied > 1 ? "s" : ""}, ${data.skipped} déjà présente${data.skipped > 1 ? "s" : ""}`,
      });
      setCopyModalOpen(false);
      await loadClassSubjects(selectedSessionForAssign);
    } catch (err) {
      console.error("[copie matières] erreur:", err);
      toast({
        title: "Erreur",
        description: toMessage(err, "lors de la copie des matières"),
        variant: "destructive",
      });
    } finally {
      setCopySubmitting(false);
    }
  };

  const cmp = (a: string | number, b: string | number, dir: SortDir) => {
    const r =
      typeof a === "number" && typeof b === "number"
        ? a - b
        : String(a).localeCompare(String(b), "fr", { numeric: true });
    return dir === "asc" ? r : -r;
  };

  const filteredLevels = levels
    .filter((l) => l.name.toLowerCase().includes(searchClass.toLowerCase()))
    .sort((a, b) => {
      if (!classSort) return 0;
      const val = (l: Level) => {
        if (classSort.col === "niveau") return l.niveau ?? "";
        if (classSort.col === "salles") return getClassroomsForLevel(l.id).length;
        if (classSort.col === "eleves") return getTotalStudentCountForLevel(l.id);
        return l.name;
      };
      return cmp(val(a), val(b), classSort.dir);
    });

  const levelName = (classTypeId?: string | null) =>
    levels.find((l) => l.id === classTypeId)?.name ?? "";

  const filteredSubjectParents = subjectParents
    .filter(
      (s) =>
        s.name.toLowerCase().includes(searchSubject.toLowerCase()) ||
        s.code.toLowerCase().includes(searchSubject.toLowerCase()),
    )
    .sort((a, b) => {
      if (!subjectSort) return 0;
      const val = (s: SubjectParent) => {
        if (subjectSort.col === "code") return s.code;
        if (subjectSort.col === "rubrique") return s.rubrique;
        if (subjectSort.col === "classe") return levelName(s.classTypeId) || "￿"; // "Toutes" en dernier
        return s.name;
      };
      return cmp(val(a), val(b), subjectSort.dir);
    });

  // Pagination du catalogue. La page effective est bornee a la derivation
  // plutot que corrigee apres coup : si la recherche reduit la liste sous la
  // page courante, l'affichage retombe sur la derniere page existante sans
  // qu'un effet ait a rattraper l'etat.
  // Changer le tri reordonne la liste entiere : rester page 4 ferait reprendre
  // la lecture au milieu d'un classement qu'on vient tout juste de demander.
  const handleSubjectSort = (next: TableSort | null) => {
    setSubjectSort(next);
    setSubjectPage(1);
  };

  const SUBJECTS_PER_PAGE = 25;
  const subjectPageCount = Math.max(
    1,
    Math.ceil(filteredSubjectParents.length / SUBJECTS_PER_PAGE),
  );
  const subjectCurrentPage = Math.min(subjectPage, subjectPageCount);
  const subjectRangeStart = (subjectCurrentPage - 1) * SUBJECTS_PER_PAGE;
  const pagedSubjectParents = filteredSubjectParents.slice(
    subjectRangeStart,
    subjectRangeStart + SUBJECTS_PER_PAGE,
  );
  // Classe (salle) choisie dans le modal + matières compatibles avec son niveau
  const assignSelectedClassroom = classrooms.find(
    (c) => c.id === assignClassSessionId,
  );
  // Niveau à filière → on peut rattacher les matières à une filière. Une
  // matière de filière ne concerne que les élèves de cette filière : sans
  // filière au niveau, aucun élève ne la verrait (RP-11c, hasTrack).
  const assignClassHasTrack =
    levels.find((l) => l.id === assignSelectedClassroom?.levelId)?.hasTrack ===
    true;
  const assignableSubjects = !assignSelectedClassroom
    ? []
    : subjectParents
        .filter(
          (s) =>
            !s.classTypeId || s.classTypeId === assignSelectedClassroom.levelId,
        )
        .filter((s) => {
          const q = assignSubjectSearch.trim().toLowerCase();
          return (
            !q ||
            s.name.toLowerCase().includes(q) ||
            s.code.toLowerCase().includes(q)
          );
        });
  const allCompatibleSubjectsSelected =
    assignableSubjects.length > 0 &&
    assignableSubjects.every((s) => assignSelectedSubjects.has(s.id));

  // La note maximale saisie diffère-t-elle de celle de la matière ? Si oui,
  // l'enregistrement écrira sur toutes les classes, pas seulement sur celle-ci.
  // C'est le seul champ de cet écran dont la portée dépasse la ligne éditée :
  // il demande donc un acquittement, comme la clôture d'étape.
  const globalMaxScorePending = (() => {
    if (!editCoeffClassSubject) return false;
    const raw = editMaxScoreGlobalValue.trim();
    if (raw === "") return false;
    const parsed = parseScore(raw);
    if (parsed == null || !Number.isFinite(parsed)) return false;
    return parsed !== editCoeffClassSubject.subjectMaxScore;
  })();

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="bg-white border border-neutral-200 rounded-lg overflow-hidden">
      {/* Une année archivée n'a plus aucune action : sans ce bandeau, les
          colonnes « Actions » vides se lisent comme une panne et non comme une
          règle. */}
      {isArchived && (
        <div
          role="status"
          className="flex items-start gap-3 border-b border-warning-border bg-warning-soft px-6 py-3 text-sm text-warning-ink"
        >
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-semibold">
              {yearName} est archivée — configuration en lecture seule.
            </span>{" "}
            Les étapes, classes et matières restent consultables, mais plus
            modifiables. Réactivez l&apos;année pour la modifier.
          </p>
        </div>
      )}
      <Tabs defaultValue="periods" className="w-full">
        <div className="px-6 pt-4">
          <TabsList className="bg-primary-50 rounded-lg p-1">
            <TabsTrigger
              value="periods"
              className="label-ui rounded-md text-neutral-600 data-[state=active]:bg-white data-[state=active]:text-primary-800 data-[state=active]:shadow-sm"
            >
              Étapes ({periods.length}/5)
            </TabsTrigger>
            <TabsTrigger
              value="classes"
              className="label-ui rounded-md text-neutral-600 data-[state=active]:bg-white data-[state=active]:text-primary-800 data-[state=active]:shadow-sm"
            >
              Classes ({levels.length})
            </TabsTrigger>
            <TabsTrigger
              value="subjects"
              className="label-ui rounded-md text-neutral-600 data-[state=active]:bg-white data-[state=active]:text-primary-800 data-[state=active]:shadow-sm"
            >
              Matières ({subjectParents.length})
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ═══════════════════ Onglet Étapes ═══════════════════════════════ */}
        {examMarker.dialog}
        <TabsContent value="periods" className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-neutral-600">
              {periods.length} / 5 étapes configurées
            </span>
            {!isArchived && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        onClick={() => setCreatePeriodModalOpen(true)}
                        disabled={periods.length >= 5}
                        className={
                          periods.length >= 5
                            ? "bg-neutral-200 text-neutral-500 cursor-not-allowed rounded-lg"
                            : "bg-primary-500 hover:bg-primary-600 text-white rounded-lg"
                        }
                      >
                        <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                        Nouvelle étape
                      </Button>
                    </span>
                  </TooltipTrigger>
                  {periods.length >= 5 && (
                    <TooltipContent>
                      <p>Maximum 5 étapes par année scolaire</p>
                    </TooltipContent>
                  )}
                </Tooltip>
              </TooltipProvider>
            )}
          </div>

          <div className={TABLE_WRAPPER_CLASS}>
            <table className="w-full">
              <caption className="sr-only">Étapes de l&apos;année scolaire : nom, statut et actions</caption>
              <thead>
                <tr className={TABLE_HEAD_ROW_CLASS}>
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-left w-[40%]`}
                  >
                    Nom
                  </th>
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-left w-[20%]`}
                  >
                    Statut
                  </th>
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-left w-[15%]`}
                  >
                    Examen blanc
                  </th>
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-center w-[25%]`}
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {periods.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-center text-neutral-500 text-sm"
                    >
                      Aucune étape — cliquez sur &laquo;&nbsp;Nouvelle
                      étape&nbsp;&raquo; pour commencer
                    </td>
                  </tr>
                ) : (
                  periods.map((period, index) => (
                    <tr
                      key={period.id}
                      className={`${index > 0 ? "border-t border-neutral-200" : ""} bg-white hover:bg-muted`}
                    >
                      <td className="px-4 py-3 text-neutral-900 text-sm font-semibold">
                        {period.name}
                      </td>
                      <td className="px-4 py-3">
                        {period.status === "open" ? (
                          <div className="inline-flex items-center gap-1.5 bg-success-soft text-success-ink px-2.5 py-1 rounded-md text-xs font-medium">
                            <UnlockIcon
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            Ouverte
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 bg-warning-soft text-warning-ink px-2.5 py-1 rounded-md text-xs font-medium">
                            <LockIcon className="h-3 w-3" aria-hidden="true" />
                            Clôturée
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {/* RS-06 / D3 : pose manuelle. Vaut pour toute l'année ; ne
                            change le calcul que des classes d'examen (RS-03). */}
                        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-700">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-primary"
                            checked={period.isExamBlanc === true}
                            disabled={isArchived || examMarker.busy}
                            onChange={(e) =>
                              void examMarker.request(
                                { kind: "step", id: period.id, label: period.name, next: e.target.checked },
                                onExamMarkerChanged,
                              )
                            }
                            aria-label={`Étape d'examen blanc : ${period.name}`}
                          />
                          <span className="sr-only sm:not-sr-only">Étape d&apos;examen blanc</span>
                        </label>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {!isArchived && (
                          <div className="inline-flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                period.status === "open"
                                  ? handleClosePeriod(period)
                                  : handleReopenPeriod(period)
                              }
                              className={`${LINK_BTN_CLASS} text-primary-500 focus-visible:outline-primary-500`}
                            >
                              {period.status === "open" ? "Clôturer" : "Réouvrir"}
                            </button>
                            {periods.length >= 2 && onMergePeriods && (
                              <>
                                <span
                                  className="text-neutral-300"
                                  aria-hidden="true"
                                >
                                  |
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openMergeDialog(period)}
                                  className={`${LINK_BTN_CLASS} text-primary focus-visible:outline-primary/30`}
                                >
                                  Fusionner
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* ═══════════════════ Onglet Classes ══════════════════════════════ */}
        <TabsContent value="classes" className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-sm font-medium text-neutral-600">
                {levels.length} niveaux · {totalClassrooms}{" "}
                {totalClassrooms === 1 ? "salle" : "salles"}
              </span>
              {!isArchived && (
                <p className="mt-0.5 text-xs text-neutral-500">
                  Les niveaux sont ceux du MENFP : ils ne se créent ni ne se
                  suppriment. Ce qui se configure ici, ce sont leurs salles.
                </p>
              )}
            </div>
            <div className="relative">
              <SearchIcon
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400"
                aria-hidden="true"
              />
              <Input
                id="year-search-class"
                placeholder="Rechercher une classe..."
                value={searchClass}
                onChange={(e) => setSearchClass(e.target.value)}
                className={`${INPUT_CLASS} pl-9 focus-visible:border-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/20`}
                aria-label="Rechercher une classe"
              />
            </div>
          </div>

          <div className={TABLE_WRAPPER_CLASS}>
            <table className="w-full">
              <caption className="sr-only">Niveaux et salles de l&apos;année, avec leurs effectifs</caption>
              <thead>
                <tr className={TABLE_HEAD_ROW_CLASS}>
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-left w-[4%]`}
                  ></th>
                  <SortableTH label="Nom" col="nom" sort={classSort} setter={setClassSort} className="w-[12%]" />
                  <SortableTH label="Niveau" col="niveau" sort={classSort} setter={setClassSort} className="w-[22%]" />
                  <SortableTH label="Salles" col="salles" sort={classSort} setter={setClassSort} className="w-[18%]" />
                  <SortableTH label="Élèves" col="eleves" sort={classSort} setter={setClassSort} className="w-[18%]" />
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-center w-[26%]`}
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Deux états vides distincts : « l'école n'a aucun niveau »
                    et « la recherche ne donne rien » ne sont pas le même fait,
                    et un tableau qui n'affiche rien du tout se lit comme une
                    panne. C'est le seul des trois tableaux qui n'avait pas de
                    garde de longueur nulle. */}
                {filteredLevels.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-neutral-500 text-sm"
                    >
                      {searchClass.trim() !== "" ? (
                        <>
                          Aucun niveau ne correspond à «&nbsp;{searchClass}
                          &nbsp;».{" "}
                          <button
                            type="button"
                            onClick={() => setSearchClass("")}
                            className={`${LINK_BTN_CLASS} text-primary-500 focus-visible:outline-primary-500`}
                          >
                            Effacer la recherche
                          </button>
                        </>
                      ) : (
                        "Aucun niveau configuré pour cette année."
                      )}
                    </td>
                  </tr>
                )}
                {filteredLevels.map((level, levelIndex) => {
                  const levelClassrooms = getClassroomsForLevel(level.id);
                  const isExpanded = expandedLevels.has(level.id);
                  const hasClassrooms = levelClassrooms.length > 0;
                  const totalStudents = getTotalStudentCountForLevel(level.id);
                  return (
                    <React.Fragment key={`level-${level.id}`}>
                      <tr
                        className={`${levelIndex > 0 ? "border-t border-neutral-200" : ""} bg-white hover:bg-muted`}
                      >
                        <td className="px-4 py-3">
                          {hasClassrooms && (
                            <button
                              type="button"
                              onClick={() => toggleLevelExpansion(level.id)}
                              aria-label={
                                isExpanded
                                  ? `Masquer les classes de ${level.name}`
                                  : `Afficher les classes de ${level.name}`
                              }
                              aria-expanded={isExpanded}
                              className="flex items-center justify-center text-primary-500 hover:bg-neutral-100 rounded p-1 focus-visible:outline-2 focus-visible:outline-primary-500"
                            >
                              {isExpanded ? (
                                <ChevronDownIcon
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronRightIcon
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-neutral-900 text-sm font-semibold">
                          {level.name}
                        </td>
                        <td className="px-4 py-3 text-neutral-600 text-sm">
                          {level.niveau}
                        </td>
                        {/* « 3 filières » comptait en réalité des salles, comme
                            le montrent les lignes dépliées juste en dessous.
                            Un niveau NS3 n'a pas de filières à lui : ce sont
                            ses élèves qui en ont une chacun. */}
                        <td className="px-4 py-3 text-neutral-600 text-sm">
                          {`${levelClassrooms.length} ${
                            levelClassrooms.length === 1 ? "salle" : "salles"
                          }`}
                        </td>
                        <td className="px-4 py-3 text-neutral-600 text-sm">
                          {totalStudents}{" "}
                          {totalStudents === 1 ? "élève" : "élèves"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {!isArchived && (
                            <RowActions
                              actions={[
                                {
                                  key: "add-classroom",
                                  // « Ajouter filière » pour NS3/NS4 : le
                                  // formulaire ouvert ne demande qu'une lettre
                                  // de salle, et une salle n'a pas de filière.
                                  // Un seul libellé, celui des autres niveaux.
                                  label: "Ajouter salle",
                                  icon: (
                                    <PlusIcon
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                  ),
                                  onClick: onAddClassroom
                                    ? () => handleAddClassroom(level)
                                    : undefined,
                                },
                                {
                                  key: "edit-level",
                                  label: "Modifier",
                                  onClick: onEditLevel
                                    ? () => handleEditLevel(level)
                                    : undefined,
                                },
                                {
                                  key: "delete-level",
                                  label: "Supprimer",
                                  tone: "destructive",
                                  onClick: onDeleteLevel
                                    ? () => handleDeleteLevel(level)
                                    : undefined,
                                },
                              ]}
                            />
                          )}
                        </td>
                      </tr>
                      {isExpanded &&
                        levelClassrooms.map((classroom) => {
                          const studentCount = getStudentCountForClassroom(
                            classroom.id,
                          );
                          return (
                            <tr
                              key={`classroom-${classroom.id}`}
                              className="border-t border-neutral-200 bg-neutral-50 hover:bg-neutral-100"
                            >
                              <td className="px-4 py-3"></td>
                              <td className="pl-8 pr-4 py-3 text-neutral-900 text-sm">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="text-neutral-400"
                                    aria-hidden="true"
                                  >
                                    └
                                  </span>
                                  {/* Une salle, et rien d'autre. Ces lignes
                                      portaient un badge « Filière » pour NS3/NS4
                                      alors que la valeur affichée était
                                      « NS3 A » — le niveau de la ligne parente
                                      répété, suivi d'une LETTRE DE SALLE
                                      annoncée comme une filière. Une salle n'a
                                      pas de filière (elle vit sur
                                      `Enrollment.trackId`, et une même salle en
                                      héberge plusieurs), et répéter le niveau
                                      sous son propre niveau n'apprend rien.
                                      Reste la lettre, dans le badge monospace
                                      de la colonne Salle. */}
                                  <div className="flex items-center gap-2">
                                    <span className="bg-neutral-100 text-neutral-600 px-2 py-0.5 rounded text-xs font-medium">
                                      Salle
                                    </span>
                                    {classroom.salle ? (
                                      <span className="inline-flex items-center justify-center rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                                        {classroom.salle}
                                      </span>
                                    ) : (
                                      <span className="italic text-neutral-500">
                                        sans lettre
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              {/* Niveau et catégorie appartiennent a la ligne
                                  parente : une salle n'en porte pas. Deux
                                  cellules vides valent mieux que deux tirets
                                  dans la colonne la plus balayee du tableau. */}
                              <td className="px-4 py-3"></td>
                              <td className="px-4 py-3"></td>
                              <td className="px-4 py-3 text-neutral-600 text-sm">
                                {studentCount}{" "}
                                {studentCount === 1 ? "élève" : "élèves"}
                              </td>
                              <td className="px-4 py-3 text-center">
                                {!isArchived && (
                                  <RowActions
                                    actions={[
                                      {
                                        key: "edit-classroom",
                                        label: "Modifier",
                                        onClick: onEditClassroom
                                          ? () =>
                                              handleEditClassroom(
                                                classroom,
                                                level,
                                              )
                                          : undefined,
                                      },
                                      {
                                        key: "delete-classroom",
                                        label: "Supprimer",
                                        tone: "destructive",
                                        onClick: onDeleteClassroom
                                          ? () =>
                                              handleDeleteClassroom(
                                                classroom,
                                                level,
                                              )
                                          : undefined,
                                      },
                                    ]}
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* ═══════════════════ Onglet Matières ═════════════════════════════ */}
        <TabsContent value="subjects" className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant="secondary"
                className="bg-primary-50 text-primary-800 text-xs font-medium px-2.5 py-1"
              >
                {subjectParents.length} matières
              </Badge>
              <Badge
                variant="secondary"
                className="bg-primary-50 text-primary-800 text-xs font-medium px-2.5 py-1"
              >
                {subjectChildren.length} sous-matières
              </Badge>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative">
                <SearchIcon
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400"
                  aria-hidden="true"
                />
                <Input
                  id="year-search-subject"
                  placeholder="Rechercher une matière..."
                  value={searchSubject}
                  onChange={(e) => {
                    setSearchSubject(e.target.value);
                    setSubjectPage(1);
                  }}
                  className={`${INPUT_CLASS} pl-9 focus-visible:border-primary-500 focus-visible:ring-2 focus-visible:ring-primary-500/20`}
                  aria-label="Rechercher une matière"
                />
              </div>
              {!isArchived && (
                <div className="flex items-center gap-2">
                  {/* L'action primaire cree en place : CreateSubjectParentModal
                      etait montee et son handler cable, mais aucun declencheur
                      ne l'ouvrait. Le seul chemin offert etait un bouton a
                      icone « + » qui quittait l'ecran — promesse rompue, et
                      perte de l'onglet, du tri, de la recherche et des
                      accordeons au passage. */}
                  {onAddSubjectParent && (
                    <Button
                      onClick={() => setCreateSubjectParentModalOpen(true)}
                      className={BTN_PRIMARY_CLASS}
                    >
                      <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                      Nouvelle matière
                    </Button>
                  )}
                  {/* La gestion avancee du catalogue vit ailleurs : lien
                      secondaire, sans icone « + », et le libelle annonce le
                      depart. Navigation cliente : un <a> rechargeait la page
                      entiere. */}
                  <Link
                    href="/admin/settings"
                    className={`${LINK_BTN_CLASS} text-primary-500 focus-visible:outline-primary-500 px-2`}
                  >
                    Gérer le catalogue
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Légende des rubriques. Elle est ici parce que c'est le seul
              endroit de l'application où l'on décide de la rubrique d'une
              matière — et donc du poids de ses notes sur le bulletin.
              Pondération : BR-001, docs/CALCUL-BULLETIN.md. */}
          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1.5 rounded-lg bg-primary-50 px-4 py-3 text-sm">
            <dt className="text-xs font-medium uppercase tracking-wide text-neutral-600">
              Poids sur le bulletin
            </dt>
            {(
              [
                ["R1", r1Count],
                ["R2", r2Count],
                ["R3", r3Count],
              ] as const
            ).map(([code, count]) => (
              <dd key={code} className="flex items-baseline gap-1.5">
                <span className="font-semibold text-primary-800">{code}</span>
                <span className="tabular-nums font-semibold text-primary-800">
                  {rubriqueShare(code)}
                </span>
                <span className="text-neutral-600">
                  de la moyenne · {count}{" "}
                  {count > 1 ? "matières" : "matière"}
                </span>
              </dd>
            ))}
          </dl>

          <div className={TABLE_WRAPPER_CLASS}>
            <table className="w-full">
              <caption className="sr-only">Catalogue des matières et sous-matières, avec leur rubrique et leur poids sur le bulletin</caption>
              <thead>
                <tr className={TABLE_HEAD_ROW_CLASS}>
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-left w-[4%]`}
                  ></th>
                  <SortableTH label="Code" col="code" sort={subjectSort} setter={handleSubjectSort} className="w-[12%]" />
                  <SortableTH label="Nom" col="nom" sort={subjectSort} setter={handleSubjectSort} className="w-[30%]" />
                  <SortableTH label="Rubrique" col="rubrique" sort={subjectSort} setter={handleSubjectSort} className="w-[15%]" />
                  <SortableTH label="Classe" col="classe" sort={subjectSort} setter={handleSubjectSort} className="w-[15%]" />
                  <th
                    scope="col"
                    className={`${TH_CLASS} px-4 py-3 text-center w-[24%]`}
                  >
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredSubjectParents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-neutral-500 text-sm"
                    >
                      Aucune matière — utilisez &laquo;&nbsp;Nouvelle
                      matière&nbsp;&raquo; pour en ajouter
                    </td>
                  </tr>
                ) : (
                  pagedSubjectParents.map((parent, parentIndex) => {
                    const children = subjectChildren.filter(
                      (c) => c.parentId === parent.id,
                    );
                    const isExpanded = expandedSubjects.has(parent.id);
                    const hasChildren = children.length > 0;
                    return (
                      <React.Fragment key={parent.id}>
                        <tr
                          className={`${parentIndex > 0 ? "border-t border-neutral-200" : ""} bg-white hover:bg-muted`}
                        >
                          <td className="px-4 py-3">
                            {hasChildren && (
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSubjectExpansion(parent.id)
                                }
                                aria-label={
                                  isExpanded
                                    ? `Masquer les sous-matières de ${parent.name}`
                                    : `Afficher les sous-matières de ${parent.name}`
                                }
                                aria-expanded={isExpanded}
                                className="flex items-center justify-center text-primary-500 hover:bg-neutral-100 rounded p-1 focus-visible:outline-2 focus-visible:outline-primary-500"
                              >
                                {isExpanded ? (
                                  <ChevronDownIcon
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ChevronRightIcon
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-neutral-900 uppercase">
                            {parent.code}
                          </td>
                          <td className="px-4 py-3 text-neutral-900 text-sm font-semibold">
                            {parent.name}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              className={`text-xs font-medium border-0 tabular-nums ${RUBRIQUE_BADGE_CLASS}`}
                            >
                              {parent.rubrique}
                              {rubriqueShare(parent.rubrique) &&
                                ` · ${rubriqueShare(parent.rubrique)}`}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-neutral-900 text-sm">
                            {levels.find((l) => l.id === parent.classTypeId)
                              ?.name ?? (
                              <span className="text-neutral-400 italic text-xs">
                                Toutes
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {!isArchived && (
                              <RowActions
                                actions={[
                                  {
                                    key: "add-child",
                                    label: "+ Sous-matière",
                                    onClick: onAddSubjectChild
                                      ? () => handleAddSubjectChild(parent)
                                      : undefined,
                                  },
                                  {
                                    key: "edit-subject",
                                    label: "Modifier",
                                    onClick: onEditSubjectParent
                                      ? () => handleEditSubjectParent(parent)
                                      : undefined,
                                  },
                                  {
                                    key: "delete-subject",
                                    label: "Supprimer",
                                    tone: "destructive",
                                    onClick: onDeleteSubjectParent
                                      ? () => handleDeleteSubjectParent(parent)
                                      : undefined,
                                  },
                                ]}
                              />
                            )}
                          </td>
                        </tr>
                        {isExpanded &&
                          children.map((child) => (
                            <tr
                              key={child.id}
                              className="border-t border-neutral-200 bg-neutral-50 hover:bg-neutral-100"
                            >
                              <td className="px-4 py-3"></td>
                              <td className="pl-10 pr-4 py-3 font-mono text-xs font-semibold text-neutral-600 uppercase">
                                <div className="flex items-center gap-2">
                                  <span
                                    className="text-neutral-400"
                                    aria-hidden="true"
                                  >
                                    └
                                  </span>
                                  {child.code}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-neutral-900 text-sm">
                                <span className="inline-flex items-center gap-2">
                                  {child.name}
                                  {child.isExam && (
                                    <span
                                      className="rounded border border-info-border bg-info-soft px-1.5 py-0.5 text-2xs font-semibold uppercase text-info-ink"
                                      title="Sous-matière d'examen : se modifie dans le référentiel des matières (vaut pour toutes les années du niveau)."
                                    >
                                      examen
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="px-4 py-3"></td>
                              <td className="px-4 py-3"></td>
                              <td className="px-4 py-3">
                                {!isArchived && (
                                  <RowActions
                                    actions={[
                                      {
                                        key: "edit-child",
                                        label: "Modifier",
                                        onClick: onEditSubjectChild
                                          ? () => handleEditSubjectChild(child)
                                          : undefined,
                                      },
                                      {
                                        key: "delete-child",
                                        label: "Supprimer",
                                        tone: "destructive",
                                        onClick: onDeleteSubjectChild
                                          ? () =>
                                              handleDeleteSubjectChild(child)
                                          : undefined,
                                      },
                                    ]}
                                  />
                                )}
                              </td>
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Le controle vit dans l'enveloppe du tableau, sous son dernier
                filet : il appartient au tableau, pas a l'onglet. */}
            <Pagination
              page={subjectCurrentPage}
              pageCount={subjectPageCount}
              onPageChange={setSubjectPage}
              rangeStart={subjectRangeStart + 1}
              rangeEnd={subjectRangeStart + pagedSubjectParents.length}
              total={filteredSubjectParents.length}
              label="Pagination du catalogue des matières"
              unit={
                searchSubject.trim() !== ""
                  ? "matières trouvées"
                  : "matières"
              }
            />
          </div>

          {/* ── Affectation aux classes ────────────────────────────────── */}
          <div className="mt-8 pt-8 border-t border-neutral-200">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className={SECTION_HEADER_TITLE_CLASS}>
                  {copyTargetClassroom
                    ? `Matières de ${copyTargetClassroom.name}`
                    : "Affectation aux classes"}
                </h3>
                <p className={SECTION_HEADER_SUBTITLE_CLASS}>
                  {copyTargetClassroom
                    ? "Coefficient et note maximale de chaque matière pour cette classe"
                    : "Choisissez une classe pour voir et modifier ses matières"}
                </p>
              </div>
              {!isArchived &&
                subjectParents.length > 0 &&
                classrooms.length > 0 && (
                  <div className="flex items-center gap-2">
                    {selectedSessionForAssign &&
                      copySourceCandidates.length > 0 && (
                        <Button
                          variant="outline"
                          onClick={openCopyModal}
                          className={BTN_OUTLINE_CLASS}
                        >
                          <CopyIcon
                            className="mr-2 h-4 w-4"
                            aria-hidden="true"
                          />
                          Copier depuis une autre salle
                        </Button>
                      )}
                    <Button
                      onClick={openAssignModal}
                      className={BTN_PRIMARY_CLASS}
                    >
                      <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                      Assigner des matières
                    </Button>
                  </div>
                )}
            </div>

            <div className="mb-4 max-w-xs">
              <Label htmlFor="year-class-selector" className="sr-only">
                Voir les matières d&apos;une classe
              </Label>
              <select
                id="year-class-selector"
                value={selectedSessionForAssign}
                onChange={(e) => handleSessionChangeForAssign(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm text-neutral-900 bg-white focus-visible:border-primary-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
              >
                <option value="">
                  — Voir les matières d&apos;une classe —
                </option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {selectedSessionForAssign &&
              (loadingClassSubjects ? (
                <p className="text-sm text-neutral-500" role="status">
                  Chargement des matières de la classe…
                </p>
              ) : (
                <div className={TABLE_WRAPPER_CLASS}>
                  {/* Une seule région d'annonce pour toutes les lignes (A3). */}
                  <p className="sr-only" aria-live="polite">
                    {annonceEnseignant}
                  </p>
                  {/* Défilement horizontal : la colonne Enseignant élargit le tableau (A8). */}
                  <div className="overflow-x-auto cpmsl-scroll">
                  <table className="w-full">
                    <caption className="sr-only">Matières assignées à la classe sélectionnée, avec coefficient, note maximale et enseignant</caption>
                    <thead>
                      <tr className={TABLE_HEAD_ROW_CLASS}>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-left`}
                        >
                          Code
                        </th>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-left`}
                        >
                          Matière
                        </th>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-left`}
                        >
                          Rubrique
                        </th>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-left`}
                        >
                          Rattachement
                        </th>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-right`}
                        >
                          Coefficient
                        </th>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-right`}
                        >
                          Note maximale
                        </th>
                        {showExamColumn && (
                          <th
                            scope="col"
                            className={`${TH_CLASS} px-4 py-2.5 text-left`}
                          >
                            Examen
                          </th>
                        )}
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-left`}
                        >
                          Enseignant
                        </th>
                        <th
                          scope="col"
                          className={`${TH_CLASS} px-4 py-2.5 text-left`}
                        >
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {classSubjects.length === 0 ? (
                        <tr>
                          <td
                            colSpan={showExamColumn ? 9 : 8}
                            className="px-4 py-6 text-center text-neutral-500 text-sm"
                          >
                            <p>Aucune matière assignée à cette classe</p>
                            {!isArchived && copySourceCandidates.length > 0 && (
                              <button
                                type="button"
                                onClick={openCopyModal}
                                className={`${LINK_BTN_CLASS} mt-2 text-primary-500 focus-visible:outline-primary-500 inline-flex items-center gap-1.5`}
                              >
                                <CopyIcon
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Copier les matières d&apos;une autre salle
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        classSubjectRows.map((cs, i) => {
                          const examGroup = examGroupBySubject.get(cs.subjectId);
                          return (
                            <tr
                              key={cs.id}
                              className={`${i > 0 ? "border-t border-neutral-200" : ""} bg-white hover:bg-muted`}
                            >
                              <td className="px-4 py-3 font-mono text-xs font-semibold text-neutral-900 uppercase">
                                {cs.subjectCode}
                              </td>
                              <td className="px-4 py-3 text-sm font-semibold text-neutral-900">
                                {cs.subjectName}
                              </td>
                              <td className="px-4 py-3">
                                {cs.rubriqueCode ? (
                                  <span
                                    className={`px-2 py-0.5 rounded text-xs font-bold tabular-nums ${RUBRIQUE_BADGE_CLASS}`}
                                  >
                                    {cs.rubriqueCode}
                                    {rubriqueShare(cs.rubriqueCode) &&
                                      ` · ${rubriqueShare(cs.rubriqueCode)}`}
                                  </span>
                                ) : (
                                  <span
                                    className="text-neutral-500"
                                    title="Sans rubrique, cette matière n'apparaîtra pas sur le bulletin."
                                  >
                                    Aucune
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {cs.trackCode ? (
                                  <span className="px-2 py-0.5 rounded text-xs font-bold bg-info-soft text-info-ink border border-info-border">
                                    Examen · {cs.trackCode}
                                  </span>
                                ) : (
                                  <span className="text-xs text-neutral-500">
                                    Tronc commun
                                  </span>
                                )}
                              </td>
                              {/* La valeur affichee est celle qui s'applique
                                  reellement a cette classe : la surcharge si
                                  elle existe, sinon la valeur heritee de la
                                  matiere. Afficher l'heritee alors qu'une
                                  surcharge est posee rendait le reglage
                                  invisible — et donc invrifiable — sur l'ecran
                                  meme qui sert a le poser. */}
                              <td className="px-4 py-3 text-right text-sm tabular-nums text-neutral-900">
                                <div className="flex flex-col items-end">
                                  <span className="font-semibold">
                                    {cs.coefficientOverride ?? cs.coefficient}
                                  </span>
                                  {cs.coefficientOverride != null && (
                                    <span className="text-xs font-normal text-neutral-500">
                                      hérité : {cs.coefficient}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right text-sm tabular-nums text-neutral-900">
                                <div className="flex flex-col items-end">
                                  <span className="font-semibold">
                                    {cs.maxScoreOverride ??
                                      (cs.subjectMaxScore || "—")}
                                  </span>
                                  {cs.maxScoreOverride != null && (
                                    <span className="text-xs font-normal text-neutral-500">
                                      {cs.trackCode
                                        ? `filière ${cs.trackCode} · matière : ${cs.subjectMaxScore}`
                                        : `matière : ${cs.subjectMaxScore}`}
                                    </span>
                                  )}
                                </div>
                              </td>
                              {showExamColumn && examGroup && examGroup.members[0].id === cs.id && (
                                <td className="px-4 py-3 align-top" rowSpan={examGroup.members.length}>
                                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-700">
                                    <input
                                      type="checkbox"
                                      className="h-4 w-4 accent-primary"
                                      checked={examGroup.state === "checked"}
                                      ref={(el) => {
                                        if (el) el.indeterminate = examGroup.state === "mixed";
                                      }}
                                      disabled={isArchived || examMarker.busy}
                                      onChange={() =>
                                        void examMarker.requestSubject(examGroup, () => {
                                          void loadClassSubjects(selectedSessionForAssign);
                                          onExamMarkerChanged?.();
                                        })
                                      }
                                      aria-label={
                                        examGroup.members.length > 1
                                          ? `Matière d'examen : ${examGroup.label}, ${examGroup.members.length} filières`
                                          : `Matière d'examen : ${examGroup.label}`
                                      }
                                    />
                                    <span className="sr-only sm:not-sr-only">
                                      Matière d&apos;examen
                                      {examGroup.members.length > 1 && ` (${examGroup.members.length} filières)`}
                                    </span>
                                  </label>
                                  {mixedMention(examGroup) && (
                                    <p className="mt-1 text-xs text-neutral-600">
                                      {mixedMention(examGroup)}
                                    </p>
                                  )}
                                </td>
                              )}
                              <td className="px-4 py-3 align-top">
                                <AffectationEnseignantCell
                                  classSubjectId={cs.id}
                                  matiere={cs.subjectName}
                                  trackCode={cs.trackCode ?? null}
                                  salle={copyTargetClassroom?.name ?? ""}
                                  teacherId={cs.teacherId}
                                  fiches={fichesEnseignants}
                                  erreurFiches={erreurFichesEnseignants}
                                  isArchived={Boolean(isArchived)}
                                  onEnregistre={handleEnseignantEnregistre}
                                  onAnnonce={annoncerEnseignant}
                                />
                              </td>
                              <td className="px-4 py-3">
                                {!isArchived && (
                                  <button
                                    type="button"
                                    onClick={() => openEditCoeffModal(cs)}
                                    className={`${LINK_BTN_CLASS} text-primary-500 focus-visible:outline-primary-500`}
                                  >
                                    Modifier
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                  </div>
                </div>
              ))}

            {!selectedSessionForAssign && (
              <div className="px-6 py-6 text-center text-sm text-neutral-500 bg-neutral-50 rounded-lg border border-neutral-200">
                Sélectionnez une classe pour voir ses matières assignées
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* ═══════════════════ Modal Barème et coefficient ════════════════════ */}
      <Dialog open={editCoeffModalOpen} onOpenChange={setEditCoeffModalOpen}>
        <DialogContent className="bg-white rounded-xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-bold text-primary-800">
              Barème et coefficient
            </DialogTitle>
            <DialogDescription className="text-sm text-neutral-500">
              {editCoeffClassSubject?.subjectName}
              {copyTargetClassroom ? ` — ${copyTargetClassroom.name}` : ""}
            </DialogDescription>
          </DialogHeader>

          {editCoeffClassSubject && (
            <div className="space-y-4 py-2">
              <div className="bg-primary-50 rounded-lg px-4 py-3">
                <p className="text-xs text-neutral-500 mb-0.5">
                  Coefficient hérité de la matière
                </p>
                <p className="text-base font-bold tabular-nums text-primary-800">
                  {editCoeffClassSubject.coefficient}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="coeff-override-value"
                  className={FIELD_LABEL_CLASS}
                >
                  Coefficient pour cette classe
                </Label>
                <Input
                  id="coeff-override-value"
                  type="number"
                  step="0.5"
                  inputMode="decimal"
                  value={editCoeffValue}
                  onChange={(e) => setEditCoeffValue(e.target.value)}
                  placeholder={String(editCoeffClassSubject.coefficient)}
                  className={INPUT_CLASS}
                />
                <p className="text-xs text-neutral-500">
                  Laisser vide pour garder le coefficient de la matière (
                  {editCoeffClassSubject.coefficient}).
                </p>
              </div>

              {/* Note max propre à cette affectation (par filière) — pour les
                  matières sans sous-matières (sinon ce sont les sections qui
                  pilotent le total). */}
              {!editCoeffClassSubject.hasSections && (
                <div className="space-y-1.5">
                  <Label htmlFor="max-override-value" className={FIELD_LABEL_CLASS}>
                    Note max de cette affectation
                    {editCoeffClassSubject.trackCode && (
                      <span className="ml-2 rounded border border-info-border bg-info-soft px-1.5 py-0.5 text-xs font-medium text-info-ink">
                        Filière {editCoeffClassSubject.trackCode}
                      </span>
                    )}
                  </Label>
                  <Input
                    id="max-override-value"
                    type="number"
                    step="1"
                    min="0"
                    inputMode="decimal"
                    value={editMaxScoreOverrideValue}
                    onChange={(e) => setEditMaxScoreOverrideValue(e.target.value)}
                    placeholder={`Défaut : ${editCoeffClassSubject.subjectMaxScore}`}
                    className={INPUT_CLASS}
                  />
                  <p className="text-xs text-neutral-500">
                    Laisser vide = note max de la matière ({editCoeffClassSubject.subjectMaxScore}).
                    Sinon, cette note max ne s&apos;applique qu&apos;à cette affectation
                    {editCoeffClassSubject.trackCode ? ` (filière ${editCoeffClassSubject.trackCode})` : ""}.
                  </p>
                </div>
              )}

              {/* La note maximale de la matière est une donnée d'école, pas
                  d'affectation : la modifier ici la change pour toutes les
                  classes, donc pour tous les bulletins. Elle est repliée par
                  défaut pour qu'on ne l'atteigne jamais par accident depuis la
                  ligne d'une classe. */}
              <details className="group rounded-lg border border-neutral-200">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-neutral-900 marker:content-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                  <ChevronRightIcon
                    className="h-4 w-4 shrink-0 text-neutral-500 transition-transform group-open:rotate-90"
                    aria-hidden="true"
                  />
                  Modifier la note maximale pour toutes les classes
                </summary>
                <div className="space-y-1.5 border-t border-neutral-200 px-4 py-3">
                  <div className="rounded-md bg-warning-soft px-3 py-2 text-xs text-warning-ink">
                    Cette note maximale appartient à la matière, pas à{" "}
                    {copyTargetClassroom?.name ?? "cette classe"}. La changer la
                    change pour toutes les classes où{" "}
                    {editCoeffClassSubject.subjectName} est enseignée, et pour
                    les bulletins de chacune.
                  </div>
                  <Label htmlFor="global-max-score" className={FIELD_LABEL_CLASS}>
                    Note maximale de {editCoeffClassSubject.subjectName}
                  </Label>
                  <Input
                    id="global-max-score"
                    type="number"
                    step="1"
                    min="0"
                    inputMode="decimal"
                    value={editMaxScoreGlobalValue}
                    onChange={(e) => setEditMaxScoreGlobalValue(e.target.value)}
                    placeholder={`Actuelle : ${editCoeffClassSubject.subjectMaxScore}`}
                    className={INPUT_CLASS}
                  />
                  <p className="text-xs text-neutral-500">
                    C&apos;est la note sur laquelle la matière est notée au
                    bulletin. Laisser vide pour ne rien changer.
                  </p>
                  {globalMaxScorePending && (
                    <label className="mt-2 flex items-start gap-2 text-xs text-neutral-900">
                      <input
                        type="checkbox"
                        checked={globalMaxAcknowledged}
                        onChange={(e) =>
                          setGlobalMaxAcknowledged(e.target.checked)
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
                      />
                      <span>
                        Je comprends que la note maximale de{" "}
                        {editCoeffClassSubject.subjectName} change pour toutes
                        les classes où elle est enseignée, et pour leurs
                        bulletins.
                      </span>
                    </label>
                  )}
                </div>
              </details>
            </div>
          )}

          <DialogFooter className="sm:items-center">
            {globalMaxScorePending && !globalMaxAcknowledged && (
              <p className="mr-auto text-xs text-warning-ink">
                Acquittez la note maximale pour pouvoir enregistrer.
              </p>
            )}
            <Button
              variant="outline"
              onClick={() => setEditCoeffModalOpen(false)}
              disabled={editCoeffSubmitting}
              className={BTN_OUTLINE_CLASS}
            >
              Annuler
            </Button>
            <Button
              onClick={handleSaveCoeffOverride}
              disabled={
                editCoeffSubmitting ||
                (globalMaxScorePending && !globalMaxAcknowledged)
              }
              className={BTN_DIALOG_PRIMARY_CLASS}
            >
              {editCoeffSubmitting ? "En cours..." : "Enregistrer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══════════════════ Modal Assignation de matières à une classe ═════ */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="bg-white rounded-xl max-w-lg max-h-[85vh] overflow-y-auto cpmsl-scroll">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-bold text-primary-800">
              Assigner des matières à une classe
            </DialogTitle>
            <DialogDescription className="text-sm text-neutral-500">
              Choisissez la classe, puis sélectionnez les matières à lui
              assigner.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Classe */}
            <div className="space-y-1.5">
              <Label htmlFor="assign-class-select" className={FIELD_LABEL_CLASS}>
                Classe{" "}
                <span className="text-error" aria-label="obligatoire">
                  *
                </span>
              </Label>
              <select
                id="assign-class-select"
                value={assignClassSessionId}
                onChange={(e) => handleAssignClassChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm text-neutral-900 bg-white focus-visible:border-primary-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                required
                aria-required="true"
              >
                <option value="">Sélectionner une classe</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Rattachement filière — uniquement pour les niveaux à filière */}
            {assignClassHasTrack && (
              <div className="space-y-1.5">
                <Label htmlFor="assign-track-select" className={FIELD_LABEL_CLASS}>
                  Rattachement
                  <span className="ml-2 text-xs text-neutral-500 font-normal">
                    — niveau à filière
                  </span>
                </Label>
                <select
                  id="assign-track-select"
                  value={assignTrackId}
                  onChange={(e) => setAssignTrackId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm text-neutral-900 bg-white focus-visible:border-primary-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
                >
                  <option value="">
                    Tronc commun — tous les élèves de la salle
                  </option>
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      Examen officiel — filière {t.code} ({t.name})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-neutral-500 mt-1.5">
                  {assignTrackId
                    ? "Ces matières ne concerneront que les élèves de cette filière."
                    : "Ces matières concerneront tous les élèves de la salle, quelle que soit leur filière."}
                </p>
              </div>
            )}

            {/* Matières */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className={FIELD_LABEL_CLASS}>
                  Matières{" "}
                  <span className="text-error" aria-label="obligatoire">
                    *
                  </span>
                  <span className="ml-2 text-xs text-neutral-500 font-normal">
                    ({assignSelectedSubjects.size} sélectionnée
                    {assignSelectedSubjects.size > 1 ? "s" : ""})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={toggleSelectAllSubjects}
                  className="text-xs text-primary-800 font-medium hover:underline disabled:text-neutral-400 disabled:no-underline focus-visible:outline-2 focus-visible:outline-primary-800"
                  disabled={assignableSubjects.length === 0}
                >
                  {allCompatibleSubjectsSelected
                    ? "Tout désélectionner"
                    : "Tout sélectionner"}
                </button>
              </div>

              {/* Recherche */}
              <div className="relative mb-2">
                <SearchIcon
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400"
                  aria-hidden="true"
                />
                <Input
                  placeholder="Rechercher par nom ou code..."
                  value={assignSubjectSearch}
                  onChange={(e) => setAssignSubjectSearch(e.target.value)}
                  className={`${INPUT_CLASS} pl-9`}
                  disabled={!assignClassSessionId}
                  aria-label="Rechercher une matière"
                />
              </div>

              <div className="border border-neutral-200 rounded-lg overflow-auto max-h-60 cpmsl-scroll">
                {!assignClassSessionId ? (
                  <p className="p-6 text-center text-sm text-neutral-500">
                    Choisissez d&apos;abord une classe ci-dessus.
                  </p>
                ) : assignableSubjects.length === 0 ? (
                  <p className="p-6 text-center text-sm text-neutral-500">
                    {subjectParents.length === 0
                      ? "Aucune matière disponible"
                      : assignSubjectSearch.trim()
                        ? "Aucune matière ne correspond à la recherche"
                        : "Aucune matière compatible avec le niveau de cette classe"}
                  </p>
                ) : (
                  assignableSubjects.map((s, i) => {
                    const checked = assignSelectedSubjects.has(s.id);
                    const inputId = `assign-subject-${s.id}`;
                    return (
                      <label
                        key={s.id}
                        htmlFor={inputId}
                        className={`
                        flex items-center gap-3 px-4 py-2.5 cursor-pointer
                        ${i > 0 ? "border-t border-neutral-200" : ""}
                        ${checked ? "bg-primary-50" : "bg-white hover:bg-muted"}
                      `}
                      >
                        <input
                          id={inputId}
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAssignSubject(s.id)}
                          className="h-4 w-4 cursor-pointer accent-primary-800"
                        />
                        <span className="font-mono text-xs font-semibold text-neutral-500 uppercase">
                          {s.code}
                        </span>
                        <span
                          className={`flex-1 text-sm text-neutral-900 ${checked ? "font-semibold" : ""}`}
                        >
                          {s.name}
                        </span>
                        <Badge
                          className={`text-xs font-medium border-0 tabular-nums ${RUBRIQUE_BADGE_CLASS}`}
                        >
                          {s.rubrique}
                          {rubriqueShare(s.rubrique) &&
                            ` · ${rubriqueShare(s.rubrique)}`}
                        </Badge>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="flex items-center sm:justify-between">
            <span className="text-xs text-neutral-500">
              {assignSelectedClassroom
                ? `Classe : ${assignSelectedClassroom.name}`
                : "Aucune classe sélectionnée"}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setAssignModalOpen(false)}
                disabled={assignSubmitting}
                className={BTN_OUTLINE_CLASS}
              >
                Annuler
              </Button>
              <Button
                onClick={handleAssignSubjectsToClass}
                disabled={
                  assignSubmitting ||
                  !assignClassSessionId ||
                  assignSelectedSubjects.size === 0
                }
                className={BTN_DIALOG_PRIMARY_CLASS}
              >
                {assignSubmitting
                  ? "Assignation..."
                  : `Assigner ${assignSelectedSubjects.size > 0 ? assignSelectedSubjects.size + " " : ""}matière${assignSelectedSubjects.size > 1 ? "s" : ""}`}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* ═══════════════════ Modal Copie de matières ═════════════════════════ */}
      <Dialog open={copyModalOpen} onOpenChange={setCopyModalOpen}>
        <DialogContent className="bg-white rounded-xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-bold text-primary-800">
              Copier depuis une autre salle
            </DialogTitle>
            <DialogDescription className="text-sm text-neutral-500">
              Copier toutes les matières d&apos;une salle du même niveau vers{" "}
              <span className="font-semibold text-neutral-900">
                {copyTargetClassroom?.name}
              </span>
              . Les matières déjà assignées seront ignorées.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <span className={FIELD_LABEL_CLASS}>
              Salle source{" "}
              <span className="text-error" aria-label="obligatoire">
                *
              </span>
            </span>
            <div className="mt-2 border border-neutral-200 rounded-lg overflow-auto max-h-60 cpmsl-scroll">
              {copySourceCandidates.map((classroom, i) => {
                const checked = copySourceSessionId === classroom.id;
                const inputId = `copy-source-${classroom.id}`;
                const count = copySourceCounts[classroom.id];
                return (
                  <label
                    key={classroom.id}
                    htmlFor={inputId}
                    className={`
                    flex items-center gap-3 px-4 py-2.5 cursor-pointer
                    ${i > 0 ? "border-t border-neutral-200" : ""}
                    ${checked ? "bg-primary-50" : "bg-white hover:bg-muted"}
                  `}
                  >
                    <input
                      id={inputId}
                      type="radio"
                      name="copy-source-classroom"
                      checked={checked}
                      onChange={() => setCopySourceSessionId(classroom.id)}
                      className="h-4 w-4 cursor-pointer accent-primary-800"
                    />
                    <span
                      className={`flex-1 text-sm text-neutral-900 ${checked ? "font-semibold" : ""}`}
                    >
                      {classroom.name}
                    </span>
                    {count !== undefined && (
                      <span
                        className={`text-xs ${count === 0 ? "text-neutral-400" : "text-neutral-500"}`}
                      >
                        {count} matière{count > 1 ? "s" : ""}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            {copySourceSessionId &&
              copySourceCounts[copySourceSessionId] === 0 && (
                <p className="mt-2 text-xs text-warning-ink">
                  Cette salle n&apos;a aucune matière à copier.
                </p>
              )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCopyModalOpen(false)}
              disabled={copySubmitting}
              className={BTN_OUTLINE_CLASS}
            >
              Annuler
            </Button>
            <Button
              onClick={handleCopySubjects}
              disabled={
                copySubmitting ||
                !copySourceSessionId ||
                copySourceCounts[copySourceSessionId] === 0
              }
              className={BTN_DIALOG_PRIMARY_CLASS}
            >
              {copySubmitting ? "Copie en cours..." : "Copier les matières"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══════════════════ Modal Fusion d'étapes ════════════════════════════ */}
      <Dialog
        open={!!mergeSource}
        onOpenChange={(open) => {
          if (!open) closeMergeDialog();
        }}
      >
        <DialogContent className="bg-white rounded-xl max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl font-bold text-primary-800">
              Fusionner une étape
            </DialogTitle>
            <DialogDescription>
              Les notes, comportements et bulletins archivés de l&apos;étape source
              seront déplacés vers l&apos;étape cible. Cette opération doit être
              utilisée seulement si deux étapes doivent devenir une seule période
              métier.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className={FIELD_LABEL_CLASS}>Étape source</Label>
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-semibold text-neutral-900">
                {mergeSource?.name ?? "—"}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="merge-target-period" className={FIELD_LABEL_CLASS}>
                Étape cible <span className="text-error">*</span>
              </Label>
              <select
                id="merge-target-period"
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm text-neutral-900 bg-white focus-visible:border-primary-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/20"
              >
                <option value="">Sélectionner une étape cible</option>
                {periods
                  .filter((period) => period.id !== mergeSource?.id)
                  .map((period) => (
                    <option key={period.id} value={period.id}>
                      {period.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="merge-new-name" className={FIELD_LABEL_CLASS}>
                Nouveau nom de la cible
                <span className="ml-2 text-xs text-neutral-500 font-normal">
                  (optionnel)
                </span>
              </Label>
              <Input
                id="merge-new-name"
                value={mergeNewName}
                onChange={(e) => setMergeNewName(e.target.value)}
                placeholder={mergeAutoName || "Laisser vide pour conserver"}
                className={INPUT_CLASS}
              />
              {mergeAutoName && (
                <p className="text-xs text-neutral-500">
                  Nom automatique suggéré : {mergeAutoName}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-ink">
              Attention : la fusion d&apos;étapes est une action sensible. Vérifiez
              que l&apos;étape source et l&apos;étape cible correspondent bien à la même
              période métier avant de confirmer.
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={closeMergeDialog}
              disabled={mergeSubmitting}
              className={BTN_OUTLINE_CLASS}
            >
              Annuler
            </Button>
            <Button
              onClick={runMerge}
              disabled={mergeSubmitting || !mergeTargetId}
              className={BTN_DIALOG_PRIMARY_CLASS}
            >
              {mergeSubmitting ? "Fusion..." : "Fusionner"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══════════════════ Modaux importés (inchangés) ════════════════════ */}

      {/* Modaux périodes */}
      {selectedPeriod && (
        <>
          <ClosePeriodModal
            open={closePeriodModalOpen}
            onOpenChange={setClosePeriodModalOpen}
            periodName={selectedPeriod.name}
            periodId={selectedPeriod.id}
            yearId={yearId}
            classroomStatuses={closeReadiness}
            loading={readinessLoading}
            onConfirm={() => onClosePeriod?.(selectedPeriod.id)}
          />
          <ReopenPeriodModalV2
            open={reopenPeriodModalOpen}
            onOpenChange={setReopenPeriodModalOpen}
            periodName={selectedPeriod.name}
            onConfirm={(reason) => onReopenPeriod?.(selectedPeriod.id, reason)}
          />
        </>
      )}
      <CreatePeriodModalV2
        open={createPeriodModalOpen}
        onOpenChange={setCreatePeriodModalOpen}
        existingPeriodsCount={periods.length}
        onSubmit={(data) => onAddPeriod?.(data)}
      />

      {/* Modaux classes */}
      {selectedLevel && (
        <AddClassSessionModal
          open={addClassroomModalOpen}
          onOpenChange={setAddClassroomModalOpen}
          level={{
            id: selectedLevel.id,
            name: selectedLevel.name,
            category: selectedLevel.category || "fondamental",
          }}
          submitting={addClassroomSubmitting}
          onSubmit={async (data) => {
            // onAddClassroom est asynchrone : sans await, l'etat de soumission
            // s'allumait et s'eteignait dans le meme tick et la modale se
            // fermait avant la reponse du serveur.
            setAddClassroomSubmitting(true);
            try {
              await onAddClassroom?.(selectedLevel.id, data);
              setAddClassroomModalOpen(false);
            } finally {
              setAddClassroomSubmitting(false);
            }
          }}
        />
      )}
      {selectedClassroom && selectedLevel && (
        <>
          <EditClassroomModal
            open={editClassroomModalOpen}
            onOpenChange={setEditClassroomModalOpen}
            classroom={selectedClassroom}
            level={selectedLevel}
            existingClassrooms={getClassroomsForLevel(selectedLevel.id)}
            onConfirm={() => {
              onEditClassroom?.(selectedClassroom.id);
              setEditClassroomModalOpen(false);
            }}
          />
          <DeleteClassroomModal
            open={deleteClassroomModalOpen}
            onOpenChange={setDeleteClassroomModalOpen}
            classroom={selectedClassroom}
            level={selectedLevel}
            studentCount={getStudentCountForClassroom(selectedClassroom.id)}
            onConfirm={async () => {
              await onDeleteClassroom?.(selectedClassroom.id);
            }}
          />
        </>
      )}
      <CreateLevelModalV2
        open={createLevelModalOpen}
        onOpenChange={setCreateLevelModalOpen}
        existingLevels={levels}
        yearName={yearName}
        onSubmit={(data) => {
          onAddLevel?.(data);
          setCreateLevelModalOpen(false);
        }}
      />
      {selectedLevel && (
        <>
          <EditLevelModal
            open={editLevelModalOpen}
            onOpenChange={setEditLevelModalOpen}
            level={selectedLevel}
            onConfirm={(data) => {
              onEditLevel?.(selectedLevel.id, data);
              setEditLevelModalOpen(false);
            }}
          />
          <DeleteLevelModal
            open={deleteLevelModalOpen}
            onOpenChange={setDeleteLevelModalOpen}
            level={selectedLevel}
            classroomCount={getClassroomsForLevel(selectedLevel.id).length}
            studentCount={getTotalStudentCountForLevel(selectedLevel.id)}
            onConfirm={() => {
              onDeleteLevel?.(selectedLevel.id);
              setDeleteLevelModalOpen(false);
            }}
          />
        </>
      )}

      {/* Modaux matières */}
      <CreateSubjectParentModal
        open={createSubjectParentModalOpen}
        onOpenChange={setCreateSubjectParentModalOpen}
        yearName={yearName}
        existingSubjects={subjectParents}
        onSubmit={(data) => {
          onAddSubjectParent?.(data);
          setCreateSubjectParentModalOpen(false);
        }}
      />
      {selectedSubjectParent && (
        <>
          <AddSubjectChildModal
            open={addSubjectChildModalOpen}
            onOpenChange={setAddSubjectChildModalOpen}
            parent={selectedSubjectParent}
            existingChildren={subjectChildren}
            onSubmit={(data) => {
              onAddSubjectChild?.(selectedSubjectParent.id, data);
              setAddSubjectChildModalOpen(false);
            }}
          />
          <EditSubjectParentModal
            open={editSubjectParentModalOpen}
            onOpenChange={setEditSubjectParentModalOpen}
            subject={selectedSubjectParent}
            onSubmit={(data) => {
              onEditSubjectParent?.(selectedSubjectParent.id, data);
              setEditSubjectParentModalOpen(false);
            }}
          />
          <DeleteSubjectParentModal
            open={deleteSubjectParentModalOpen}
            onOpenChange={setDeleteSubjectParentModalOpen}
            subject={selectedSubjectParent}
            childCount={
              subjectChildren.filter(
                (c) => c.parentId === selectedSubjectParent.id,
              ).length
            }
            onConfirm={() => {
              onDeleteSubjectParent?.(selectedSubjectParent.id);
              setDeleteSubjectParentModalOpen(false);
            }}
          />
        </>
      )}
      {selectedSubjectChild && (
        <>
          <EditSubjectChildModal
            open={editSubjectChildModalOpen}
            onOpenChange={setEditSubjectChildModalOpen}
            child={selectedSubjectChild}
            parent={
              subjectParents.find(
                (p) => p.id === selectedSubjectChild.parentId,
              )!
            }
            existingChildren={subjectChildren}
            onSubmit={(data) => {
              onEditSubjectChild?.(selectedSubjectChild.id, data);
              setEditSubjectChildModalOpen(false);
            }}
          />
          <DeleteSubjectChildModal
            open={deleteSubjectChildModalOpen}
            onOpenChange={setDeleteSubjectChildModalOpen}
            child={selectedSubjectChild}
            studentCount={0}
            onConfirm={() => {
              onDeleteSubjectChild?.(selectedSubjectChild.id);
              setDeleteSubjectChildModalOpen(false);
            }}
          />
        </>
      )}
    </div>
  );
}
