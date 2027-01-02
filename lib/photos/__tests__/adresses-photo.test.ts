/**
 * Toute adresse de photo affichée passe par normalizeUploadUrl (chantier 3,
 * lot B, R10 ; défaut D4).
 *
 * D4 : la liste des élèves de l'année affichait `profilePhoto` tel quel. Une
 * adresse ancienne ABSOLUE (`http://hôte/uploads/…`, lib/upload-url.ts) ne
 * passait donc pas par la réécriture /uploads de Next.js et ne s'affichait pas.
 *
 * Contrôle statique : chaque `src={…}` qui nomme une photo dans app/ et
 * components/ doit appeler normalizeUploadUrl, ou figurer dans la liste
 * ci-dessous avec sa raison. Le rendu lui-même n'est pas testé (pas de
 * navigateur dans la suite Vitest).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { normalizeUploadUrl } from '@/lib/upload-url'

const RACINE = join(__dirname, '..', '..', '..')

/** Exceptions connues : fichier → expression, avec la raison. */
const EXCEPTIONS: Record<string, { expression: string; raison: string }[]> = {
  'components/releve/ReleveNotesPrintable.tsx': [
    { expression: 'photo', raison: 'déjà normalisée plus haut (const photo = normalizeUploadUrl(...)) ; gabarit intouchable (R9)' },
  ],
  'components/BulletinScolaire.tsx': [
    { expression: 'data.photoUrl', raison: 'composant jamais rendu (seul son type BulletinData est importé) ; gabarit intouchable (R9)' },
  ],
  'components/school/students/student-enroll-form.tsx': [
    { expression: 'form.photo', raison: 'aperçu local (adresse data: du fichier choisi), jamais une adresse du serveur' },
  ],
}

function fichiersTsx(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === 'node_modules' ? [] : fichiersTsx(chemin)
    return nom.endsWith('.tsx') ? [chemin] : []
  })
}

function adressesNonNormalisees(): string[] {
  const ecarts: string[] = []
  for (const dossier of ['app', 'components']) {
    for (const chemin of fichiersTsx(join(RACINE, dossier))) {
      const rel = relative(RACINE, chemin).replace(/\\/g, '/')
      const lignes = readFileSync(chemin, 'utf8').split(/\r?\n/)
      lignes.forEach((ligne, i) => {
        for (const m of ligne.matchAll(/src=\{([^}]*)\}/g)) {
          const expression = m[1].trim()
          if (!/photo/i.test(expression) || expression.includes('normalizeUploadUrl')) continue
          if ((EXCEPTIONS[rel] ?? []).some((e) => e.expression === expression)) continue
          ecarts.push(`${rel}:${i + 1} src={${expression}}`)
        }
      })
    }
  }
  return ecarts
}

describe('R10 — adresses de photo normalisées', () => {
  it('aucune adresse de photo affichée sans normalizeUploadUrl (D4)', () => {
    expect(adressesNonNormalisees()).toEqual([])
  })

  it('normalizeUploadUrl rend lisible une ancienne adresse absolue', () => {
    expect(normalizeUploadUrl('http://localhost:4888/uploads/promotion-photos/fictive.jpg')).toBe('/uploads/promotion-photos/fictive.jpg')
  })
})
