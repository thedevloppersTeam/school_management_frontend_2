/**
 * Phrase du journal pour une note ajoutée ou modifiée après la clôture de son
 * étape (GRADE_CORRECTED_AFTER_CLOSURE), ou supprimée (GRADE_DELETED).
 *
 * Fonction PURE. Les valeurs arrivent du serveur en chaînes décimales
 * (« 8.25 ») : elles sont affichées, jamais recalculées.
 */
import type { StudentAuditLogRow } from '@/lib/api/enrollment-corrections'

const enFrancais = (valeur: string) => valeur.replace('.', ',')

export function phraseNote(log: Pick<StudentAuditLogRow, 'action' | 'details'>): string | null {
  const d = log.details
  if (!d) return null

  const lieu = [d.matiere, d.sousMatiere, d.etape].filter(Boolean).join(' › ')
  // Les suppressions antérieures au 2027-01-02 n'ont ni matière ni étape.
  const prefixe = lieu ? `${lieu} : ` : ''
  const suffixe = lieu ? '' : ' (matière non enregistrée)'
  const sur = d.bareme ? ` sur ${enFrancais(d.bareme)}` : ''

  if (log.action === 'GRADE_DELETED') {
    return d.valeur == null ? null : `${prefixe}note ${enFrancais(d.valeur)}${sur} supprimée${suffixe}.`
  }
  if (log.action !== 'GRADE_CORRECTED_AFTER_CLOSURE' || d.apres == null) return null
  return d.avant == null
    ? `${prefixe}note ${enFrancais(d.apres)}${sur} ajoutée (la case était vide).`
    : `${prefixe}note ${enFrancais(d.avant)} → ${enFrancais(d.apres)}${sur}.`
}
