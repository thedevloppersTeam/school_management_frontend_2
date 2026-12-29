/**
 * Gestionnaire de session d'un onglet (lot A, décisions d'Edy du 2026-12-28).
 *
 * Il tient l'échéance de la session (lib/session/etat.ts), envoie le signal
 * d'activité (GET /api/auth/me), parle aux autres onglets
 * (lib/session/canal.ts) et dit à la garde (components/session) s'il faut
 * avertir ou verrouiller. Il ne touche jamais au DOM et ne stocke rien sur le
 * poste.
 *
 * Expiration calculée localement : la page est masquée tout de suite, les
 * autres onglets sont interrogés, et la session n'est fermée
 * (POST /api/auth/logout) qu'après 1 seconde sans réponse d'un onglet du même
 * compte dont le signal a moins de 30 minutes. Un 401 verrouille sans
 * attendre. Un réseau coupé ne verrouille jamais.
 *
 * Les dépendances du navigateur (horloge, minuteries, canal, réseau,
 * navigation) sont injectées : `creerGestionnaireDeSession` se teste en Node.
 */
import { lireMoi as lireMoiNavigateur, type LectureMoi } from "@/lib/data/auth-data"
import {
  ATTENTE_REPONSE_ONGLETS_MS,
  delaiSignalDiffere,
  doitSignaler,
  echeance,
  etatSession,
  prochainReveil,
} from "./etat"
import { appliquerMessage, estMessageCanal, type EtatOnglet, type MessageCanal } from "./canal"
import { issueDeReconnexion, type IssueDeReconnexion } from "./reconnexion"
import { classerStatut } from "./reponse"

export type Phase = "active" | "avertissement" | "verification" | "expiree"

export interface Instantane {
  readonly phase: Phase
  /** Heure de fermeture prévue (dernier signal réussi + 30 minutes). */
  readonly echeance: number
  /** Le dernier signal n'a pas atteint le serveur (réseau coupé). */
  readonly reseauIndisponible: boolean
}

export interface Canal {
  publier(message: MessageCanal): void
  fermer(): void
}

export interface Dependances {
  maintenant(): number
  planifier(fn: () => void, ms: number): unknown
  annuler(id: unknown): void
  /** null : pas de canal (navigateur sans BroadcastChannel), l'onglet vit seul. */
  ouvrirCanal(recevoir: (message: unknown) => void): Canal | null
  lireMoi(): Promise<LectureMoi>
  fermerSessionServeur(): Promise<void>
  /** Quitte la page sans retour possible (changement de compte). */
  quitter(vers: string): void
  /** Destination après un changement de compte détecté sans connaître le rôle. */
  accueil: string
}

export interface GestionnaireDeSession {
  instantane(): Instantane
  abonner(ecouteur: () => void): () => void
  /** Clic, touche ou molette. */
  notifierActivite(): void
  /** Bouton « Rester connecté ». */
  resterConnecte(): Promise<void>
  /** L'onglet redevient visible : état recalculé, puis /me relu. */
  surRetourVisible(): Promise<void>
  /** Minuterie en retard, focus, pageshow : état recalculé depuis l'heure. */
  surReveil(): void
  /** Réseau rétabli : un signal en attente part. */
  surReseauRetabli(): void
  /** 401 reçu : verrouillage immédiat (sans effet après le premier). */
  signalerExpiration(): void
  /** Reconnexion réussie dans la fenêtre de cet onglet. */
  reconnecte(userId: string, accueilDuRole: string): IssueDeReconnexion
  /** Message aux autres onglets (déconnexion par le menu, par exemple). */
  annoncer(message: MessageCanal): void
  /** Vrai quand la garde quitte elle-même la page : pas d'alerte de sortie. */
  sortieVolontaire(): boolean
  arreter(): void
}

