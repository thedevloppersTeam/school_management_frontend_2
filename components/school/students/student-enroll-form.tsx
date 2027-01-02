"use client";

import { useState, useEffect, useRef } from "react";
import { clientFetch as apiFetch } from "@/lib/client-fetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  LoaderIcon,
  UploadIcon,
  TrashIcon,
  UserIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { envoyerPhotoDAnnee, PHOTO_CONSIGNE, PHOTO_FORMATS } from "@/lib/photos/envoi";
import { inscrireEleve, messagesInscription, refusPhotoInscription } from "@/lib/photos/inscription";
import { isNisuValid, normalizeNisu, NISU_RULE_LABEL } from "@/lib/nisu";
import {
  type ApiCustomField,
  type ApiFieldGroup,
  type CustomValuePayload,
} from "@/lib/api/student-form";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ClassSessionOption {
  id: string;
  name: string;
  hasTrack: boolean; // niveau à filière (ClassType.hasTrack) → filière obligatoire
}

interface TrackOption {
  id: string;
  code: string;
  name: string;
}

interface StudentEnrollFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  academicYearId: string;
  /**
   * Inscription terminée : la page ferme la fenêtre et recharge sa liste.
   * Après une inscription avec avertissement (photo ou champs refusés), il
   * n'est appelé qu'à la FERMETURE de la fenêtre (C1).
   */
  onSuccess: () => void;
  trigger?: React.ReactNode;
}

interface FormState {
  nisu: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  // Donnee de gestion (statistiques, listes, export MENFP). "" = non renseigne :
  // le champ est optionnel et n'est alors pas envoye du tout.
  gender: "MALE" | "FEMALE" | "";
  classSessionId: string;
  trackId: string; // filière — obligatoire si le niveau est à filière
  address: string;
  fatherName: string;
  motherName: string;
  phone1: string;
  phone2: string;
  parentsEmail: string;
  photo: string | null; // base64 data URL ou null
}

const EMPTY_FORM: FormState = {
  nisu: "",
  firstName: "",
  lastName: "",
  birthDate: "",
  gender: "",
  classSessionId: "",
  trackId: "",
  address: "",
  fatherName: "",
  motherName: "",
  phone1: "",
  phone2: "",
  parentsEmail: "",
  photo: null,
};

// ─── Constantes des images de champs personnalisés ─────────────────────────
// La photo de l'élève n'en dépend plus : elle suit lib/photos/envoi.ts (Q3).
const PHOTO_MAX_SIZE_MB = 2;
const PHOTO_MAX_SIZE_BYTES = PHOTO_MAX_SIZE_MB * 1024 * 1024;
const PHOTO_ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp"];

// ─── Classes partagées ─────────────────────────────────────────────────────
const SECTION_TITLE_CLASS =
  "font-serif text-base font-bold tracking-tight text-primary-800";

const FIELD_LABEL_CLASS = "font-sans text-sm font-medium text-neutral-900";

const FIELD_HINT_CLASS = "font-sans text-xs text-neutral-500 font-normal ml-2";

const INPUT_CLASS = "h-9 border-neutral-300 rounded-lg";

// ─── Component ─────────────────────────────────────────────────────────────

