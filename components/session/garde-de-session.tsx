"use client";

/**
 * Garde de session (lot A, décisions d'Edy du 2026-12-28), montée par les
 * coques /admin et /teacher une fois le compte connu.
 *
 *  - démarre le gestionnaire de l'onglet (lib/session/gestionnaire.ts) ;
 *  - transmet l'activité (clic, touche, molette ; pas le mouvement de souris)
 *    et les réveils (onglet visible, focus, pageshow, réseau rétabli) ;
 *  - verrouillage : masque TOUT le contenu de body sans rien démonter
 *    (lib/session/masquage.ts) et affiche la fenêtre de reconnexion dans son
 *    conteneur dédié, seul élément visible ;
 *  - rend le focus à l'élément qui l'avait avant le verrouillage.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useToast } from "@/components/ui/use-toast";
import {
  INSTANTANE_INACTIF,
  abonnerSession,
  arreterSession,
  demarrerSession,
  gestionnaireActif,
  lireInstantaneSession,
} from "@/lib/session/gestionnaire";
import { ATTRIBUT_CONTENEUR, garderLeConteneurAccessible, masquerLaPage } from "@/lib/session/masquage";
import { AvertissementSession } from "@/components/session/avertissement-session";
import { ReconnexionSession } from "@/components/session/reconnexion-session";

const ACTIVITE = ["keydown", "pointerdown", "wheel"] as const;

const abonnerRien = () => () => {};

export function GardeDeSession({
  utilisateur,
  onDeconnexion,
  children,
}: {
  /** Identifiant du compte connecté (réponse de /me). */
  utilisateur: string;
  /** Déconnexion volontaire (bouton « Se déconnecter » de l'avertissement). */
  onDeconnexion: () => void;
  children: React.ReactNode;
}) {
  const { dismiss } = useToast();
  const instantane = useSyncExternalStore(abonnerSession, lireInstantaneSession, () => INSTANTANE_INACTIF);
  const client = useSyncExternalStore(abonnerRien, () => true, () => false);
  const [conteneur, setConteneur] = useState<HTMLDivElement | null>(null);
  const focusAvant = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const g = demarrerSession(utilisateur);
    const options: AddEventListenerOptions = { capture: true, passive: true };
    const activite = () => g.notifierActivite();
    const visibilite = () => {
      if (document.visibilityState === "visible") void g.surRetourVisible();
    };
    const reveil = () => g.surReveil();
    const enLigne = () => g.surReseauRetabli();

    for (const t of ACTIVITE) document.addEventListener(t, activite, options);
    document.addEventListener("visibilitychange", visibilite);
    window.addEventListener("focus", reveil);
    window.addEventListener("pageshow", reveil);
    window.addEventListener("online", enLigne);

    return () => {
      for (const t of ACTIVITE) document.removeEventListener(t, activite, options);
      document.removeEventListener("visibilitychange", visibilite);
      window.removeEventListener("focus", reveil);
      window.removeEventListener("pageshow", reveil);
      window.removeEventListener("online", enLigne);
      arreterSession(g);
    };
  }, [utilisateur]);

  const verrouille = instantane.phase === "verification" || instantane.phase === "expiree";
  const fenetreOuverte = verrouille || instantane.phase === "avertissement";

  // Focus de la page à rendre au déverrouillage : relevé dès l'avertissement
  // (sinon on mémoriserait « Rester connecté », démonté ensuite), jamais dans
  // une fenêtre de session. display: none le fait perdre.
  useLayoutEffect(() => {
    if (!fenetreOuverte) return;
    const actif = document.activeElement;
    if (actif instanceof HTMLElement && actif !== document.body && !conteneur?.contains(actif)) {
      focusAvant.current = actif;
    }
  }, [fenetreOuverte, verrouille, conteneur]);

  // Une fenêtre de session ouverte reste lisible au lecteur d'écran, même
  // au-dessus d'une modale de la page.
  useLayoutEffect(() => {
    if (!fenetreOuverte || !conteneur) return;
    return garderLeConteneurAccessible(conteneur);
  }, [fenetreOuverte, conteneur]);

  useLayoutEffect(() => {
    if (!verrouille || !conteneur) return;
    return masquerLaPage(conteneur);
  }, [verrouille, conteneur]);

  const rendreLeFocus = useCallback(() => {
    const cible = focusAvant.current;
    focusAvant.current = null;
    if (cible?.isConnected) cible.focus();
    else document.getElementById("contenu-principal")?.focus();
  }, []);

  // Déverrouillé : les toasts accumulés pendant le verrouillage (« session
  // expirée » d'un enregistrement refusé) ne disent plus rien de vrai.
  const surRestitution = useCallback(() => dismiss(), [dismiss]);

  const g = gestionnaireActif();

  return (
    <>
      {children}
      {client &&
        createPortal(
          <div {...{ [ATTRIBUT_CONTENEUR]: "" }} ref={setConteneur}>
            {g && conteneur && (
              <>
                <AvertissementSession
                  ouvert={instantane.phase === "avertissement"}
                  echeance={instantane.echeance}
                  reseauIndisponible={instantane.reseauIndisponible}
                  conteneur={conteneur}
                  onResterConnecte={() => void g.resterConnecte()}
                  onDeconnexion={onDeconnexion}
                />
                <ReconnexionSession
                  phase={verrouille ? instantane.phase : null}
                  conteneur={conteneur}
                  gestionnaire={g}
                  onFermee={rendreLeFocus}
                  onRestituee={surRestitution}
                />
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
