/**
 * Inscription avec photo (chantier 3, lot B, R11 ; défaut D5).
 *
 * D5 : si l'envoi de la photo échouait, l'écran parlait d'un échec
 * d'inscription alors que l'élève était déjà créé, gardait le formulaire
 * rempli (risque de seconde inscription par un nouvel envoi) et n'enregistrait
 * pas les champs personnalisés.
 *
 * Étapes simulées, données fictives.
 */
import { describe, expect, it } from 'vitest'
import { inscrireEleve } from '@/lib/photos/inscription'

const ID = '00000000-0000-4000-8000-00000000e009'

function etapes(over: { photo?: 'ok' | 'refus' | null; champs?: 'ok' | 'refus'; inscription?: 'ok' | 'refus' } = {}) {
  const journal: string[] = []
  return {
    journal,
    etapes: {
      inscrire: async () => {
        journal.push('inscrire')
        if (over.inscription === 'refus') throw new Error('NISU déjà utilisé.')
        return ID
      },
      envoyerPhoto: over.photo === null ? null : async (id: string) => {
        journal.push(`photo:${id}`)
        if (over.photo === 'refus') throw new Error("Format d'image refusé : formats acceptés JPEG, PNG, WEBP.")
      },
      enregistrerChamps: async (id: string) => {
        journal.push(`champs:${id}`)
        if (over.champs === 'refus') throw new Error('Champ refusé.')
      },
    },
  }
}

describe('D5 — la photo échoue, l’élève est déjà inscrit', () => {
  it('issue « inscrit », avec la raison du refus de la photo', async () => {
    const { etapes: e } = etapes({ photo: 'refus' })
    expect(await inscrireEleve(e)).toEqual({
      etat: 'INSCRIT',
      studentId: ID,
      photo: { echec: "Format d'image refusé : formats acceptés JPEG, PNG, WEBP." },
      champs: 'ENREGISTRES',
    })
  })

  it('les champs personnalisés sont quand même enregistrés', async () => {
    const { etapes: e, journal } = etapes({ photo: 'refus' })
    await inscrireEleve(e)
    expect(journal).toEqual(['inscrire', `photo:${ID}`, `champs:${ID}`])
  })
})

describe('R11 — autres issues', () => {
  it('tout réussit', async () => {
    const { etapes: e } = etapes({ photo: 'ok' })
    expect(await inscrireEleve(e)).toEqual({ etat: 'INSCRIT', studentId: ID, photo: 'ENREGISTREE', champs: 'ENREGISTRES' })
  })

  it('sans photo choisie', async () => {
    const { etapes: e, journal } = etapes({ photo: null })
    expect(await inscrireEleve(e)).toEqual({ etat: 'INSCRIT', studentId: ID, photo: 'SANS', champs: 'ENREGISTRES' })
    expect(journal).toEqual(['inscrire', `champs:${ID}`])
  })

  it('inscription refusée : échec, ni photo ni champs envoyés', async () => {
    const { etapes: e, journal } = etapes({ photo: 'ok', inscription: 'refus' })
    expect(await inscrireEleve(e)).toEqual({ etat: 'ECHEC', message: "Ce NISU est déjà utilisé par un autre élève lors de l'inscription de l'élève." })
    expect(journal).toEqual(['inscrire'])
  })

  it('champs personnalisés refusés après l’inscription : toujours « inscrit »', async () => {
    const { etapes: e } = etapes({ photo: 'ok', champs: 'refus' })
    expect(await inscrireEleve(e)).toEqual({ etat: 'INSCRIT', studentId: ID, photo: 'ENREGISTREE', champs: { echec: 'Champ refusé.' } })
  })
})
