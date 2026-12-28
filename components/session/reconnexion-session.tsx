"use client";

/**
 * Fenêtre de reconnexion (décisions 4 et 5 d'Edy, correction 5 du
 * 2026-12-28), rendue dans le conteneur de la garde de session, seul élément
 * visible pendant le verrouillage.
 *
 *  - même compte : la page est démasquée telle quelle, rien n'est rechargé
 *    (un rechargement effacerait la saisie refusée) ;
 *  - autre compte : la page est quittée vers l'accueil de son rôle, la saisie
 *    est effacée ;
 *  - nom d'utilisateur vide (Q13) ; Échap ne ferme pas, le fond non plus ;
 *  - le refus s'affiche dans la fenêtre (role="alert"), jamais en toast,
 *    masqué pendant le verrouillage.
 */
import { useEffect, useId, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clientFetch } from "@/lib/client-fetch";
import { messageDeConnexion, type MessageDeConnexion } from "@/lib/connexion/messages";
import { getRoleRoute, type UserType } from "@/lib/data/auth-data";
import type { GestionnaireDeSession, Phase } from "@/lib/session/gestionnaire";

interface ReponseDeConnexion {
  session?: { userId?: string; type?: string };
}

export const TEXTE_SESSION_EXPIREE =
  "Votre session a expiré. Reconnectez-vous avec le même compte pour retrouver votre saisie. Avec un autre compte, elle sera effacée.";

export function ReconnexionSession({
  phase,
  conteneur,
  gestionnaire,
  onFermee,
  onRestituee,
}: {
  /** null : pas de verrouillage. */
  phase: Phase | null;
  conteneur: HTMLElement;
  gestionnaire: GestionnaireDeSession;
  /** La fenêtre se ferme : rendre le focus à la page. */
  onFermee: () => void;
  onRestituee: () => void;
}) {
  const id = useId();
  const [nom, setNom] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<MessageDeConnexion | null>(null);
  const [refusNumero, setRefusNumero] = useState(0);
  const champMotDePasse = useRef<HTMLInputElement>(null);

  const champNom = useRef<HTMLInputElement>(null);

  const ouverte = phase === "verification" || phase === "expiree";
  const verification = phase === "verification";

  // Refus : les champs étaient désactivés pendant l'envoi, le focus est tombé
  // sur body ; il revient au mot de passe, une fois les champs réactivés.
  useEffect(() => {
    if (refusNumero > 0 && !envoi) champMotDePasse.current?.focus();
  }, [refusNumero, envoi]);

  // Vérification terminée sans réponse : le focus passe au premier champ.
  useEffect(() => {
    if (phase === "expiree") champNom.current?.focus();
  }, [phase]);

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnvoi(true);
    setRefus(null);
    try {
      const data = await clientFetch<ReponseDeConnexion>("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: nom, password: motDePasse }),
      });
      const userId = data?.session?.userId;
      if (!userId) throw new Error("Réponse de connexion sans compte.");
      setMotDePasse("");
      setNom("");
      if (gestionnaire.reconnecte(userId, getRoleRoute(data.session?.type as UserType)) === "restituer") {
        onRestituee();
      }
    } catch (err) {
      setMotDePasse("");
      setRefus(messageDeConnexion(err));
      setRefusNumero((n) => n + 1);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <AlertDialog open={ouverte}>
      <AlertDialogContent
        container={conteneur}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => {
          // Sans bouton d'annulation, Radix ne place pas le focus : le premier
          // champ, ou la fenêtre elle-même pendant la vérification.
          e.preventDefault();
          if (champNom.current) champNom.current.focus();
          else (e.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onFermee();
        }}
        aria-busy={verification || undefined}
      >
        {verification ? (
          <AlertDialogHeader>
            <AlertDialogTitle className="heading-4">Vérification de la session</AlertDialogTitle>
            <AlertDialogDescription role="status">Un instant, vérification auprès des autres onglets…</AlertDialogDescription>
          </AlertDialogHeader>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="heading-4">Session expirée</AlertDialogTitle>
              <AlertDialogDescription className="rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-warning-ink">
                <span id={`${id}-texte`}>{TEXTE_SESSION_EXPIREE}</span>
              </AlertDialogDescription>
            </AlertDialogHeader>

            <form onSubmit={soumettre} className="space-y-4" noValidate>
              {refus && (
                <div id={`${id}-refus`} role="alert" className="rounded-md border border-error-border bg-error-soft px-3 py-2 text-sm text-error-ink">
                  <p className="font-semibold">{refus.titre}</p>
                  <p>{refus.texte}</p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-nom`}>Nom d&apos;utilisateur</Label>
                <Input
                  ref={champNom}
                  id={`${id}-nom`}
                  aria-describedby={refus ? `${id}-refus ${id}-texte` : `${id}-texte`}
                  aria-invalid={refus ? true : undefined}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={nom}
                  onChange={(e) => setNom(e.target.value)}
                  disabled={envoi}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-mdp`}>Mot de passe</Label>
                <Input
                  ref={champMotDePasse}
                  id={`${id}-mdp`}
                  aria-describedby={refus ? `${id}-refus` : undefined}
                  aria-invalid={refus ? true : undefined}
                  type="password"
                  autoComplete="current-password"
                  value={motDePasse}
                  onChange={(e) => setMotDePasse(e.target.value)}
                  disabled={envoi}
                  required
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={envoi || !nom || !motDePasse}>
                  {envoi ? "Connexion en cours…" : "Se reconnecter"}
                </Button>
              </div>
            </form>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
