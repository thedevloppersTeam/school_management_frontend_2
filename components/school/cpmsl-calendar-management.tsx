"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { PlusIcon, CalendarOffIcon } from "lucide-react";
import {
  afficherJour,
  bornesDeLAnnee,
  jourPourChamp,
  refusDuJour,
  type AnneeDuCalendrier,
} from "@/lib/calendar/saisie-jour";

// Types locaux (évite l'import depuis school-data qui n'est plus utilisé)
interface Holiday {
  id: string;
  name: string;
  date: string;
}

interface SchoolEvent {
  id: string;
  title: string;
  date: string;
  type: "exam" | "holiday" | "meeting" | "other" | "ceremony" | "trip";
  academicYearId: string;
}

/** Vrai si le serveur a enregistré ; faux si l'échec a déjà été annoncé. */
type Enregistrement = Promise<boolean>;

/** « Aucun jour férié » ne s'affirme que si la liste a été lue. */
export type LectureCalendrier = "chargement" | "erreur" | "lu";

/** Longueurs des colonnes de la base (`holidays.name`, `school_events.title`). */
const NOM_FERIE_MAX = 150;
const NOM_EVENEMENT_MAX = 200;

/** Types proposés à la saisie ; le type d'un événement existant s'y ajoute. */
const TYPES_PROPOSES: SchoolEvent["type"][] = ["ceremony", "meeting", "trip", "other"];

interface CPMSLCalendarManagementProps {
  /** Année active : ses bornes limitent les dates proposées. */
  annee: AnneeDuCalendrier | null;
  lecture: LectureCalendrier;
  onRelire: () => void;
  holidays: Holiday[];
  events: SchoolEvent[];
  onAddHoliday: (data: { name: string; date: string }) => Enregistrement;
  onEditHoliday: (
    id: string,
    data: { name: string; date: string },
  ) => Enregistrement;
  onDeleteHoliday: (id: string) => void;
  onAddEvent: (data: {
    title: string;
    date: string;
    type: SchoolEvent["type"];
  }) => Enregistrement;
  onEditEvent: (
    id: string,
    data: { title: string; date: string; type: SchoolEvent["type"] },
  ) => Enregistrement;
  onDeleteEvent: (id: string) => void;
}

// ─── Mapping des types d'événements vers tokens semantic CPMSL ─────────────
const EVENT_TYPE_CONFIG: Record<
  SchoolEvent["type"],
  { label: string; className: string }
> = {
  ceremony: { label: "Cérémonie", className: "bg-info-soft    text-info" },
  meeting: { label: "Réunion", className: "bg-warning-soft text-warning" },
  trip: { label: "Sortie", className: "bg-success-soft text-success" },
  other: { label: "Autre", className: "bg-neutral-100  text-neutral-600" },
  exam: { label: "Examen", className: "bg-error-soft   text-error" },
  holiday: { label: "Congé", className: "bg-primary-50   text-primary-500" },
};

// ─── Classe partagée pour les en-têtes de table ────────────────────────────
const TABLE_HEAD_CLASS =
  "font-sans text-xs font-bold uppercase tracking-wider text-primary-800";

// ─── Classe partagée pour les inputs des dialogs ───────────────────────────
const DIALOG_INPUT_CLASS = "border-neutral-300 rounded-lg";