export function creerGestionnaireDeSession(userId: string, d: Dependances): GestionnaireDeSession {
  let etat: EtatOnglet = { userId, dernierSignalOk: d.maintenant(), verrou: "aucun" }
  let derniereActivite = 0
  let signalEnCours = false
  let reseauIndisponible = false
  let sortie = false
  let arrete = false
  let minuterie: unknown = null
  let attente: unknown = null
  let differe: unknown = null
  const ecouteurs = new Set<() => void>()

  function calculer(): Instantane {
    let phase: Phase
    if (etat.verrou === "expiree") phase = "expiree"
    else if (etat.verrou === "verification") phase = "verification"
    else {
      const e = etatSession({ dernierSignalOk: etat.dernierSignalOk, maintenant: d.maintenant() })
      phase = e === "expiree" ? "verification" : e
    }
    return { phase, echeance: echeance(etat.dernierSignalOk), reseauIndisponible }
  }

  let courant = calculer()

  function publier() {
    const suivant = calculer()
    if (
      suivant.phase === courant.phase &&
      suivant.echeance === courant.echeance &&
      suivant.reseauIndisponible === courant.reseauIndisponible
    ) {
      return
    }
    courant = suivant
    for (const e of ecouteurs) e()
  }

  const canal = d.ouvrirCanal(recevoir)

  function diffuser(message: MessageCanal) {
    canal?.publier(message)
  }

  function planifierReveil() {
    if (minuterie !== null) d.annuler(minuterie)
    minuterie = null
    if (arrete || etat.verrou !== "aucun") return
    const delai = prochainReveil({ dernierSignalOk: etat.dernierSignalOk, maintenant: d.maintenant() })
    minuterie = d.planifier(() => {
      minuterie = null
      evaluer()
    }, delai)
  }

  function evaluer() {
    if (arrete) return
    if (
      etat.verrou === "aucun" &&
      etatSession({ dernierSignalOk: etat.dernierSignalOk, maintenant: d.maintenant() }) === "expiree"
    ) {
      commencerVerification()
    }
    publier()
    planifierReveil()
  }

  function commencerVerification() {
    etat = { ...etat, verrou: "verification" }
    diffuser({ type: "demande-etat" })
    if (attente !== null) d.annuler(attente)
    attente = d.planifier(() => {
      attente = null
      if (!arrete && etat.verrou === "verification") fermer()
    }, ATTENTE_REPONSE_ONGLETS_MS)
  }

  function fermer() {
    etat = { ...etat, verrou: "expiree" }
    diffuser({ type: "expiree" })
    publier()
    planifierReveil()
    d.fermerSessionServeur().catch(() => {
      // Au mieux : sans réponse, le serveur ferme la session à son échéance.
    })
  }

  function effacer(vers: string) {
    sortie = true
    d.quitter(vers)
  }

  function recevoir(brut: unknown) {
    if (arrete || !estMessageCanal(brut)) return
    const { etat: suivant, reaction } = appliquerMessage(etat, brut, d.maintenant())
    etat = suivant
    if (reaction.type === "effacer") {
      effacer(d.accueil)
      return
    }
    if (reaction.type === "repondre") diffuser(reaction.message)
    evaluer()
  }

  /**
   * `signal` : l'activité compte, l'échéance avance pour tous les onglets.
   * `identite` (retour sur l'onglet, sans activité) : /me n'est relu que pour
   * comparer le compte ; l'échéance ne bouge pas (aucun signal sans activité).
   */
  async function envoyerSignal(mode: "signal" | "identite" = "signal") {
    if (signalEnCours || arrete) return
    signalEnCours = true
    let lecture: LectureMoi
    try {
      lecture = await d.lireMoi()
    } finally {
      signalEnCours = false
    }
    if (arrete) return
    switch (lecture.statut) {
      case "connecte":
        if (lecture.compte.id !== etat.userId) {
          effacer(d.accueil)
          return
        }
        reseauIndisponible = false
        if (mode === "signal" && etat.verrou === "aucun") {
          etat = { ...etat, dernierSignalOk: d.maintenant() }
          diffuser({ type: "signal-ok", userId: etat.userId, at: etat.dernierSignalOk })
        }
        break
      case "expiree":
        signalerExpiration()
        return
      case "injoignable":
        reseauIndisponible = true
        break
      case "refuse":
        break
    }
    evaluer()
  }

  function signalerExpiration() {
    if (arrete || etat.verrou === "expiree") return
    etat = { ...etat, verrou: "expiree" }
    diffuser({ type: "expiree" })
    publier()
    planifierReveil()
  }

  function essayerSignal(force: boolean) {
    if (arrete || etat.verrou !== "aucun") return
    const maintenant = d.maintenant()
    if (doitSignaler({ derniereActivite, dernierSignalOk: etat.dernierSignalOk, maintenant, force })) {
      void envoyerSignal()
      return
    }
    // Activité trop proche du dernier signal : il part à dernier signal + 5 min.
    const delai = delaiSignalDiffere({ derniereActivite, dernierSignalOk: etat.dernierSignalOk, maintenant })
    if (delai === null || differe !== null) return
    differe = d.planifier(() => {
      differe = null
      essayerSignal(false)
    }, delai)
  }

  // Le montage de la coque suit une lecture réussie de /me : c'est un signal.
  diffuser({ type: "signal-ok", userId, at: etat.dernierSignalOk })
  planifierReveil()

  return {
    instantane: () => courant,
    abonner(ecouteur) {
      ecouteurs.add(ecouteur)
      return () => ecouteurs.delete(ecouteur)
    },
    notifierActivite() {
      if (arrete || etat.verrou !== "aucun") return
      const maintenant = d.maintenant()
      // L'état d'abord : une activité après l'échéance ne relance rien.
      if (etatSession({ dernierSignalOk: etat.dernierSignalOk, maintenant }) === "expiree") {
        evaluer()
        return
      }
      derniereActivite = maintenant
      essayerSignal(false)
    },
    async resterConnecte() {
      if (arrete || etat.verrou !== "aucun") return
      if (etatSession({ dernierSignalOk: etat.dernierSignalOk, maintenant: d.maintenant() }) === "expiree") {
        evaluer()
        return
      }
      await envoyerSignal()
    },
    async surRetourVisible() {
      evaluer()
      if (arrete || etat.verrou !== "aucun") return
      await envoyerSignal("identite")
    },
    surReveil: evaluer,
    surReseauRetabli() {
      essayerSignal(false)
    },
    signalerExpiration,
    reconnecte(nouvelId, accueilDuRole) {
      const issue = issueDeReconnexion(etat.userId, nouvelId)
      diffuser({ type: "connexion", userId: nouvelId })
      if (issue === "effacer") {
        effacer(accueilDuRole)
        return issue
      }
      etat = { userId: nouvelId, dernierSignalOk: d.maintenant(), verrou: "aucun" }
      reseauIndisponible = false
      evaluer()
      return issue
    },
    annoncer: diffuser,
    sortieVolontaire: () => sortie,
    arreter() {
      arrete = true
      if (minuterie !== null) d.annuler(minuterie)
      if (attente !== null) d.annuler(attente)
      if (differe !== null) d.annuler(differe)
      minuterie = null
      attente = null
      differe = null
      canal?.fermer()
      ecouteurs.clear()
    },
  }
}