export function StudentEnrollForm({
  open,
  onOpenChange,
  academicYearId,
  onSuccess,
  trigger,
}: StudentEnrollFormProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  // Élève inscrit, suites refusées (photo, champs personnalisés) : R11.
  const [avertissements, setAvertissements] = useState<string[]>([]);
  // C1 : un élève a été inscrit avec un avertissement. La liste ne se recharge
  // qu'à la fermeture : recharger tout de suite rendait le squelette de la
  // page, qui démontait ce formulaire et perdait l'avertissement.
  const inscritARechargerRef = useRef(false);
  const contenuRef = useRef<HTMLDivElement | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoSubmitting, setPhotoSubmitting] = useState(false);
  const [classSessions, setClassSessions] = useState<ClassSessionOption[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(false);
  const [tracks, setTracks] = useState<TrackOption[]>([]);
  const [customGroups, setCustomGroups] = useState<ApiFieldGroup[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});
  const [customImageWarning, setCustomImageWarning] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) {
      setPhotoFile(null);
      setCustomGroups([]);
      setCustomValues({});
      setCustomErrors({});
      setCustomImageWarning({});
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    apiFetch<ApiFieldGroup[]>("/api/student-form-fields")
      .then((data) => setCustomGroups(Array.isArray(data) ? data : []))
      .catch(() => setCustomGroups([]));
  }, [open]);

  useEffect(() => {
    if (!open || !academicYearId) return;
    setLoadingClasses(true);
    fetch(`/api/class-sessions?academicYearId=${academicYearId}`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .then(
        (
          data: Array<{
            id: string;
            class: {
              classType: { name: string; hasTrack?: boolean };
              letter: string;
              track?: { code: string } | null;
            };
          }>,
        ) => {
          setClassSessions(
            data
              .map((s) => ({
                id: s.id,
                name: `${s.class.classType.name} ${s.class.letter}`,
                hasTrack: s.class.classType.hasTrack === true,
              }))
              .sort((a, b) => a.name.localeCompare(b.name)),
          );
        },
      )
      .catch(() => setClassSessions([]))
      .finally(() => setLoadingClasses(false));
  }, [open, academicYearId]);

  // Filières disponibles (pour les niveaux à filière)
  useEffect(() => {
    if (!open) return;
    fetch("/api/class-tracks", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then((data: TrackOption[]) => setTracks(Array.isArray(data) ? data : []))
      .catch(() => setTracks([]));
  }, [open]);

  const set =
    (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [field]: e.target.value }));

  const setCustomValue = (fieldId: string, value: unknown) => {
    setCustomValues((prev) => ({ ...prev, [fieldId]: value }));
    setCustomErrors((prev) => {
      if (!prev[fieldId]) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  const isFieldVisible = (field: ApiCustomField, depth = 0): boolean => {
    if (!field.parentFieldId) return true;
    if (depth > 10) return true;
    const parent = customGroups
      .flatMap((group) => group.fields)
      .find((candidate) => candidate.id === field.parentFieldId);
    if (!parent) return true;
    if (!isFieldVisible(parent, depth + 1)) return false;
    const parentValue = customValues[parent.id];
    if (parentValue !== true && parentValue !== false) return false;
    return parentValue === !!field.showWhenTrue;
  };

  const buildCustomPayload = (): CustomValuePayload[] | null => {
    const out: CustomValuePayload[] = [];
    const errors: Record<string, string> = {};

    for (const group of customGroups) {
      for (const field of group.fields) {
        if (!isFieldVisible(field)) continue;
        const raw = customValues[field.id];
        const checkboxAnswered = raw === true || raw === false;
        const empty =
          field.type === "CHECKBOX"
            ? !checkboxAnswered
            : raw == null || raw === "" || (Array.isArray(raw) && raw.length === 0);

        if (field.required && empty) {
          errors[field.id] = "Champ obligatoire";
          continue;
        }
        if (empty || raw instanceof File) continue;

        const entry: CustomValuePayload = { fieldId: field.id };
        switch (field.type) {
          case "TEXT":
          case "TEXTAREA":
          case "SELECT":
          case "RADIO":
            entry.textValue = String(raw);
            break;
          case "NUMBER": {
            const value = Number(raw);
            if (!Number.isFinite(value)) {
              errors[field.id] = "Nombre invalide";
              continue;
            }
            entry.numberValue = value;
            break;
          }
          case "DATE":
            entry.dateValue = String(raw);
            break;
          case "CHECKBOX":
            entry.boolValue = raw === true;
            break;
          case "MULTI_CHECKBOX":
            entry.jsonValue = Array.isArray(raw) ? raw : [];
            break;
        }
        out.push(entry);
      }
    }

    setCustomErrors(errors);
    return Object.keys(errors).length > 0 ? null : out;
  };

  // ─── Handlers photo ──────────────────────────────────────────────────────
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    // Mêmes limites que la photo d'année (Q3) : 5 Mo ; JPG, PNG ou WEBP.
    const refus = refusPhotoInscription(file);
    if (refus) {
      setPhotoError(refus);
      e.target.value = "";
      return;
    }

    setPhotoFile(file);
    // Aperçu local uniquement ; l'enregistrement passe par l'upload backend.
    const reader = new FileReader();
    reader.onloadend = () => {
      setForm((f) => ({ ...f, photo: reader.result as string }));
    };
    reader.onerror = () => {
      setPhotoError("Impossible de lire le fichier. Réessayez.");
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoRemove = () => {
    setForm((f) => ({ ...f, photo: null }));
    setPhotoFile(null);
    setPhotoError(null);
    // Reset l'input file (sinon re-uploader le même fichier ne déclenche pas onChange)
    const input = document.getElementById(
      "enroll-photo",
    ) as HTMLInputElement | null;
    if (input) input.value = "";
  };

  // ─── Initiales pour le fallback de l'avatar ──────────────────────────────
  const initials =
    (form.firstName.trim()[0] || "") + (form.lastName.trim()[0] || "");

  // ─── Validation ──────────────────────────────────────────────────────────
  const nisuValid = isNisuValid(form.nisu);

  // Le niveau choisi est-il à filière ? → filière obligatoire. Ne pas lire
  // isTerminal ici : il désigne une classe d'examen (RP-11c).
  const selectedClassHasTrack =
    classSessions.find((s) => s.id === form.classSessionId)?.hasTrack === true;

  const canSubmit =
    nisuValid &&
    form.firstName.trim() !== "" &&
    form.lastName.trim() !== "" &&
    form.birthDate !== "" &&
    form.classSessionId !== "" &&
    (!selectedClassHasTrack || form.trackId !== "") &&
    form.fatherName.trim() !== "" &&
    form.motherName.trim() !== "" &&
    form.phone1.trim() !== "";

  // Photo de l'année de l'inscription : une seule requête (lib/photos/envoi.ts),
  // le serveur pose lui-même la photo de profil (lot A).
  const uploadPromotionPhoto = async (studentId: string, file: File): Promise<void> => {
    const issue = await envoyerPhotoDAnnee({ fichier: file, studentId, academicYearId });
    if (!issue.ok) {
      throw new Error(issue.sessionExpiree ? "la session a expiré pendant l'envoi" : issue.message);
    }
  };

  const uploadCustomImage = async (file: File): Promise<string> => {
    const fd = new FormData();
    fd.append("image", file);
    const res = await fetch("/api/student-form-fields/values/upload-image", {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message || `Échec de l'envoi (HTTP ${res.status})`);
    return data?.photoUrl ?? data?.imageUrl ?? "";
  };

  // ─── Submit — inscription (transaction côté backend), puis photo et champs ─
  // L'inscription est la seule étape dont l'échec veut dire « non inscrit ».
  // Ensuite, un refus de la photo ou des champs n'annule rien : l'élève est
  // inscrit, le formulaire est vidé (un nouvel envoi ne peut pas le
  // réinscrire) et l'avertissement dit ce qui manque (D5, R11).
  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    const customPayloadBase = buildCustomPayload();
    if (customPayloadBase === null) {
      setApiError("Un ou plusieurs champs personnalisés obligatoires sont vides.");
      return;
    }

    setSubmitting(true);
    setApiError(null);
    setSuccessMsg(null);
    setAvertissements([]);
    const nom = `${form.firstName.trim()} ${form.lastName.trim()}`.trim();
    const photoChoisie = photoFile;

    try {
      const issue = await inscrireEleve({
        inscrire: async () => {
          const result = await apiFetch<{
            enrollment?: { student?: { id?: string } };
          }>("/api/students/enroll", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              nisu: normalizeNisu(form.nisu),
              firstName: form.firstName.trim(),
              lastName: form.lastName.trim(),
              birthDate: form.birthDate,
              // Sexe : omis du payload quand il n'est pas renseigne.
              ...(form.gender && { gender: form.gender }),
              classSessionId: form.classSessionId,
              // Filière : envoyée uniquement pour un niveau à filière
              trackId: selectedClassHasTrack ? form.trackId : null,
              fatherName: form.fatherName.trim(),
              motherName: form.motherName.trim(),
              phone1: form.phone1.trim(),
              phone2: form.phone2.trim(),
              address: form.address.trim(),
              parentsEmail: form.parentsEmail.trim(),
            }),
          });
          const studentId = result?.enrollment?.student?.id;
          if (!studentId) {
            throw new Error("Le serveur n'a pas retourné l'identifiant de l'élève.");
          }
          return studentId;
        },
        envoyerPhoto: photoChoisie
          ? async (studentId) => {
              setPhotoSubmitting(true);
              try {
                await uploadPromotionPhoto(studentId, photoChoisie);
              } finally {
                setPhotoSubmitting(false);
              }
            }
          : null,
        enregistrerChamps: async (studentId) => {
          const finalPayload: CustomValuePayload[] = [...customPayloadBase];
          for (const group of customGroups) {
            for (const field of group.fields) {
              if (field.type !== "IMAGE" || !isFieldVisible(field)) continue;
              const raw = customValues[field.id];
              if (!(raw instanceof File)) continue;
              const imageUrl = await uploadCustomImage(raw);
              if (imageUrl) finalPayload.push({ fieldId: field.id, imageUrl });
            }
          }
          if (finalPayload.length > 0) {
            await apiFetch("/api/student-form-fields/values/save", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ studentId, values: finalPayload }),
            });
          }
        },
      });

      if (issue.etat === "ECHEC") {
        // Élève NON inscrit : le formulaire garde la saisie pour la corriger.
        setApiError(issue.message);
        return;
      }

      const messages = messagesInscription(issue, nom);
      setForm(EMPTY_FORM);
      setPhotoFile(null);
      setCustomValues({});
      const input = document.getElementById("enroll-photo") as HTMLInputElement | null;
      if (input) input.value = "";

      if (messages.avertissements.length === 0) {
        // Ferme et recharge, y compris pour une inscription avec avertissement
        // faite plus tôt dans la même fenêtre.
        inscritARechargerRef.current = false;
        setSuccessMsg(`${nom} inscrit(e) avec succès.`);
        onSuccess();
        return;
      }
      inscritARechargerRef.current = true;
      setSuccessMsg(messages.succes);
      setAvertissements(messages.avertissements);
    } finally {
      setPhotoSubmitting(false);
      setSubmitting(false);
    }
  };

  const renderCustomField = (field: ApiCustomField) => {
    if (!isFieldVisible(field)) return null;
    const raw = customValues[field.id];
    const error = customErrors[field.id];
    const fieldId = `custom-${field.id}`;
    const common = {
      id: fieldId,
      "aria-invalid": !!error,
      "aria-describedby": error ? `${fieldId}-error` : undefined,
    };

    return (
      <div key={field.id} className="space-y-1.5">
        <Label htmlFor={fieldId} className={FIELD_LABEL_CLASS}>
          {field.label}
          {field.required ? <span className="text-error"> *</span> : <span className={FIELD_HINT_CLASS}>optionnel</span>}
        </Label>

        {field.type === "TEXT" && (
          <Input
            {...common}
            value={typeof raw === "string" ? raw : ""}
            placeholder={field.placeholder ?? undefined}
            onChange={(e) => setCustomValue(field.id, e.target.value)}
            className={INPUT_CLASS}
          />
        )}

        {field.type === "TEXTAREA" && (
          <Textarea
            {...common}
            value={typeof raw === "string" ? raw : ""}
            placeholder={field.placeholder ?? undefined}
            onChange={(e) => setCustomValue(field.id, e.target.value)}
            className="min-h-20 resize-y rounded-lg border-neutral-300"
          />
        )}

        {field.type === "NUMBER" && (
          <Input
            {...common}
            type="number"
            min={field.config?.min}
            max={field.config?.max}
            step={field.config?.step ?? "any"}
            value={typeof raw === "number" || typeof raw === "string" ? String(raw) : ""}
            placeholder={field.placeholder ?? undefined}
            onChange={(e) => setCustomValue(field.id, e.target.value)}
            className={INPUT_CLASS}
          />
        )}

        {field.type === "DATE" && (
          <Input
            {...common}
            type="date"
            value={typeof raw === "string" ? raw : ""}
            onChange={(e) => setCustomValue(field.id, e.target.value)}
            className={INPUT_CLASS}
          />
        )}

        {field.type === "SELECT" && (
          <Select value={typeof raw === "string" ? raw : ""} onValueChange={(v) => setCustomValue(field.id, v)}>
            <SelectTrigger id={fieldId} className={INPUT_CLASS}>
              <SelectValue placeholder={field.placeholder ?? "Sélectionner"} />
            </SelectTrigger>
            <SelectContent>
              {(field.config?.options ?? []).map((option) => (
                <SelectItem key={option} value={option}>{option}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {field.type === "RADIO" && (
          <RadioGroup value={typeof raw === "string" ? raw : ""} onValueChange={(v) => setCustomValue(field.id, v)} className="gap-2">
            {(field.config?.options ?? []).map((option) => (
              <label key={option} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <RadioGroupItem value={option} />
                {option}
              </label>
            ))}
          </RadioGroup>
        )}

        {field.type === "CHECKBOX" && (
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Checkbox checked={raw === true} onCheckedChange={(v) => setCustomValue(field.id, v === true ? true : null)} />
              Oui
            </label>
            <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Checkbox checked={raw === false} onCheckedChange={(v) => setCustomValue(field.id, v === true ? false : null)} />
              Non
            </label>
          </div>
        )}

        {field.type === "MULTI_CHECKBOX" && (
          <div className="space-y-1.5 rounded-md border p-2">
            {(field.config?.options ?? []).map((option) => {
              const selected = Array.isArray(raw) && raw.includes(option);
              return (
                <label key={option} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={selected}
                    onCheckedChange={(v) => {
                      const current = Array.isArray(raw) ? raw as string[] : [];
                      setCustomValue(
                        field.id,
                        v === true ? [...new Set([...current, option])] : current.filter((item) => item !== option),
                      );
                    }}
                  />
                  {option}
                </label>
              );
            })}
          </div>
        )}

        {field.type === "IMAGE" && (
          <div className="space-y-1.5">
            <Input
              {...common}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setCustomImageWarning((prev) => ({ ...prev, [field.id]: "" }));
                if (!PHOTO_ACCEPTED_TYPES.includes(file.type)) {
                  setCustomImageWarning((prev) => ({ ...prev, [field.id]: "Format non supporté (JPG, PNG, WEBP)." }));
                  e.target.value = "";
                  return;
                }
                if (file.size > PHOTO_MAX_SIZE_BYTES) {
                  setCustomImageWarning((prev) => ({ ...prev, [field.id]: `Fichier trop volumineux (${PHOTO_MAX_SIZE_MB} Mo max).` }));
                  e.target.value = "";
                  return;
                }
                setCustomValue(field.id, file);
              }}
              className={INPUT_CLASS}
            />
            {raw instanceof File && <p className="text-xs text-neutral-500">{raw.name}</p>}
            {customImageWarning[field.id] && <p className="text-xs text-error">{customImageWarning[field.id]}</p>}
          </div>
        )}

        {field.helpText && <p className="text-xs text-neutral-500">{field.helpText}</p>}
        {error && <p id={`${fieldId}-error`} className="text-xs text-error">{error}</p>}
      </div>
    );
  };

  // Avertissement visible sans défiler : le haut de la fenêtre revient à l'écran.
  useEffect(() => {
    if (avertissements.length > 0) contenuRef.current?.scrollTo({ top: 0 });
  }, [avertissements]);

  // Tous les moyens de fermer passent ici : bouton Annuler, croix, Échap,
  // clic à l'extérieur (onOpenChange du Dialog).
  const handleClose = (v: boolean) => {
    const recharger = !v && inscritARechargerRef.current;
    if (!v) {
      inscritARechargerRef.current = false;
      setApiError(null);
      setSuccessMsg(null);
      setAvertissements([]);
      setPhotoError(null);
    }
    onOpenChange(v);
    if (recharger) onSuccess();
  };

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent ref={contenuRef} className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-bold tracking-tight text-neutral-900 leading-tight">
            Inscrire un élève
          </DialogTitle>
          <DialogDescription className="font-sans text-sm text-muted-foreground">
            Remplissez les informations de l&apos;élève
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-3">
          {/* ── Bandeau succès ──────────────────────────────────────────── */}
          {successMsg && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2 rounded-lg p-3 bg-success-soft text-success font-sans text-sm"
            >
              <CheckCircle2Icon
                className="h-4 w-4 mt-0.5 flex-shrink-0"
                aria-hidden="true"
              />
              <span>{successMsg}</span>
            </div>
          )}

          {/* ── Élève inscrit, suites refusées (R11) ─────────────────────── */}
          {avertissements.length > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-soft p-3 font-sans text-sm text-warning-ink"
            >
              <AlertTriangleIcon
                className="h-4 w-4 mt-0.5 flex-shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-1">
                {avertissements.map((a) => (
                  <p key={a}>{a}</p>
                ))}
              </div>
            </div>
          )}

          {/* ── Bandeau erreur API ─────────────────────────────────────── */}
          {apiError && (
            <div
              role="alert"
              aria-live="assertive"
              className="flex items-start gap-2 rounded-lg p-3 bg-error-soft text-error font-sans text-sm"
            >
              <AlertTriangleIcon
                className="h-4 w-4 mt-0.5 flex-shrink-0"
                aria-hidden="true"
              />
              <span>{apiError}</span>
            </div>
          )}

          {/* ═════════════════ Section Identité ════════════════════════ */}
          <div className="space-y-3">
            <h3 className={SECTION_TITLE_CLASS}>Identité</h3>
            <div className="space-y-3">
              {/* ── Photo (optionnelle) ───────────────────────────────── */}
              <div className="space-y-1.5">
                <Label htmlFor="enroll-photo" className={FIELD_LABEL_CLASS}>
                  Photo
                  <span className={FIELD_HINT_CLASS}>
                    optionnel — {PHOTO_CONSIGNE}
                  </span>
                </Label>

                <div className="flex items-center gap-4">
                  {/* Preview */}
                  <Avatar className="h-20 w-20 rounded-full border-2 border-neutral-200">
                    {form.photo ? (
                      <AvatarImage
                        src={form.photo}
                        alt={`Photo de ${form.firstName || "l'élève"}`}
                        className="object-cover"
                      />
                    ) : (
                      <AvatarFallback className="rounded-full bg-primary-50 text-primary-500">
                        {initials ? (
                          <span className="font-sans text-lg font-bold uppercase">
                            {initials}
                          </span>
                        ) : (
                          <UserIcon className="h-8 w-8" aria-hidden="true" />
                        )}
                      </AvatarFallback>
                    )}
                  </Avatar>

                  {/* Actions */}
                  <div className="flex-1 space-y-1.5">
                    <label
                      htmlFor="enroll-photo"
                      className="
                        inline-flex items-center gap-2 px-3 py-2 rounded-lg
                        border-2 border-dashed border-primary-200 cursor-pointer
                        text-sm text-primary-700 font-medium
                        hover:bg-primary-50 transition-colors
                        focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2
                      "
                    >
                      <UploadIcon className="h-4 w-4" aria-hidden="true" />
                      {form.photo ? "Changer la photo" : "Choisir une photo"}
                    </label>
                    <input
                      id="enroll-photo"
                      type="file"
                      accept={PHOTO_FORMATS.join(",")}
                      onChange={handlePhotoUpload}
                      className="sr-only"
                      aria-describedby="enroll-photo-error"
                    />

                    {form.photo && (
                      <button
                        type="button"
                        onClick={handlePhotoRemove}
                        className="
                          inline-flex items-center gap-1.5 ml-2
                          text-sm text-error font-medium hover:underline
                          focus-visible:outline-2 focus-visible:outline-error focus-visible:rounded
                        "
                      >
                        <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        Supprimer
                      </button>
                    )}

                    <p id="enroll-photo-error" aria-live="polite">
                      {photoError && (
                        <span className="text-xs text-error">{photoError}</span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* NISU */}
              <div className="space-y-1.5">
                <Label htmlFor="enroll-nisu" className={FIELD_LABEL_CLASS}>
                  NISU{" "}
                  <span className={FIELD_HINT_CLASS} id="enroll-nisu-hint">
                    optionnel · {NISU_RULE_LABEL}
                  </span>
                </Label>
                <Input
                  id="enroll-nisu"
                  type="text"
                  placeholder="Ex: EXEMPLE12345ABCDE678"
                  value={form.nisu}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      nisu: normalizeNisu(e.target.value),
                    }))
                  }
                  className={cn(
                    INPUT_CLASS,
                    "font-mono tracking-wider",
                    form.nisu && !nisuValid && "border-error",
                  )}
                  maxLength={20}
                  inputMode="text"
                  autoCapitalize="characters"
                  aria-invalid={form.nisu !== "" && !nisuValid}
                  aria-describedby="enroll-nisu-hint enroll-nisu-status"
                />
                <div id="enroll-nisu-status" aria-live="polite">
                  {form.nisu && !nisuValid && (
                    <p className="text-xs text-error">
                      {NISU_RULE_LABEL} requis
                    </p>
                  )}
                  {form.nisu && nisuValid && (
                    <p className="text-xs text-success">✓ NISU valide</p>
                  )}
                </div>
              </div>

              {/* Nom + Prénom */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="enroll-lastname"
                    className={FIELD_LABEL_CLASS}
                  >
                    Nom{" "}
                    <span className="text-error" aria-label="obligatoire">
                      *
                    </span>
                  </Label>
                  <Input
                    id="enroll-lastname"
                    type="text"
                    placeholder="PIERRE"
                    value={form.lastName}
                    onChange={set("lastName")}
                    className={INPUT_CLASS}
                    autoCapitalize="characters"
                    required
                    aria-required="true"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="enroll-firstname"
                    className={FIELD_LABEL_CLASS}
                  >
                    Prénom{" "}
                    <span className="text-error" aria-label="obligatoire">
                      *
                    </span>
                  </Label>
                  <Input
                    id="enroll-firstname"
                    type="text"
                    placeholder="Jean"
                    value={form.firstName}
                    onChange={set("firstName")}
                    className={INPUT_CLASS}
                    autoCapitalize="words"
                    required
                    aria-required="true"
                  />
                </div>
              </div>

              {/* Date de naissance */}
              <div className="space-y-1.5">
                <Label htmlFor="enroll-birthdate" className={FIELD_LABEL_CLASS}>
                  Date de naissance{" "}
                  <span className="text-error" aria-label="obligatoire">
                    *
                  </span>
                </Label>
                <Input
                  id="enroll-birthdate"
                  type="date"
                  value={form.birthDate}
                  onChange={set("birthDate")}
                  className={INPUT_CLASS}
                  required
                  aria-required="true"
                />
              </div>
            </div>
          </div>

          {/* ═════════════════ Section Scolarité ═══════════════════════ */}
          <div className="space-y-3">
            <h3 className={SECTION_TITLE_CLASS}>Scolarité</h3>
            <div className="space-y-1.5">
              <Label htmlFor="enroll-class" className={FIELD_LABEL_CLASS}>
                Classe{" "}
                <span className="text-error" aria-label="obligatoire">
                  *
                </span>
              </Label>
              <Select
                value={form.classSessionId}
                onValueChange={(v) =>
                  // Changer de classe réinitialise la filière (elle dépend de la classe)
                  setForm((f) => ({ ...f, classSessionId: v, trackId: "" }))
                }
                disabled={loadingClasses}
              >
                <SelectTrigger
                  id="enroll-class"
                  className={INPUT_CLASS}
                  aria-required="true"
                >
                  <SelectValue
                    placeholder={
                      loadingClasses
                        ? "Chargement..."
                        : "Sélectionnez une classe"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {classSessions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Filière — uniquement pour les niveaux à filière (obligatoire) */}
            {selectedClassHasTrack && (
              <div className="space-y-1.5">
                <Label htmlFor="enroll-track" className={FIELD_LABEL_CLASS}>
                  Filière{" "}
                  <span className="text-error" aria-label="obligatoire">
                    *
                  </span>
                  <span className="ml-2 text-xs text-neutral-500 font-normal">
                    — niveau à filière
                  </span>
                </Label>
                <Select
                  value={form.trackId}
                  onValueChange={(v) => setForm((f) => ({ ...f, trackId: v }))}
                >
                  <SelectTrigger
                    id="enroll-track"
                    className={INPUT_CLASS}
                    aria-required="true"
                  >
                    <SelectValue placeholder="Sélectionnez une filière" />
                  </SelectTrigger>
                  <SelectContent>
                    {tracks.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.code} — {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {tracks.length === 0 && (
                  <p className="text-xs text-error">
                    Aucune filière définie. Créez-en une avant d&apos;inscrire un
                    élève dans un niveau à filière.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ═════════════════ Section Contact ═════════════════════════ */}
          <div className="space-y-3">
            <h3 className={SECTION_TITLE_CLASS}>Contact</h3>
            <div className="space-y-3">
              {/* Adresse */}
              <div className="space-y-1.5">
                <Label htmlFor="enroll-address" className={FIELD_LABEL_CLASS}>
                  Adresse
                  <span className={FIELD_HINT_CLASS}>optionnel</span>
                </Label>
                <Input
                  id="enroll-address"
                  type="text"
                  placeholder="123 Rue Principale, Port-au-Prince"
                  value={form.address}
                  onChange={set("address")}
                  className={INPUT_CLASS}
                  autoCapitalize="sentences"
                />
              </div>

              {/* Père + Mère */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="enroll-father-name"
                    className={FIELD_LABEL_CLASS}
                  >
                    Nom du père{" "}
                    <span className="text-error" aria-label="obligatoire">
                      *
                    </span>
                  </Label>
                  <Input
                    id="enroll-father-name"
                    type="text"
                    placeholder="Paul Pierre"
                    value={form.fatherName}
                    onChange={set("fatherName")}
                    className={INPUT_CLASS}
                    autoCapitalize="words"
                    required
                    aria-required="true"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="enroll-mother-name"
                    className={FIELD_LABEL_CLASS}
                  >
                    Nom de la mère{" "}
                    <span className="text-error" aria-label="obligatoire">
                      *
                    </span>
                  </Label>
                  <Input
                    id="enroll-mother-name"
                    type="text"
                    placeholder="Marie Pierre"
                    value={form.motherName}
                    onChange={set("motherName")}
                    className={INPUT_CLASS}
                    autoCapitalize="words"
                    required
                    aria-required="true"
                  />
                </div>
              </div>

              {/* Tel 1 + Tel 2 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="enroll-phone1" className={FIELD_LABEL_CLASS}>
                    Téléphone 1{" "}
                    <span className="text-error" aria-label="obligatoire">
                      *
                    </span>
                  </Label>
                  <Input
                    id="enroll-phone1"
                    type="tel"
                    inputMode="tel"
                    placeholder="+509 XX XX XXXX"
                    value={form.phone1}
                    onChange={set("phone1")}
                    className={INPUT_CLASS}
                    required
                    aria-required="true"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="enroll-phone2" className={FIELD_LABEL_CLASS}>
                    Téléphone 2
                    <span className={FIELD_HINT_CLASS}>optionnel</span>
                  </Label>
                  <Input
                    id="enroll-phone2"
                    type="tel"
                    inputMode="tel"
                    placeholder="+509 XX XX XXXX"
                    value={form.phone2}
                    onChange={set("phone2")}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {/* Email */}
              <div className="space-y-1.5">
                <Label
                  htmlFor="enroll-parents-email"
                  className={FIELD_LABEL_CLASS}
                >
                  Email des parents
                  <span className={FIELD_HINT_CLASS}>optionnel</span>
                </Label>
                <Input
                  id="enroll-parents-email"
                  type="email"
                  inputMode="email"
                  placeholder="parents@example.com"
                  value={form.parentsEmail}
                  onChange={set("parentsEmail")}
                  className={INPUT_CLASS}
                  autoCapitalize="none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className={SECTION_TITLE_CLASS}>Informations complémentaires</h3>

            {/* Sexe — donnee de gestion : statistiques de classe, listes, export
                MENFP. N'apparait PAS sur le bulletin : le backend l'exclut via
                GET /api/students/:id/bulletin (decision MOA du 2026-09-13).
                Groupe de radios : nomme par sa <legend>, pas par un <Label>. */}
            <fieldset className="space-y-1.5">
              <legend className={FIELD_LABEL_CLASS}>
                Sexe{" "}
                <span className={FIELD_HINT_CLASS}>optionnel</span>
              </legend>
              <RadioGroup
                value={form.gender}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, gender: v as FormState["gender"] }))
                }
                className="flex flex-wrap gap-2"
              >
                <Label
                  htmlFor="enroll-gender-male"
                  className="flex items-center gap-2 rounded-md border border-neutral-300 px-3 py-2 text-sm font-normal text-neutral-900"
                >
                  <RadioGroupItem value="MALE" id="enroll-gender-male" />
                  Masculin
                </Label>
                <Label
                  htmlFor="enroll-gender-female"
                  className="flex items-center gap-2 rounded-md border border-neutral-300 px-3 py-2 text-sm font-normal text-neutral-900"
                >
                  <RadioGroupItem value="FEMALE" id="enroll-gender-female" />
                  Féminin
                </Label>
              </RadioGroup>
            </fieldset>

            {customGroups.length > 0 && (
              <div className="space-y-4">
                {customGroups.map((group) => {
                  const visibleFields = group.fields.filter((field) => isFieldVisible(field));
                  if (visibleFields.length === 0) return null;
                  return (
                    <div key={group.id} className="space-y-3 rounded-lg border border-neutral-200 p-3">
                      <div>
                        <p className="text-sm font-semibold text-neutral-900">{group.name}</p>
                        {group.description && (
                          <p className="text-xs text-neutral-500">{group.description}</p>
                        )}
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {visibleFields.map((field) => renderCustomField(field))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleClose(false)}
            disabled={submitting || photoSubmitting}
            className="border-neutral-300 text-neutral-600 rounded-lg"
          >
            Annuler
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit || submitting || photoSubmitting}
            title={
              !canSubmit && !submitting
                ? "Remplissez tous les champs obligatoires (*)"
                : undefined
            }
            className="bg-primary-800 hover:bg-primary-700 text-white rounded-lg disabled:bg-neutral-400 disabled:cursor-not-allowed"
          >
            {photoSubmitting ? (
              <>
                <LoaderIcon
                  className="h-4 w-4 mr-2 animate-spin"
                  role="status"
                  aria-label="Envoi de la photo"
                />
                Envoi de la photo...
              </>
            ) : submitting ? (
              <>
                <LoaderIcon
                  className="h-4 w-4 mr-2 animate-spin"
                  role="status"
                  aria-label="Inscription en cours"
                />
                Inscription...
              </>
            ) : (
              "Enregistrer"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
