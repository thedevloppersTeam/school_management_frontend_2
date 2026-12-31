/**
 * Phrase du journal pour les gestes photo (chantier 3, lot B, R12), et date
 * d'envoi d'une photo.
 *
 * L'année vient de la ligne du journal (`academicYear.yearString`), écrite par
 * le serveur dans la même transaction que la photo (lot A).
 */
import type { StudentAuditLogRow } from "@/lib/api/enrollment-corrections"

/**
 * Date d'envoi d'une photo, en jour local (« 29 décembre 2026 »). Un instant
 * ISO est en UTC : son jour local peut différer en soirée, d'où l'usage de
 * l'heure locale et non du préfixe AAAA-MM-JJ. null : date illisible.
 */
export function dateDEnvoi(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
}

export function phrasePhoto(log: Pick<StudentAuditLogRow, "action" | "details" | "academicYear">): string | null {
  if (log.action !== "STUDENT_PHOTO_ADDED" && log.action !== "STUDENT_PHOTO_CORRECTED") return null
  const annee = log.academicYear?.yearString
  const photo = annee ? `Photo ${annee}` : "Photo d'une année non précisée"
  if (log.action === "STUDENT_PHOTO_ADDED") return `${photo} ajoutée.`
  const date = dateDEnvoi(log.details?.ancienneDate)
  return date ? `${photo} corrigée ; la photo remplacée avait été envoyée le ${date}.` : `${photo} corrigée.`
}
