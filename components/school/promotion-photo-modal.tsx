"use client"

// Fenêtre « Ajouter / Corriger la photo AAAA-AAAA » : photo d'UNE année
// scolaire (chantier 3, lot B, R2 à R4, R13). Une seule requête
// (lib/photos/envoi.ts) : le serveur décide du geste et tient la photo de
// profil ; corriger une ancienne année ne change pas l'avatar.

import { useEffect, useRef, useState } from "react"
import { useToast } from "@/components/ui/use-toast"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { AlertTriangleIcon, CameraIcon, ImageIcon, UploadIcon, UserIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { normalizeUploadUrl } from "@/lib/upload-url"
import {
  envoyerPhotoDAnnee,
  libellesFenetre,
  messageSucces,
  refusLocal,
  PHOTO_CONSIGNE,
  PHOTO_FORMATS,
  type IssueEnvoi,
} from "@/lib/photos/envoi"

export type PhotoEnvoyee = Extract<IssueEnvoi, { ok: true }>

interface PromotionPhotoModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  studentId: string
  studentName: string
  studentCode: string
  academicYearId: string
  /** Libellé de l'année, « AAAA-AAAA ». */
  academicYearLabel: string
  /** Photo actuelle de CETTE année : sa présence fait du geste une correction. */
  currentPhotoUrl?: string | null
  onUploaded?: (envoi: PhotoEnvoyee) => void
}

export function PromotionPhotoModal({
  open,
  onOpenChange,
  studentId,
  studentName,
  studentCode,
  academicYearId,
  academicYearLabel,
  currentPhotoUrl,
  onUploaded,
}: PromotionPhotoModalProps) {
  const { toast } = useToast()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const previewObjectUrlRef = useRef<string | null>(null)
  // Un seul envoi à la fois, même sur un double clic plus rapide que le rendu.
  const envoiEnCoursRef = useRef(false)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const libelles = libellesFenetre(academicYearLabel, Boolean(normalizeUploadUrl(currentPhotoUrl)))

  useEffect(() => {
    return () => {
      if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current)
    }
  }, [])

  function resetForm() {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current)
      previewObjectUrlRef.current = null
    }
    if (fileRef.current) fileRef.current.value = ""
    setFile(null)
    setPreviewUrl(null)
    setErreur(null)
  }

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen && envoiEnCoursRef.current) return // pas de fermeture pendant l'envoi
    if (!nextOpen) resetForm()
    onOpenChange(nextOpen)
  }

  function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    const refus = refusLocal(f)
    if (refus) {
      setErreur(refus)
      e.target.value = ""
      return
    }
    if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current)
    const objectUrl = URL.createObjectURL(f)
    previewObjectUrlRef.current = objectUrl
    setErreur(null)
    setFile(f)
    setPreviewUrl(objectUrl)
  }

  async function handleSubmit() {
    if (!file || envoiEnCoursRef.current) return
    envoiEnCoursRef.current = true
    setSubmitting(true)
    setErreur(null)
    try {
      const issue = await envoyerPhotoDAnnee({ fichier: file, studentId, academicYearId })
      if (!issue.ok) {
        // Refus ou session expirée : la fenêtre reste ouverte, le fichier choisi est gardé.
        setErreur(issue.message)
        return
      }
      onUploaded?.(issue)
      toast({ title: messageSucces(issue.geste, academicYearLabel), description: studentName })
      envoiEnCoursRef.current = false
      handleDialogOpenChange(false)
    } finally {
      envoiEnCoursRef.current = false
      setSubmitting(false)
    }
  }

  // Aperçu local (adresse blob:) tel quel ; une adresse enregistrée peut être
  // une ancienne adresse absolue, normalisée pour la réécriture /uploads.
  const displayedUrl = previewUrl ?? normalizeUploadUrl(currentPhotoUrl) ?? null

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CameraIcon className="h-5 w-5 text-primary" aria-hidden="true" />
            {libelles.titre}
          </DialogTitle>
          <DialogDescription>
            {studentName} <code className="ml-1 rounded bg-muted px-1.5 py-0.5 font-mono text-2xs">{studentCode}</code>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div
            className={cn(
              "relative flex h-48 w-full items-center justify-center overflow-hidden rounded-md border-2 border-dashed bg-muted/30",
              displayedUrl && "border-solid"
            )}
          >
            {displayedUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={displayedUrl}
                alt={previewUrl
                  ? `Aperçu de la nouvelle photo ${academicYearLabel} de ${studentName}`
                  : `Photo ${academicYearLabel} de ${studentName}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-muted-foreground">
                <ImageIcon className="h-10 w-10 opacity-60" aria-hidden="true" />
                <p className="text-xs">Aucune photo pour {academicYearLabel}</p>
              </div>
            )}
            {previewUrl && (
              <span className="absolute right-2 top-2 rounded-full bg-warning px-2 py-0.5 text-3xs font-semibold uppercase text-warning-foreground">
                Aperçu
              </span>
            )}
          </div>

          {libelles.avertissement && (
            <p
              id="promotion-photo-avertissement"
              className="flex items-start gap-2 rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-ink"
            >
              <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{libelles.avertissement}</span>
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="promotion-photo-file" className="text-sm font-medium">
              {libelles.geste === "CORRECTION" ? `Nouvelle photo ${academicYearLabel}` : `Photo ${academicYearLabel}`}
            </Label>
            <input
              ref={fileRef}
              id="promotion-photo-file"
              type="file"
              accept={PHOTO_FORMATS.join(",")}
              onChange={handlePick}
              disabled={submitting}
              aria-describedby="promotion-photo-consigne"
              aria-invalid={erreur ? true : undefined}
              className="block w-full text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
            <p id="promotion-photo-consigne" className="text-2xs text-muted-foreground">
              {PHOTO_CONSIGNE}
            </p>
          </div>

          {file && (
            <div className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs">
              <UserIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              <span className="font-medium text-foreground">{file.name}</span>
              <span className="text-muted-foreground">
                ({(file.size / 1024).toFixed(0)} Ko)
              </span>
            </div>
          )}

          {/* Région toujours présente : un lecteur d'écran annonce l'erreur dès qu'elle s'y écrit. */}
          <div role="alert" aria-live="assertive">
            {erreur && (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {erreur}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleDialogOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!file || submitting}
            aria-describedby={libelles.avertissement ? "promotion-photo-avertissement" : undefined}
          >
            {submitting ? (
              <span role="status">Envoi…</span>
            ) : (
              <>
                <UploadIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                {libelles.bouton}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
