/**
 * Lecteurs des réponses photo, libellés de la fenêtre et signal de
 * renouvellement (chantier 3, lot B, R2, R4, R7, R8).
 *
 * Exemples de réponses : § 6 du rapport du lot A. Données fictives.
 */
import { describe, expect, it } from 'vitest'
import {
  lirePhotosDeLEleve,
  lireRenouvellements,
  lireReponseEnvoi,
  photoPourDocument,
} from '@/lib/photos/lecture'
import { libellesFenetre, messageSucces, refusLocal } from '@/lib/photos/envoi'
import {
  correspondAuFiltre,
  optionsFiltrePhoto,
  texteBadgeRenouvellement,
} from '@/lib/photos/renouvellement'
import { messagesInscription } from '@/lib/photos/inscription'

const E1 = '00000000-0000-4000-8000-00000000e001'
const E2 = '00000000-0000-4000-8000-00000000e002'
const E3 = '00000000-0000-4000-8000-00000000e003'
const A2025 = '00000000-0000-4000-8000-000000002025'
const A2026 = '00000000-0000-4000-8000-000000002026'
const URL25 = '/uploads/promotion-photos/fictive-2025.jpg'

const lectureEleve = {
  studentId: E1,
  annees: [
    { academicYearId: A2026, libelle: '2026-2027', debut: '2026-09-01', courante: true, inscrit: true, photo: null },
    { academicYearId: A2025, libelle: '2025-2026', debut: '2025-09-01', courante: false, inscrit: true,
      photo: { id: 'p1', photoUrl: URL25, uploadedAt: '2026-12-29T14:05:12.345Z' } },
  ],
  photoDeProfil: { academicYearId: A2025, photoUrl: URL25 },
  renouvellement: { etat: 'A_JOUR', derniereAnnee: null, anneeCourante: null },
  photoDuDocument: { academicYearId: A2025, photoUrl: URL25, provenance: 'AVANT' },
}

describe('lecture de GET /eleves/:studentId', () => {
  it('lit années, photos, photo de profil et photo du document', () => {
    const l = lirePhotosDeLEleve(lectureEleve)!
    expect(l.annees.map((a) => [a.libelle, a.photo?.photoUrl ?? null])).toEqual([['2026-2027', null], ['2025-2026', URL25]])
    expect(l.photoDeProfil).toBe(URL25)
    expect(l.photoDuDocument).toEqual({ academicYearId: A2025, photoUrl: URL25, provenance: 'AVANT' })
  })

  it('sans academicYearId : photoDuDocument absent (et non null)', () => {
    const sans: Record<string, unknown> = { ...lectureEleve }
    delete sans.photoDuDocument
    expect('photoDuDocument' in lirePhotosDeLEleve(sans)!).toBe(false)
  })

  it('forme inattendue : null, jamais une valeur partielle', () => {
    expect(lirePhotosDeLEleve({ message: 'x' })).toBeNull()
    expect(lirePhotosDeLEleve({ ...lectureEleve, photoDuDocument: { photoUrl: URL25, provenance: 'AILLEURS' } })).toBeNull()
  })

  it('photoPourDocument : photo du serveur, sinon profil, sinon null', () => {
    expect(photoPourDocument(lirePhotosDeLEleve(lectureEleve), '/profil.jpg')).toBe(URL25)
    expect(photoPourDocument(lirePhotosDeLEleve({ ...lectureEleve, photoDuDocument: null }), '/profil.jpg')).toBe('/profil.jpg')
    expect(photoPourDocument(lirePhotosDeLEleve({ ...lectureEleve, photoDuDocument: null }), null)).toBeNull()
    expect(photoPourDocument(null, '  ')).toBeNull()
  })
})

