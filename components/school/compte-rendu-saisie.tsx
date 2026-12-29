"use client"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { CompteRendu } from "@/lib/grades/saisie-conservee"

// Un toast disparaît en quatre secondes ; un enregistrement incomplet doit
// rester lisible le temps de le réparer (lot C, E85). Le texte vient de
// compteRendu (lib/grades/saisie-conservee.ts) : il se fonde sur ce qui reste
// en attente après relecture, jamais sur les seules réponses.
// Succès du mode affiché avec une saisie en attente dans l'autre mode
// (complément Q1) : couleur d'avertissement, pas d'erreur.
export function CompteRenduSaisie({ compteRendu, onMasquer }: { compteRendu: CompteRendu; onMasquer: () => void }) {
  const avertissementSeul = compteRendu.succes
  return (
    <div
      role="alert"
      className={cn(
        "rounded-lg border p-3",
        avertissementSeul ? "border-warning-border bg-warning-soft" : "border-destructive bg-destructive/5",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={cn("text-sm font-semibold", avertissementSeul ? "text-warning-ink" : "text-destructive")}>
            {compteRendu.titre}
          </p>
          {compteRendu.texte && (
            <p className="mt-0.5 max-w-prose text-xs text-muted-foreground">{compteRendu.texte}</p>
          )}
          {compteRendu.avertissement && (
            <p className="mt-0.5 max-w-prose text-xs font-medium text-warning-ink">{compteRendu.avertissement}</p>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={onMasquer}>
          Masquer
        </Button>
      </div>
      {compteRendu.causes.length > 0 && (
        <ul className="cpmsl-scroll mt-2 max-h-32 space-y-0.5 overflow-y-auto">
          {compteRendu.causes.map((c) => (
            <li key={c.raison} className="text-xs text-destructive">
              {c.raison}
              {c.nombre > 1 && <span className="tabular-nums text-muted-foreground"> ({c.nombre} opérations)</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
