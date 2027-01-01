"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import {
  aEnregistrer,
  enregistrerNonEnseignees,
  lignesFenetre,
  lireNonEnseignees,
  type NonEnseignees,
} from "@/lib/api/non-enseignees"
import type { ApiSubjectSection } from "@/lib/api/grades"
import { toMessage } from "@/lib/errors"

/**
 * Sous-matières enseignées à l'étape, pour TOUTE la salle. Décocher pose une
 * dispense à chaque élève (serveur), pour cette étape seulement ; recocher la
 * retire, sans toucher aux dispenses individuelles.
 *
 * Monter avec une `key` propre à l'ouverture : l'état est lu au montage.
 */
export function NonEnseigneesModal({
  classSubjectId,
  stepId,
  subjectName,
  stepName,
  sections,
  onClose,
  onSaved,
}: {
  classSubjectId: string
  stepId: string
  subjectName: string
  stepName: string
  sections: readonly ApiSubjectSection[]
  onClose: () => void
  onSaved: () => void
}) {
  const { toast } = useToast()
  const [etat, setEtat] = useState<NonEnseignees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [brouillon, setBrouillon] = useState<ReadonlySet<string>>(new Set())
  const [enregistrement, setEnregistrement] = useState(false)
  // Envoi en échec : le serveur a pu écrire quand même. Fermer relit donc les dispenses.
  const [envoiIncertain, setEnvoiIncertain] = useState(false)
  const fermer = () => (envoiIncertain ? onSaved() : onClose())

  useEffect(() => {
    let annule = false
    lireNonEnseignees(classSubjectId, stepId).then(
      (e) => {
        if (annule) return
        setEtat(e)
        setBrouillon(new Set(e.sousMatieres.filter((s) => s.nonEnseignee).map((s) => s.sectionId)))
      },
      (err) => { if (!annule) setErreur(toMessage(err)) },
    )
    return () => { annule = true }
  }, [classSubjectId, stepId])

  const basculer = (id: string) =>
    setBrouillon((prev) => {
      const suite = new Set(prev)
      if (!suite.delete(id)) suite.add(id)
      return suite
    })

  async function enregistrer() {
    setEnregistrement(true)
    setErreur(null)
    try {
      await enregistrerNonEnseignees(classSubjectId, stepId, [...brouillon])
      toast({ title: "Sous-matières mises à jour", description: `${subjectName}, ${stepName} : toute la salle.` })
      onSaved()
    } catch (err) {
      setErreur(toMessage(err))
      setEnvoiIncertain(true)
      setEnregistrement(false)
    }
  }

  const parId = new Map(sections.map((s) => [s.id, s]))
  const lignes = etat ? lignesFenetre(etat, brouillon).filter((l) => parId.has(l.sectionId)) : []
  const total = lignes.reduce((n, l) => n + (parId.get(l.sectionId)?.maxScore ?? 0), 0)
  const retenu = lignes.reduce((n, l) => n + (l.enseignee ? parId.get(l.sectionId)?.maxScore ?? 0 : 0), 0)

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !enregistrement) fermer() }}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Sous-matières enseignées</DialogTitle>
          <DialogDescription>
            {subjectName} · {stepName}. Décochez une sous-matière qui n&apos;a pas été enseignée : elle ne
            comptera pour <strong>aucun élève de la salle</strong>, à cette étape seulement.
          </DialogDescription>
        </DialogHeader>

        {erreur && <p role="alert" className="text-sm text-error-ink">{erreur}</p>}
        {!etat && !erreur && <Skeleton className="h-40 w-full" />}

        {etat && (
          <div className="space-y-1 py-1">
            {etat.elevesNotesGlobalement > 0 && (
              <p className="rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-ink">
                {etat.elevesNotesGlobalement} élève{etat.elevesNotesGlobalement > 1 ? "s ont" : " a"} une note
                globale dans cette matière. L&apos;exclusion ne vaut que pour une saisie par sous-matières.
              </p>
            )}
            {lignes.map((l) => {
              const sec = parId.get(l.sectionId)
              return (
                <label
                  key={l.sectionId}
                  className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2 has-[:enabled]:cursor-pointer has-[:enabled]:hover:bg-muted/40"
                >
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={l.enseignee}
                      disabled={l.bloquee || enregistrement}
                      onCheckedChange={() => basculer(l.sectionId)}
                    />
                    <span>
                      <span className="block text-sm font-medium text-foreground">{sec?.name}</span>
                      {l.note && <span className="block text-xs text-muted-foreground">{l.note}</span>}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">/ {sec?.maxScore}</span>
                </label>
              )
            })}
            <p className="pt-2 text-xs text-muted-foreground">
              Barème de la matière : <strong className="text-foreground tabular-nums">{retenu}</strong> sur{" "}
              <span className="tabular-nums">{total}</span> points, pour {etat.eleves} élève{etat.eleves > 1 ? "s" : ""}.
            </p>
            {lignes.length > 0 && retenu === 0 && (
              <p className="text-xs text-warning-ink">
                Aucune sous-matière enseignée : {subjectName} ne comptera pas à cette étape. Si c&apos;est la
                seule matière de sa rubrique, la rubrique vaudra 0 pour toute la salle.
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={fermer} disabled={enregistrement}>Annuler</Button>
          <Button onClick={enregistrer} disabled={!etat || enregistrement || !aEnregistrer(etat, brouillon)}>
            {enregistrement ? "Enregistrement…" : "Enregistrer pour la salle"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