describe('R2, R4 — fenêtre photo', () => {
  it('ajout : titre et bouton « Ajouter la photo AAAA-AAAA », sans avertissement', () => {
    expect(libellesFenetre('2026-2027', false)).toEqual({
      geste: 'AJOUT', titre: 'Ajouter la photo 2026-2027', bouton: 'Ajouter la photo 2026-2027', avertissement: null,
    })
  })

  it('correction : « Corriger la photo AAAA-AAAA » et l’avertissement exact', () => {
    expect(libellesFenetre('2025-2026', true)).toEqual({
      geste: 'CORRECTION',
      titre: 'Corriger la photo 2025-2026',
      bouton: 'Corriger la photo 2025-2026',
      avertissement: "L'ancienne photo de 2025-2026 sera supprimée. Les photos des autres années ne changent pas.",
    })
  })

  it('aucun libellé « Modifier la photo » ni « Remplacer la photo »', () => {
    const tous = JSON.stringify([libellesFenetre('2025-2026', true), libellesFenetre('2025-2026', false)])
    expect(tous).not.toMatch(/Modifier la photo|Remplacer la photo/)
  })

  it('succès selon le geste RENDU par le serveur', () => {
    expect(messageSucces('AJOUT', '2026-2027')).toBe('Photo 2026-2027 ajoutée.')
    expect(messageSucces('CORRECTION', '2025-2026')).toBe('Photo 2025-2026 corrigée.')
  })

  it('lecture de la réponse d’envoi (§ 6 du rapport du lot A)', () => {
    expect(lireReponseEnvoi({
      message: 'Photo corrigée.',
      photo: { id: 'p1', studentId: E1, academicYearId: A2025, photoUrl: URL25, uploadedAt: '2026-12-29T14:05:12.345Z' },
      geste: 'CORRECTION',
      photoDeProfil: URL25,
    })).toEqual({ geste: 'CORRECTION', academicYearId: A2025, photo: { id: 'p1', photoUrl: URL25, uploadedAt: '2026-12-29T14:05:12.345Z' }, photoDeProfil: URL25 })
    expect(lireReponseEnvoi({ message: 'Photo ajoutée.', photo: { photoUrl: URL25 } })).toBeNull()
  })

  it('contrôle local : formats et taille du serveur (5 Mo, JPEG, PNG, WEBP)', () => {
    expect(refusLocal({ type: 'image/webp', size: 5 * 1024 * 1024 })).toBeNull()
    expect(refusLocal({ type: 'image/gif', size: 10 })).toBe('Format refusé : JPG, PNG ou WEBP, 5 Mo au maximum.')
    expect(refusLocal({ type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toBe('Image trop volumineuse : JPG, PNG ou WEBP, 5 Mo au maximum.')
  })
})

const renouvellements = {
  anneeCourante: { academicYearId: A2026, libelle: '2027-2028', debut: '2027-09-01' },
  eleves: [
    { studentId: E2, enrollmentId: 'f2', classSessionId: 'c1', etat: 'SANS_PHOTO', derniereAnnee: null },
    { studentId: E3, enrollmentId: 'f3', classSessionId: 'c1', etat: 'A_RENOUVELER',
      derniereAnnee: { academicYearId: A2025, libelle: '2024-2025', debut: '2024-09-01' } },
  ],
}

describe('R7 — renouvellement', () => {
  it('filtre Photo avec les nombres du serveur', () => {
    const index = lireRenouvellements(renouvellements)
    expect(optionsFiltrePhoto(40, index).map((o) => o.libelle)).toEqual(['Toutes (40)', 'Sans photo (1)', 'À renouveler (1)'])
  })

  it('lecture en échec : ni compte ni faux zéro, filtres indisponibles', () => {
    const opts = optionsFiltrePhoto(40, null)
    expect(opts.map((o) => o.libelle)).toEqual(['Toutes (40)', 'Sans photo (indisponible)', 'À renouveler (indisponible)'])
    expect(opts.filter((o) => o.indisponible).length).toBe(2)
    expect(opts.map((o) => o.libelle).join(' ')).not.toMatch(/\(0\)/)
    expect(correspondAuFiltre(E1, 'SANS_PHOTO', null)).toBe(true) // personne n'est masqué
  })

  it('réponse illisible : traitée comme une lecture en échec', () => {
    expect(lireRenouvellements({ eleves: [{ studentId: E2, etat: 'INCONNU' }], anneeCourante: null })).toBeNull()
    expect(lireRenouvellements('Ok')).toBeNull()
  })

  it('sans année courante : filtres indisponibles, pas « (0) »', () => {
    const index = lireRenouvellements({ anneeCourante: null, eleves: [] })
    expect(optionsFiltrePhoto(3, index).map((o) => o.libelle)).toEqual(['Toutes (3)', 'Sans photo (aucune année courante)', 'À renouveler (aucune année courante)'])
  })

  it('filtrage joint par studentId', () => {
    const index = lireRenouvellements(renouvellements)
    expect([E1, E2, E3].filter((id) => correspondAuFiltre(id, 'SANS_PHOTO', index))).toEqual([E2])
    expect([E1, E2, E3].filter((id) => correspondAuFiltre(id, 'A_RENOUVELER', index))).toEqual([E3])
    expect([E1, E2, E3].filter((id) => correspondAuFiltre(id, 'TOUTES', index))).toEqual([E1, E2, E3])
  })

  it('badge : année de la dernière photo dans le texte accessible ; aucun badge pour SANS_PHOTO', () => {
    const index = lireRenouvellements(renouvellements)!
    expect(texteBadgeRenouvellement(index.parEleve.get(E3))).toEqual({
      visible: 'Photo à renouveler', accessible: 'Photo à renouveler : dernière photo en 2024-2025',
    })
    expect(texteBadgeRenouvellement(index.parEleve.get(E2))).toBeNull()
    expect(texteBadgeRenouvellement(undefined)).toBeNull()
  })
})

describe('R11 — messages de l’inscription', () => {
  it('photo refusée : inscrit, raison, et le dossier de l’élève pour toutes les années (Q6)', () => {
    const m = messagesInscription(
      { etat: 'INSCRIT', studentId: E1, photo: { echec: 'Image trop volumineuse : JPG, PNG ou WEBP, 5 Mo au maximum.' }, champs: 'ENREGISTRES' },
      'Alpha Essai-Fictif',
    )
    expect(m.succes).toBe('Alpha Essai-Fictif est inscrit(e).')
    expect(m.avertissements).toEqual([
      "Sa photo n'est pas enregistrée : Image trop volumineuse : JPG, PNG ou WEBP, 5 Mo au maximum. Ajoutez-la depuis le dossier de l'élève.",
    ])
  })
})
