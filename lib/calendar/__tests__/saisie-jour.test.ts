import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { afficherJour, bornesDeLAnnee, jourPourChamp, refusDuJour } from '../saisie-jour'

const annee = {
  name: '2026-2027',
  startDate: '2026-09-02T00:00:00.000Z',
  endDate: '2027-06-29T00:00:00.000Z',
}
const jour = (date: string, libelle = 'Fête du Drapeau') => refusDuJour({ date, libelle }, annee)

describe('refusDuJour', () => {
  it('accepte un jour de l’année, bornes comprises', () => {
    for (const d of ['2027-05-18', '2026-09-02', '2027-06-29']) expect(jour(d)).toBeNull()
  })
  it('refuse une date sans année, vide ou inexistante', () => {
    for (const d of ['18/05', '01/01', '02/11', '', '2027-02-30']) {
      expect(jour(d)).toBe('Choisissez une date complète (jour, mois et année).')
    }
  })
  it('refuse un jour hors de l’année et donne les bornes', () => {
    expect(jour('2026-09-01')).toBe(
      'Le 1er septembre 2026 est hors de « 2026-2027 » (du 2 septembre 2026 au 29 juin 2027).',
    )
    expect(jour('2027-06-30')).toContain('est hors de')
  })
  it('refuse un nom vide et l’absence d’année active', () => {
    expect(jour('2027-05-18', '   ')).toBe('Indiquez un nom.')
    expect(refusDuJour({ date: '2027-05-18', libelle: 'X' }, null)).toContain('Aucune année scolaire active')
  })
  it('ne bloque pas si les bornes de l’année sont illisibles', () => {
    const illisible = { ...annee, startDate: '??' }
    expect(bornesDeLAnnee(illisible)).toBeNull()
    expect(refusDuJour({ date: '2027-05-18', libelle: 'X' }, illisible)).toBeNull()
  })
})

describe('affichage', () => {
  it('ne décale pas le jour', () => {
    expect(afficherJour('2027-01-15T00:00:00.000Z')).toBe('15 janvier 2027')
    expect(jourPourChamp('2027-05-18T00:00:00.000Z')).toBe('2027-05-18')
  })
  it('dit qu’une date est illisible', () => {
    expect(afficherJour('18/05')).toBe('Date illisible')
    expect(jourPourChamp('18/05')).toBe('')
  })
})

describe('envoi au serveur', () => {
  // Sans Content-Type, Express ignore le corps et répond « name is required ».
  it('chaque corps JSON de la page Établissement est annoncé comme JSON', () => {
    const page = readFileSync('app/admin/settings/page.tsx', 'utf8')
    const corps = page.match(/body: JSON\.stringify\(/g)?.length ?? 0
    const annonces = page.match(/headers: \{ "Content-Type": "application\/json" \},\s*body: JSON\.stringify\(/g)?.length ?? 0
    expect(corps).toBeGreaterThan(4)
    expect(annonces).toBe(corps)
  })
})
