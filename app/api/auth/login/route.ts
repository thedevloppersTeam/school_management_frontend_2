/**
 * POST /api/auth/login
 * Proxy → POST https://apicpmsl.stelloud.cloud/api/users/login
 *
 * Authentifie un utilisateur et propage le cookie de session.
 * Body : { username: string, password: string }
 * Public : pas d'auth requise (mais rate limité).
 *
 * Note : utilise forwardSetCookie pour propager connect.sid du backend
 * vers le browser (sinon la session ne serait pas créée côté client).
 *
 * SEC-A07-001 : rate limit anti brute-force (30 mots de passe refusés / 15 min
 * / IP). Q7 (2026-12-28) : seule une réponse 401 de l'API compte ; une
 * connexion réussie, un 403 ou un 429 de l'API ne comptent pas.
 *
 * Le serveur limite lui aussi les tentatives de connexion, par identifiant et
 * par adresse : l'adresse du visiteur lui est transmise (X-Forwarded-For), et
 * sa réponse 429 est relayée telle quelle, comme toute autre réponse.
 */
import { NextRequest, NextResponse } from "next/server";
import { backendFetch } from "@/lib/backend";
import { CODE_LIMITE_INTERFACE, texteLimiteInterface } from "@/lib/connexion/limite";
import {
  consulterLimite,
  enregistrerTentative,
  getClientIp,
  buildRateLimitHeaders,
  RATE_LIMITS,
} from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  // ─── Rate limit anti brute-force (SEC-A07-001) ───────────────────
  // Limite : 30 refus / 15 min / IP. Au-delà → 429 + Retry-After.
  // Note : reset au redémarrage du serveur (acceptable, voir lib/rate-limit.ts).
  const ip = getClientIp(request.headers);
  const limitCheck = consulterLimite(ip, RATE_LIMITS.login);

  if (!limitCheck.allowed) {
    // Log structuré (anti-brute force tracking)
    // Sera amélioré avec Pino quand on traitera SEC-A09-001.
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "rate_limit_exceeded",
        route: "/api/auth/login",
        ip,
        retryAfterSec: limitCheck.retryAfterSec,
        timestamp: new Date().toISOString(),
      }),
    );

    const minutes = Math.ceil(limitCheck.retryAfterSec / 60);
    return NextResponse.json(
      {
        code: CODE_LIMITE_INTERFACE,
        message: texteLimiteInterface(minutes),
      },
      {
        status: 429,
        headers: buildRateLimitHeaders(limitCheck, RATE_LIMITS.login),
      },
    );
  }

  // ─── Forward au backend, avec l'adresse du visiteur ─────────────
  const response = await backendFetch(request, "/api/users/login", "POST", {
    forwardSetCookie: true,
    clientIp: ip,
  });

  // Seul un refus des identifiants compte dans la limite.
  if (response.status === 401) enregistrerTentative(ip, RATE_LIMITS.login);

  return response;
}