export function CPMSLCalendarManagement({
  annee,
  lecture,
  onRelire,
  holidays,
  events,
  onAddHoliday,
  onEditHoliday,
  onDeleteHoliday,
  onAddEvent,
  onEditEvent,
  onDeleteEvent,
}: CPMSLCalendarManagementProps) {
  const [holidayDialogOpen, setHolidayDialogOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null);
  const [holidayForm, setHolidayForm] = useState({ name: "", date: "" });

  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SchoolEvent | null>(null);
  const [eventForm, setEventForm] = useState({
    title: "",
    date: "",
    type: "ceremony" as SchoolEvent["type"],
  });

  // Une seule fenêtre est ouverte à la fois : un refus et un envoi en cours suffisent.
  const [refus, setRefus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const bornes = bornesDeLAnnee(annee);

  /**
   * Contrôle, envoie, puis ferme la fenêtre SEULEMENT si le serveur a
   * enregistré : en cas d'échec, la saisie reste à l'écran.
   */
  const enregistrer = async (
    saisie: { date: string; libelle: string },
    envoyer: () => Enregistrement,
    fermer: () => void,
  ) => {
    if (saving) return;
    const motif = refusDuJour(saisie, annee);
    setRefus(motif);
    if (motif) return;
    setSaving(true);
    try {
      if (await envoyer()) fermer();
    } finally {
      setSaving(false);
    }
  };

  // Pas de fermeture pendant l'envoi : « Annuler » laisserait croire que rien
  // n'a été enregistré.
  const changerFenetre = (ouvrir: (open: boolean) => void) => (open: boolean) => {
    if (!saving) ouvrir(open);
  };

  const modifierFerie = (champ: Partial<typeof holidayForm>) => {
    setRefus(null);
    setHolidayForm({ ...holidayForm, ...champ });
  };
  const modifierEvenement = (champ: Partial<typeof eventForm>) => {
    setRefus(null);
    setEventForm({ ...eventForm, ...champ });
  };
  const typesProposes =
    editingEvent && !TYPES_PROPOSES.includes(editingEvent.type)
      ? [...TYPES_PROPOSES, editingEvent.type]
      : TYPES_PROPOSES;

  const handleOpenHolidayDialog = (holiday?: Holiday) => {
    if (holiday) {
      setEditingHoliday(holiday);
      setHolidayForm({ name: holiday.name, date: jourPourChamp(holiday.date) });
    } else {
      setEditingHoliday(null);
      setHolidayForm({ name: "", date: "" });
    }
    setRefus(null);
    setHolidayDialogOpen(true);
  };

  const handleSaveHoliday = () => {
    void enregistrer(
      { date: holidayForm.date, libelle: holidayForm.name },
      () =>
        editingHoliday
          ? onEditHoliday(editingHoliday.id, holidayForm)
          : onAddHoliday(holidayForm),
      () => setHolidayDialogOpen(false),
    );
  };

  const handleOpenEventDialog = (event?: SchoolEvent) => {
    if (event) {
      setEditingEvent(event);
      setEventForm({
        title: event.title,
        date: jourPourChamp(event.date),
        type: event.type,
      });
    } else {
      setEditingEvent(null);
      setEventForm({ title: "", date: "", type: "ceremony" });
    }
    setRefus(null);
    setEventDialogOpen(true);
  };

  const handleSaveEvent = () => {
    void enregistrer(
      { date: eventForm.date, libelle: eventForm.title },
      () =>
        editingEvent
          ? onEditEvent(editingEvent.id, eventForm)
          : onAddEvent(eventForm),
      () => setEventDialogOpen(false),
    );
  };

  const getEventTypeBadge = (type: SchoolEvent["type"]) => {
    const cfg = EVENT_TYPE_CONFIG[type] ?? EVENT_TYPE_CONFIG.other;
    return (
      <Badge
        className={`border-0 font-sans text-xs font-medium rounded-md ${cfg.className}`}
      >
        {cfg.label}
      </Badge>
    );
  };

  return (
    <div className="space-y-8">
      {/* ═══════════════════ Section Jours fériés ═══════════════════════════ */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-sm">
        <div className="p-6 border-b border-neutral-200 flex items-start justify-between">
          <div>
            <h3 className="font-serif text-lg font-bold tracking-tight text-primary-800 mb-2">
              Jours fériés
            </h3>
            <p className="font-sans text-sm text-muted-foreground pl-[15px]">
              {annee
                ? `Jours fériés de « ${annee.name} »`
                : "Aucune année scolaire active"}
            </p>
          </div>

          <Dialog open={holidayDialogOpen} onOpenChange={changerFenetre(setHolidayDialogOpen)}>
            <DialogTrigger asChild>
              <Button
                onClick={() => handleOpenHolidayDialog()}
                className="bg-primary-800 hover:bg-primary-700 text-white rounded-lg"
              >
                <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                Ajouter un jour férié
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-white rounded-xl">
              <DialogHeader>
                <DialogTitle className="heading-4 text-primary-800">
                  {editingHoliday
                    ? "Modifier le jour férié"
                    : "Ajouter un jour férié"}
                </DialogTitle>
                <DialogDescription className="body-base text-neutral-500">
                  Ce jour s’affichera dans le calendrier du tableau de bord
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="holiday-date"
                    className="label-ui text-neutral-900"
                  >
                    Date
                  </Label>
                  <Input
                    id="holiday-date"
                    aria-describedby={refus ? REFUS_ID : undefined}
                    type="date"
                    min={bornes?.min}
                    max={bornes?.max}
                    value={holidayForm.date}
                    onChange={(e) =>
                      modifierFerie({ date: e.target.value })
                    }
                    className={DIALOG_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="holiday-name"
                    className="label-ui text-neutral-900"
                  >
                    Nom
                  </Label>
                  <Input
                    id="holiday-name"
                    maxLength={NOM_FERIE_MAX}
                    aria-describedby={refus ? REFUS_ID : undefined}
                    value={holidayForm.name}
                    onChange={(e) =>
                      modifierFerie({ name: e.target.value })
                    }
                    className={DIALOG_INPUT_CLASS}
                  />
                </div>
                <RefusSaisie message={refus} />
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setHolidayDialogOpen(false)}
                  disabled={saving}
                  className="border-neutral-300 text-neutral-600 rounded-lg"
                >
                  Annuler
                </Button>
                <Button
                  onClick={handleSaveHoliday}
                  disabled={saving}
                  className="bg-primary-500 hover:bg-primary-600 text-white rounded-lg"
                >
                  {saving ? "Enregistrement…" : "Enregistrer"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="p-6">
          {lecture !== "lu" ? (
            <LectureEnAttente lecture={lecture} onRelire={onRelire} />
          ) : holidays.length === 0 ? (
            <EmptyState
              icon={
                <CalendarOffIcon
                  className="h-8 w-8 text-neutral-400"
                  aria-hidden="true"
                />
              }
              title="Aucun jour férié"
              description="Ajoutez les jours fériés de l’année (Jour de l’An, fêtes nationales, etc.)"
              action={
                <Button
                  onClick={() => handleOpenHolidayDialog()}
                  className="bg-primary-500 hover:bg-primary-600 text-white rounded-lg"
                >
                  <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                  Ajouter le premier jour férié
                </Button>
              }
            />
          ) : (
            <div className="border border-neutral-200 rounded-lg overflow-hidden overflow-x-auto">
              <Table className="min-w-[600px]">
                <TableHeader>
                  <TableRow className="bg-primary-50 border-b-2 border-neutral-300">
                    <TableHead className={TABLE_HEAD_CLASS}>Date</TableHead>
                    <TableHead className={TABLE_HEAD_CLASS}>Nom</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} text-center`}>
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {holidays.map((holiday) => (
                    <TableRow
                      key={holiday.id}
                      className="hover:bg-muted"
                    >
                      <TableCell className="font-medium">
                        {afficherJour(holiday.date)}
                      </TableCell>
                      <TableCell>{holiday.name}</TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleOpenHolidayDialog(holiday)}
                            className="text-sm font-medium text-neutral-900 hover:underline focus-visible:outline-2 focus-visible:outline-primary-500 focus-visible:rounded"
                          >
                            Modifier
                          </button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <button
                                type="button"
                                className="text-sm font-medium text-error hover:underline focus-visible:outline-2 focus-visible:outline-error focus-visible:rounded"
                              >
                                Supprimer
                              </button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle className="text-primary-800">
                                  Êtes-vous sûr ?
                                </AlertDialogTitle>
                                <AlertDialogDescription className="text-neutral-600">
                                  Cette action est irréversible. Le jour férié
                                  &laquo;&nbsp;{holiday.name}&nbsp;&raquo; sera
                                  définitivement supprimé.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="border-neutral-300 text-neutral-600 rounded-lg">
                                  Annuler
                                </AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => onDeleteHoliday(holiday.id)}
                                  className="bg-error hover:bg-error/90 text-white rounded-lg"
                                >
                                  Supprimer
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>

      {/* ═══════════════════ Section Événements ═════════════════════════════ */}
      <div className="bg-white rounded-lg border border-neutral-200 shadow-sm">
        <div className="p-6 border-b border-neutral-200 flex items-start justify-between">
          <div>
            <h3 className="font-serif text-lg font-bold tracking-tight text-primary-800 mb-2">
              Événements scolaires
            </h3>
            <p className="font-sans text-sm text-muted-foreground pl-[15px]">
              Spécifiques à l&apos;année scolaire active
            </p>
          </div>

          <Dialog open={eventDialogOpen} onOpenChange={changerFenetre(setEventDialogOpen)}>
            <DialogTrigger asChild>
              <Button
                onClick={() => handleOpenEventDialog()}
                className="bg-primary-800 hover:bg-primary-700 text-white rounded-lg"
              >
                <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                Ajouter un événement
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-white rounded-xl">
              <DialogHeader>
                <DialogTitle className="heading-4 text-primary-800">
                  {editingEvent
                    ? "Modifier l'événement"
                    : "Ajouter un événement"}
                </DialogTitle>
                <DialogDescription className="body-base text-neutral-500">
                  Les événements sont spécifiques à l&apos;année scolaire en
                  cours
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="event-date"
                    className="label-ui text-neutral-900"
                  >
                    Date
                  </Label>
                  <Input
                    id="event-date"
                    aria-describedby={refus ? REFUS_ID : undefined}
                    type="date"
                    min={bornes?.min}
                    max={bornes?.max}
                    value={eventForm.date}
                    onChange={(e) =>
                      modifierEvenement({ date: e.target.value })
                    }
                    className={DIALOG_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="event-title"
                    className="label-ui text-neutral-900"
                  >
                    Nom
                  </Label>
                  <Input
                    id="event-title"
                    maxLength={NOM_EVENEMENT_MAX}
                    aria-describedby={refus ? REFUS_ID : undefined}
                    value={eventForm.title}
                    onChange={(e) =>
                      modifierEvenement({ title: e.target.value })
                    }
                    className={DIALOG_INPUT_CLASS}
                  />
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="event-type"
                    className="label-ui text-neutral-900"
                  >
                    Type
                  </Label>
                  <Select
                    value={eventForm.type}
                    onValueChange={(value: SchoolEvent["type"]) =>
                      modifierEvenement({ type: value })
                    }
                  >
                    <SelectTrigger
                      id="event-type"
                      className="border-neutral-300 rounded-lg"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {typesProposes.map((type) => (
                        <SelectItem key={type} value={type}>
                          {EVENT_TYPE_CONFIG[type].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <RefusSaisie message={refus} />
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setEventDialogOpen(false)}
                  disabled={saving}
                  className="border-neutral-300 text-neutral-600 rounded-lg"
                >
                  Annuler
                </Button>
                <Button
                  onClick={handleSaveEvent}
                  disabled={saving}
                  className="bg-primary-500 hover:bg-primary-600 text-white rounded-lg"
                >
                  {saving ? "Enregistrement…" : "Enregistrer"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        <div className="p-6">
          {lecture !== "lu" ? (
            <LectureEnAttente lecture={lecture} onRelire={onRelire} />
          ) : events.length === 0 ? (
            <EmptyState
              icon={
                <CalendarOffIcon
                  className="h-8 w-8 text-neutral-400"
                  aria-hidden="true"
                />
              }
              title="Aucun événement"
              description="Ajoutez les événements de l'année scolaire (rentrée, réunions, sorties, etc.)"
              action={
                <Button
                  onClick={() => handleOpenEventDialog()}
                  className="bg-primary-500 hover:bg-primary-600 text-white rounded-lg"
                >
                  <PlusIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                  Ajouter le premier événement
                </Button>
              }
            />
          ) : (
            <div className="border border-neutral-200 rounded-lg overflow-hidden overflow-x-auto">
              <Table className="min-w-[700px]">
                <TableHeader>
                  <TableRow className="bg-primary-50 border-b-2 border-neutral-300">
                    <TableHead className={TABLE_HEAD_CLASS}>Date</TableHead>
                    <TableHead className={TABLE_HEAD_CLASS}>Nom</TableHead>
                    <TableHead className={TABLE_HEAD_CLASS}>Type</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} text-center`}>
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((event) => (
                    <TableRow key={event.id} className="hover:bg-muted">
                      <TableCell className="font-medium">
                        {afficherJour(event.date)}
                      </TableCell>
                      <TableCell>{event.title}</TableCell>
                      <TableCell>{getEventTypeBadge(event.type)}</TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleOpenEventDialog(event)}
                            className="text-sm font-medium text-neutral-900 hover:underline focus-visible:outline-2 focus-visible:outline-primary-500 focus-visible:rounded"
                          >
                            Modifier
                          </button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <button
                                type="button"
                                className="text-sm font-medium text-error hover:underline focus-visible:outline-2 focus-visible:outline-error focus-visible:rounded"
                              >
                                Supprimer
                              </button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle className="text-primary-800">
                                  Êtes-vous sûr ?
                                </AlertDialogTitle>
                                <AlertDialogDescription className="text-neutral-600">
                                  Cette action est irréversible.
                                  L&apos;événement &laquo;&nbsp;{event.title}
                                  &nbsp;&raquo; sera définitivement supprimé.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="border-neutral-300 text-neutral-600 rounded-lg">
                                  Annuler
                                </AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => onDeleteEvent(event.id)}
                                  className="bg-error hover:bg-error/90 text-white rounded-lg"
                                >
                                  Supprimer
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Liste en cours de lecture, ou non lue ────────────────────────────────
function LectureEnAttente({
  lecture,
  onRelire,
}: {
  lecture: LectureCalendrier;
  onRelire: () => void;
}) {
  if (lecture === "chargement") {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Chargement…
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <p className="text-error-ink">La liste n’a pas pu être lue.</p>
      <Button variant="outline" size="sm" onClick={onRelire}>
        Relire la liste
      </Button>
    </div>
  );
}

const REFUS_ID = "calendrier-refus";

// ─── Motif de refus d'une saisie, dans la fenêtre ──────────────────────────
function RefusSaisie({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      id={REFUS_ID}
      role="alert"
      className="rounded-md border border-error-border bg-error-soft p-3 text-sm text-error-ink"
    >
      {message}
    </p>
  );
}

// ─── Composant local Empty State ───────────────────────────────────────────
interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action: React.ReactNode;
}

function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <div className="mb-4 p-3 bg-neutral-100 rounded-full">{icon}</div>
      <h4 className="font-serif text-lg font-bold text-neutral-900 mb-2">
        {title}
      </h4>
      <p className="font-sans text-sm text-muted-foreground mb-6 max-w-md">
        {description}
      </p>
      {action}
    </div>
  );
}