// ── Navigateur ──────────────────────────────────────────────────────────────

const NOM_DU_CANAL = "cpmsl-session"

/** Canal entre onglets ; null sans BroadcastChannel (l'onglet vit seul). */
export function ouvrirCanalNavigateur(recevoir: (message: unknown) => void): Canal | null {
  if (typeof BroadcastChannel === "undefined") return null
  try {
    const bc = new BroadcastChannel(NOM_DU_CANAL)
    bc.onmessage = (e: MessageEvent) => recevoir(e.data)
    return {
      publier(message) {
        try {
          bc.postMessage(message)
        } catch {
          // Canal fermé : l'onglet continue seul.
        }
      },
      fermer: () => bc.close(),
    }
  } catch {
    return null
  }
}

export function dependancesNavigateur(): Dependances {
  return {
    maintenant: () => Date.now(),
    planifier: (fn, ms) => window.setTimeout(fn, ms),
    annuler: (id) => window.clearTimeout(id as number),
    ouvrirCanal: ouvrirCanalNavigateur,
    lireMoi: lireMoiNavigateur,
    async fermerSessionServeur() {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" })
    },
    quitter: (vers) => window.location.replace(vers),
    // La garde de la coque d'administration renvoie un enseignant vers son espace.
    accueil: "/admin/dashboard",
  }
}

// ── Gestionnaire de l'onglet (un seul, monté par la garde de la coque) ──────

export const INSTANTANE_INACTIF: Instantane = { phase: "active", echeance: 0, reseauIndisponible: false }

let actif: GestionnaireDeSession | null = null
const ecouteursDuModule = new Set<() => void>()
let desabonnerActif: (() => void) | null = null

function notifierModule() {
  for (const e of ecouteursDuModule) e()
}

export function demarrerSession(userId: string, d: Dependances = dependancesNavigateur()): GestionnaireDeSession {
  if (actif) arreterSession(actif)
  const g = creerGestionnaireDeSession(userId, d)
  actif = g
  desabonnerActif = g.abonner(notifierModule)
  notifierModule()
  return g
}

export function arreterSession(g: GestionnaireDeSession): void {
  g.arreter()
  if (actif !== g) return
  actif = null
  desabonnerActif?.()
  desabonnerActif = null
  notifierModule()
}

export function gestionnaireActif(): GestionnaireDeSession | null {
  return actif
}

export function gardeMontee(): boolean {
  return actif !== null
}

/** Pour useSyncExternalStore. */
export function abonnerSession(ecouteur: () => void): () => void {
  ecouteursDuModule.add(ecouteur)
  return () => ecouteursDuModule.delete(ecouteur)
}

export function lireInstantaneSession(): Instantane {
  return actif ? actif.instantane() : INSTANTANE_INACTIF
}

/** 401 reçu par un appel au serveur : sans effet si aucune garde n'est montée. */
export function signalerExpiration(): void {
  actif?.signalerExpiration()
}

/** Pour les appels fetch directs des écrans de saisie. */
export function signalerSiExpiree(status: number): void {
  if (classerStatut(status) === "expiree") signalerExpiration()
}

export function estSortieVolontaire(): boolean {
  return actif?.sortieVolontaire() ?? false
}

/** Déconnexion par le menu : les autres onglets se verrouillent. */
export function annoncerDeconnexion(): void {
  actif?.annoncer({ type: "deconnexion" })
}

/** Connexion réussie sur /login (aucune garde montée) : prévient les autres onglets. */
export function annoncerConnexion(userId: string): void {
  const canal = ouvrirCanalNavigateur(() => {})
  canal?.publier({ type: "connexion", userId })
  canal?.fermer()
}
