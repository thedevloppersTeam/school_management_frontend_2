"use client"

/**
 * Rapport statistique de classe — SÉLECTION ET CHARGEMENT (chantier 4, lot B).
 *
 * L'écran affiche les chiffres du serveur (GET /api/rapports-classe, D-107) :
 * il ne calcule plus aucune moyenne, aucun rang, aucune mention. Seul le code
 * de chaque matière est lu à part (fetchClassSubjects), pour l'en-tête des
 * colonnes ; une lecture en échec affiche le nom, sans bloquer le rapport.
 *
 * - Présentation : lib/rapport-classe/present.ts (fonctions pures).
 * - Pages et PDF 8½ × 14 : components/school/rapport-classe/rapport-classe-feuille.tsx,
 *   lib/rapport-classe/pagination.ts, lib/rapport-classe/pdf.ts. L'aperçu
 *   montre les pages mêmes que capture le PDF.
 * - Le PDF est permis pour une année archivée (décision D2 d'Edy).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { StatCard } from "@/components/school/stat-card"
import { MesureRapport, PageRapport } from "@/components/school/rapport-classe/rapport-classe-feuille"
import {
  FileTextIcon,
  UsersIcon,
  CheckCircle2Icon,
  XCircleIcon,
  TrendingUpIcon,
  PercentIcon,
  InboxIcon,
  GaugeIcon,
} from "lucide-react"
import {
  fetchSteps,
  fetchClassSessions,
  getClassSessionName,
  type AcademicYearStep,
  type ClassSession,
} from "@/lib/api/dashboard"
import { fetchClassSubjects } from "@/lib/api/grades"
import { fetchRapportClasse, type RapportClasse } from "@/lib/api/rapports-classe"
import { construireVue, messageDErreur, MENTION_PROVISOIRE, type RapportVue } from "@/lib/rapport-classe/present"
import { decouper, largeurs as calculerLargeurs, PAGE_PX, type MesuresRapport } from "@/lib/rapport-classe/pagination"
import { downloadRapportPdf } from "@/lib/rapport-classe/pdf"

interface CPMSLRapportsSectionProps {
  academicYearId: string
  /** Sans effet sur le PDF depuis la décision D2 d'Edy (PDF permis pour une année archivée). */
  isArchived?: boolean
}

type Init =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; steps: AcademicYearStep[]; sessions: ClassSession[] }

/** Résultat d'un chargement, attaché à la demande qui l'a produit (B11). */
type Charge =
  | { cle: string; status: "error"; message: string }
  | { cle: string; status: "ready"; rapport: RapportClasse; codes: Map<string, string> | null }

