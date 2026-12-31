/**
 * Rapport de classe — nom court d'une matière, titre de sa colonne (décision
 * d'Edy du 2026-12-31, T1 à T5 ; remplace le code de la matière, illisible :
 * « SCIENC28AF »). Fonction pure, tirée du champ `nom` du serveur.
 *
 * Règles, dans cet ordre :
 * 1. nom entier connu : son nom court (« Sciences de la vie et de la terre
 *    (SVT) » → « SVT ») ;
 * 2. mots connus abrégés, sans tenir compte de la casse ni des accents ; si un
 *    mot l'est, le titre est remis en casse de phrase : première lettre en
 *    majuscule, les autres mots en minuscules, sigles gardés (SVT, TIC, EPS) ;
 *    sinon la casse du serveur est gardée (« Littérature / Création ») ;
 * 3. « / » entouré d'espaces, pour permettre le passage à la ligne ;
 * 4. un mot de plus de 12 lettres est abrégé à 9 lettres suivies d'un point.
 */

/** Clé de comparaison : sans accents, en minuscules, espaces simples. */
function cle(texte: string): string {
  return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Noms entiers (clé → nom court). */
const NOMS_ENTIERS: Readonly<Record<string, string>> = {
  'sciences de la vie et de la terre (svt)': 'SVT',
}

/** Mots abrégés (clé → abréviation). */
const MOTS: Readonly<Record<string, string>> = {
  mathematiques: 'Maths',
  communication: 'Com.',
  enseignement: 'Ens.',
  enseignements: 'Ens.',
  experimentale: 'expér.',
  experimentales: 'expér.',
  etrangere: 'étr.',
  etrangeres: 'étr.',
  histoire: 'Hist.',
  geographie: 'géo.',
  informatique: 'Info.',
}

/** Au-delà de MOT_MAX lettres, un mot est réduit à MOT_ABREGE lettres et un point. */
export const MOT_MAX = 12
export const MOT_ABREGE = 9

const LETTRES = /\p{L}+/gu
const MOT = /[\p{L}\p{N}]+/gu

/** Sigle : deux signes au moins, une lettre au moins, aucune minuscule. */
function estSigle(mot: string): boolean {
  return mot.length >= 2 && /\p{L}/u.test(mot) && mot === mot.toUpperCase()
}

function casseDePhrase(texte: string): string {
  let rang = 0
  return texte.replace(MOT, (mot) => {
    const premier = rang++ === 0
    if (estSigle(mot)) return mot
    const bas = mot.toLowerCase()
    return premier ? bas.charAt(0).toUpperCase() + bas.slice(1) : bas
  })
}

/** Nom court d'une matière ; « » pour un nom vide. */
export function nomCourt(nom: string): string {
  const propre = nom.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!propre) return ''
  const entier = NOMS_ENTIERS[cle(propre)]
  if (entier) return entier

  let abrege = false
  let texte = propre.replace(LETTRES, (mot) => {
    const court = MOTS[cle(mot)]
    if (!court) return mot
    abrege = true
    return court
  })
  if (abrege) texte = casseDePhrase(texte)
  texte = texte.replace(/\s*\/\s*/g, ' / ').trim()
  return texte.replace(LETTRES, (mot) => {
    const signes = Array.from(mot)
    return signes.length > MOT_MAX ? `${signes.slice(0, MOT_ABREGE).join('')}.` : mot
  })
}

/**
 * Titres des colonnes d'un même tableau (T5) : le nom court, sauf si deux
 * colonnes ont le même ; elles prennent alors toutes deux le nom complet.
 */
export function titresDeColonnes(noms: ReadonlyArray<string>): string[] {
  const courts = noms.map(nomCourt)
  const vus = new Map<string, number>()
  for (const c of courts) vus.set(cle(c), (vus.get(cle(c)) ?? 0) + 1)
  return courts.map((c, i) => ((vus.get(cle(c)) ?? 0) > 1 ? noms[i].replace(/\s+/g, ' ').trim() : c))
}
