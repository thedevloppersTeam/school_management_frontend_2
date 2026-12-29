"use client";

/**
 * Avertissement 2 minutes avant la fermeture de la session (décision 3 d'Edy,
 * Q12 : avec « Se déconnecter »).
 *
 * Le focus va à « Rester connecté » (bouton d'annulation de l'AlertDialog,
 * focalisé par Radix à l'ouverture). Échap ne ferme pas : la touche est une
 * activité, qui relance la session et ferme l'avertissement d'elle-même.
 * Le décompte n'est pas annoncé chaque seconde : le lecteur d'écran lit une
 * seule fois la description, le décompte visuel lui est masqué.
 */
import { useEffect, useState } from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

function decompte(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(s / 60);
  const sec = String(s % 60).padStart(2, "0");
  return min > 0 ? `${min} min ${sec} s` : `${sec} s`;
}

function Decompte({ echeance }: { echeance: number }) {
  const [maintenant, setMaintenant] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setMaintenant(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <p aria-hidden="true" className="text-sm font-medium tabular-nums text-warning-ink">
      Fermeture dans {decompte(echeance - maintenant)}
    </p>
  );
}

export function AvertissementSession({
  ouvert,
  echeance,
  reseauIndisponible,
  conteneur,
  onResterConnecte,
  onDeconnexion,
}: {
  ouvert: boolean;
  echeance: number;
  reseauIndisponible: boolean;
  conteneur: HTMLElement;
  onResterConnecte: () => void;
  onDeconnexion: () => void;
}) {
  return (
    <AlertDialog open={ouvert}>
      <AlertDialogContent container={conteneur} onEscapeKeyDown={(e) => e.preventDefault()}>
        <AlertDialogHeader>
          <AlertDialogTitle className="heading-4">Votre session va se fermer</AlertDialogTitle>
          <AlertDialogDescription>
            Sans activité, la session se fermera dans 2 minutes. Votre saisie reste à l&apos;écran.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {ouvert && <Decompte echeance={echeance} />}
        {reseauIndisponible && (
          <p role="alert" className="rounded-md border border-error-border bg-error-soft px-3 py-2 text-sm text-error-ink">
            Le serveur ne répond pas. Vérifiez la connexion, puis choisissez à nouveau « Rester connecté ».
          </p>
        )}
        <AlertDialogFooter>
          {/* Destructif : l'action Déconnexion, comme l'entrée du menu (DESIGN.md). */}
          <Button variant="outline" className="text-destructive hover:text-destructive" onClick={onDeconnexion}>
            Se déconnecter
          </Button>
          <AlertDialogPrimitive.Cancel asChild>
            <Button onClick={onResterConnecte}>Rester connecté</Button>
          </AlertDialogPrimitive.Cancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