export function CPMSLRapportsSection({ academicYearId }: Readonly<CPMSLRapportsSectionProps>) {
  // ── Classes et étapes ───────────────────────────────────────────────────
  const [initEssai, setInitEssai] = useState(0)
  const initCle = `${academicYearId}|${initEssai}`
  const [initCharge, setInitCharge] = useState<(Init & { cle: string }) | null>(null)
  const init: Init = initCharge && initCharge.cle === initCle ? initCharge : { status: "loading" }

  useEffect(() => {
    let annule = false
    Promise.all([fetchSteps(academicYearId), fetchClassSessions(academicYearId)])
      .then(([steps, sessions]) => {
        if (!annule) setInitCharge({ cle: initCle, status: "ready", steps, sessions })
      })
      .catch((e: unknown) => {
        if (!annule) setInitCharge({ cle: initCle, status: "error", message: messageDErreur(e, "lors du chargement des classes et des étapes") })
      })
    return () => {
      annule = true
    }
  }, [academicYearId, initCle])

  // ── Rapport ─────────────────────────────────────────────────────────────
  const [selectedSession, setSelectedSession] = useState("")
  const [selectedStep, setSelectedStep] = useState("")
  const [essai, setEssai] = useState(0)
  const selection = selectedSession && selectedStep ? `${selectedSession}|${selectedStep}` : null
  const cle = selection ? `${selection}|${essai}` : null
  const [charge, setCharge] = useState<Charge | null>(null)
  // Un résultat ne vaut que pour la demande qui l'a produit : dès que la salle
  // ou l'étape change, l'ancien rapport n'est plus affiché (B11).
  const courant = charge && charge.cle === cle ? charge : null

  useEffect(() => {
    if (!cle) return
    const controleur = new AbortController()
    const [session, step] = cle.split("|")
    // Codes de matière : affichage seulement, un échec n'est pas bloquant.
    const codes = fetchClassSubjects(session)
      .then((cs) => new Map(cs.map((c) => [c.id, c.subject.code])))
      .catch(() => null)
    Promise.all([fetchRapportClasse(session, step, { signal: controleur.signal }), codes])
      .then(([rapport, c]) => {
        if (!controleur.signal.aborted) setCharge({ cle, status: "ready", rapport, codes: c })
      })
      .catch((e: unknown) => {
        if (!controleur.signal.aborted) setCharge({ cle, status: "error", message: messageDErreur(e, "lors du chargement du rapport") })
      })
    return () => controleur.abort()
  }, [cle])

  const vue = useMemo(
    () => (courant?.status === "ready" ? construireVue(courant.rapport, courant.codes) : null),
    [courant],
  )

  if (init.status === "loading") return <Skeleton className="h-48 w-full" />

  if (init.status === "error") {
    return (
      <Card className="border bg-card shadow-sm">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-10">
          <p role="alert" className="max-w-prose text-center text-sm text-error-ink">{init.message}</p>
          <Button variant="outline" onClick={() => setInitEssai((n) => n + 1)}>Réessayer</Button>
        </CardContent>
      </Card>
    )
  }

  const { steps, sessions } = init

  return (
    <div className="space-y-6">
      {/* Sélecteurs */}
      <Card className="border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Rapport statistique de classe</CardTitle>
          <CardDescription>Sélectionnez une classe et une étape pour générer le rapport</CardDescription>
        </CardHeader>
        <Separator />
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rapport-classe-select">Classe</Label>
              <Select value={selectedSession} onValueChange={setSelectedSession}>
                <SelectTrigger id="rapport-classe-select">
                  <SelectValue placeholder="Sélectionner une classe" />
                </SelectTrigger>
                <SelectContent>
                  {sessions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{getClassSessionName(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rapport-etape-select">Étape</Label>
              <Select value={selectedStep} onValueChange={setSelectedStep}>
                <SelectTrigger id="rapport-etape-select">
                  <SelectValue placeholder="Sélectionner une étape" />
                </SelectTrigger>
                <SelectContent>
                  {steps.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {selection && !courant && <Skeleton className="h-64 w-full" />}

      {courant?.status === "error" && (
        <Card className="border bg-card shadow-sm">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10">
            <p role="alert" className="max-w-prose text-center text-sm text-error-ink">{courant.message}</p>
            <Button variant="outline" onClick={() => setEssai((n) => n + 1)}>Réessayer</Button>
          </CardContent>
        </Card>
      )}

      {courant?.status === "ready" && vue && (
        <Rapport key={courant.cle} rapport={courant.rapport} vue={vue} />
      )}

      {!selection && (
        <Card className="border bg-card shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
              <InboxIcon className="h-7 w-7 text-muted-foreground" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-foreground">Aucune sélection</h2>
            <p className="mt-1 max-w-[320px] text-center text-sm text-muted-foreground">
              Sélectionnez une classe et une étape pour générer le rapport statistique.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ── Rapport chargé ──────────────────────────────────────────────────────────

function Rapport({ rapport, vue }: { rapport: RapportClasse; vue: RapportVue }) {
  const stats = rapport.salle.statistiques
  const resume = vue.salle.chiffres
  const valeur = (libelle: string) => resume.find((c) => c.libelle === libelle)?.valeur ?? "—"

  const maxColonnes = Math.max(0, ...vue.groupes.map((g) => g.colonnes.length))
  const largeurs = useMemo(() => calculerLargeurs(maxColonnes), [maxColonnes])
  const [mesures, setMesures] = useState<MesuresRapport | null>(null)
  const pages = useMemo(() => (mesures ? decouper(mesures) : null), [mesures])
  const depassement = pages?.some((p) => p.depassement) ?? false

  const [generation, setGeneration] = useState(false)
  const [erreurPdf, setErreurPdf] = useState<string | null>(null)
  const pagesRef = useRef<HTMLDivElement>(null)

  // Échelle de l'aperçu : la largeur disponible, jamais au-delà de 1.
  const cadreRef = useRef<HTMLDivElement>(null)
  const [echelle, setEchelle] = useState(1)
  useEffect(() => {
    const cadre = cadreRef.current
    if (!cadre) return
    const maj = () => setEchelle(Math.min(1, cadre.clientWidth / PAGE_PX.width))
    maj()
    const obs = new ResizeObserver(maj)
    obs.observe(cadre)
    return () => obs.disconnect()
  }, [pages])

  const onMesures = useCallback((m: MesuresRapport) => setMesures(m), [])

  const genererPdf = async () => {
    const noeuds = Array.from(pagesRef.current?.querySelectorAll<HTMLElement>("[data-rapport-page]") ?? [])
    if (noeuds.length === 0) return
    setGeneration(true)
    setErreurPdf(null)
    try {
      await downloadRapportPdf(noeuds, vue.nomFichier)
    } catch {
      setErreurPdf("Le PDF n’a pas pu être généré. Aucun fichier n’a été téléchargé. Réessayez dans un instant.")
    } finally {
      setGeneration(false)
    }
  }

  if (vue.eleves === 0) {
    return (
      <Card className="border bg-card shadow-sm">
        <CardContent className="flex flex-col items-center justify-center gap-2 py-16">
          <h2 className="text-base font-semibold text-foreground">Aucun élève</h2>
          <p className="max-w-prose text-center text-sm text-muted-foreground">
            Cette salle n’a aucun élève à compter pour cette étape : il n’y a pas de rapport à imprimer.
          </p>
          {vue.departs.length > 0 && (
            <ul className="mt-2 text-sm text-muted-foreground">
              {vue.departs.map((d) => <li key={d.enrollmentId}>{d.texte}</li>)}
            </ul>
          )}
        </CardContent>
      </Card>
    )
  }

  const imprimable = largeurs.ok && pages !== null && !depassement

  return (
    <>
      {vue.provisoire && (
        <p role="status" className="rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-center text-sm font-semibold text-warning-ink">
          {MENTION_PROVISOIRE}
        </p>
      )}

      {rapport.avertissements.length > 0 && (
        <div role="status" className="rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-sm text-warning-ink">
          <p className="font-semibold">Avertissements du serveur (non imprimés)</p>
          <ul className="mt-1 list-disc pl-5">
            {rapport.avertissements.map((a, i) => <li key={`${a.code}-${i}`}>{a.message}</li>)}
          </ul>
        </div>
      )}

      {/* KPIs aperçu : chiffres de la salle, tels que rendus par le serveur */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Inscrits" value={stats.inscrits} icon={UsersIcon} iconClassName="text-primary" iconBgClassName="bg-primary/10" />
        <StatCard label="Réussites" value={`${stats.reussis} / ${stats.evalues}`} icon={CheckCircle2Icon} iconClassName="text-success" iconBgClassName="bg-success-soft" />
        <StatCard label="Échecs" value={stats.echecs} icon={XCircleIcon} iconClassName="text-error" iconBgClassName="bg-error-soft" />
        <StatCard label="Taux de réussite" value={valeur("Taux de réussite")} icon={PercentIcon} iconClassName="text-primary" iconBgClassName="bg-primary/10" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Moyenne classe" value={valeur("Moyenne")} icon={TrendingUpIcon} iconClassName="text-primary" iconBgClassName="bg-primary/10" />
        <StatCard label="Médiane" value={valeur("Médiane")} icon={GaugeIcon} iconClassName="text-primary" iconBgClassName="bg-primary/10" />
        <StatCard label="Min / Max" value={`${valeur("Minimum")} / ${valeur("Maximum")}`} icon={GaugeIcon} iconClassName="text-primary" iconBgClassName="bg-primary/10" />
      </div>

      {!largeurs.ok && (
        <p role="alert" className="rounded-md border border-error-border bg-error-soft px-3 py-2 text-sm text-error-ink">
          Cette salle a {largeurs.matieres} matières : la page 8½ × 14 en tient {largeurs.maximum} au plus sans couper le
          tableau. Le PDF est bloqué ; signalez-le, la mise en page doit être ajustée.
        </p>
      )}
      {depassement && (
        <p role="alert" className="rounded-md border border-error-border bg-error-soft px-3 py-2 text-sm text-error-ink">
          Un bloc du rapport dépasse la hauteur d’une page. Le PDF est bloqué pour ne pas imprimer une page coupée :
          signalez-le, la mise en page doit être ajustée.
        </p>
      )}

      {largeurs.ok && <MesureRapport vue={vue} largeurs={largeurs} onMesures={onMesures} />}

      {/* Aperçu : les pages mêmes du PDF */}
      {largeurs.ok && (
        <div ref={cadreRef} className="w-full overflow-hidden">
          {pages === null ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div ref={pagesRef} className="flex flex-col items-center gap-4">
              {pages.map((_, i) => (
                <div
                  key={i}
                  className="shadow-md ring-1 ring-border"
                  style={{ width: PAGE_PX.width * echelle, height: PAGE_PX.height * echelle, overflow: "hidden" }}
                >
                  <div style={{ width: PAGE_PX.width, transform: `scale(${echelle})`, transformOrigin: "top left" }}>
                    <PageRapport vue={vue} page={pages[i]} largeurs={largeurs} numero={i + 1} total={pages.length} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {erreurPdf && <p role="alert" className="text-sm text-error-ink">{erreurPdf}</p>}

      <Card className="border bg-card shadow-sm">
        <CardContent className="flex justify-end p-4">
          <Button size="lg" onClick={genererPdf} disabled={!imprimable || generation}>
            <FileTextIcon className="mr-2 h-5 w-5" />
            {generation ? "Génération..." : "Générer le rapport PDF 8½×14"}
          </Button>
        </CardContent>
      </Card>
    </>
  )
}
