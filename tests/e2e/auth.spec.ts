import { test, expect } from '@playwright/test';
import { setupJeuEssai, loginAsAdmin, getAdminCredentials } from '../fixtures/jeu-essai';

test.describe('Module AUTH — Authentification', () => {
  test.beforeEach(async () => {
    await setupJeuEssai();
  });

  test('AUTH-001 — Connexion valide avec identifiants corrects', async ({ page }) => {
    // Exigence(s): SR-001 | Priorite: MUST
    const { username, password } = getAdminCredentials();
    await page.goto('/login');
    await page.getByLabel(/nom d'utilisateur/i).fill(username);
    await page.getByLabel(/mot de passe/i).fill(password);
    await page.getByRole('button', { name: /se connecter/i }).click();
    await expect(page).toHaveURL(/\/admin\/dashboard/, { timeout: 15000 });
    await expect(page.getByText(/tableau de bord/i)).toBeVisible();
  });

  test('AUTH-002 — Refus de connexion avec mot de passe incorrect', async ({ page }) => {
    // Exigence(s): SR-001 | Priorite: MUST
    const { username } = getAdminCredentials();
    await page.goto('/login');
    await page.getByLabel(/nom d'utilisateur/i).fill(username);
    await page.getByLabel(/mot de passe/i).fill('MauvaisMotDePasse999!');
    await page.getByRole('button', { name: /se connecter/i }).click();
    // Resultat attendu: titre et texte exacts (lot A, point 7 du cadrage du
    // 2026-12-28), jamais "session expiree", utilisateur reste sur /login
    await expect(page.getByText('Connexion impossible', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(
      page.getByText("Le nom d'utilisateur ou le mot de passe est incorrect. Vérifiez-les, puis réessayez.", { exact: true })
    ).toBeVisible();
    await expect(page.getByText(/session a expiré/i)).toHaveCount(0);
    await expect(page).toHaveURL(/\/login/);
  });

  test('AUTH-003 — Deconnexion et invalidation de session', async ({ page }) => {
    // Exigence(s): SR-001 | Priorite: MUST
    await loginAsAdmin(page);
    await expect(page).toHaveURL(/\/admin\/dashboard/, { timeout: 15000 });

    // Ouvrir le menu utilisateur (bouton avec initiales "SA" ou nom "System Administrator")
    const userMenuBtn = page.getByRole('button').filter({ hasText: /administrator|admin|SA/i }).last();
    await userMenuBtn.click();

    // Cliquer sur Deconnexion
    await page.getByText(/d.connexion/i).click();

    // Resultat attendu: redirection vers /login
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });

    // Tenter d'acceder directement a une page interne
    await page.goto('/admin/dashboard');

    // L'acces direct par URL est refuse — redirection vers la connexion
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
  });
});
