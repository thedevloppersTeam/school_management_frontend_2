/**
 * lib/session/etat.ts : échéance de session calculée par l'interface.
 *
 * L'échéance est le dernier signal réussi + 30 minutes ; l'avertissement
 * s'ouvre 2 minutes avant ; un signal part au plus toutes les 5 minutes, et
 * seulement après une activité.
 */
import { describe, it, expect } from 'vitest'
import {
  AVERTISSEMENT_MS,
  INACTIVITE_MS,
  INTERVALLE_SIGNAL_MS,
  delaiSignalDiffere,
  doitSignaler,
  etatSession,
  prochainReveil,
  signalRecent,
} from '@/lib/session/etat'

const T0 = 1_800_000_000_000
const MIN = 60_000

describe('constantes', () => {
  it('30 minutes, 2 minutes, 5 minutes', () => {
    expect(INACTIVITE_MS).toBe(30 * MIN)
    expect(AVERTISSEMENT_MS).toBe(2 * MIN)
    expect(INTERVALLE_SIGNAL_MS).toBe(5 * MIN)
  })
})

describe('etatSession', () => {
  it('active à 27 min 59 s', () => {
    expect(etatSession({ dernierSignalOk: T0, maintenant: T0 + 28 * MIN - 1000 })).toBe('active')
  })
  it('avertissement de 28 à 30 minutes', () => {
    expect(etatSession({ dernierSignalOk: T0, maintenant: T0 + 28 * MIN })).toBe('avertissement')
    expect(etatSession({ dernierSignalOk: T0, maintenant: T0 + 30 * MIN - 1 })).toBe('avertissement')
  })
  it('expirée à partir de 30 minutes', () => {
    expect(etatSession({ dernierSignalOk: T0, maintenant: T0 + 30 * MIN })).toBe('expiree')
  })
  it("veille de 3 heures : expirée dès le réveil", () => {
    expect(etatSession({ dernierSignalOk: T0, maintenant: T0 + 180 * MIN })).toBe('expiree')
  })
})

describe('doitSignaler', () => {
  it('sans activité : aucun signal, même après 10 minutes', () => {
    expect(doitSignaler({ derniereActivite: 0, dernierSignalOk: T0, maintenant: T0 + 10 * MIN })).toBe(false)
  })
  it('activité, mais dernier signal de moins de 5 minutes : aucun signal', () => {
    expect(
      doitSignaler({ derniereActivite: T0 + 4 * MIN, dernierSignalOk: T0, maintenant: T0 + 4 * MIN }),
    ).toBe(false)
  })
  it('activité et dernier signal de 5 minutes ou plus : signal', () => {
    expect(
      doitSignaler({ derniereActivite: T0 + 5 * MIN, dernierSignalOk: T0, maintenant: T0 + 5 * MIN }),
    ).toBe(true)
  })
  it('« Rester connecté » force le signal, même à moins de 5 minutes', () => {
    expect(
      doitSignaler({ derniereActivite: 0, dernierSignalOk: T0, maintenant: T0 + MIN, force: true }),
    ).toBe(true)
  })
  it("activité après l'échéance (réveil de veille) : aucun signal, même forcé", () => {
    const maintenant = T0 + 31 * MIN
    expect(doitSignaler({ derniereActivite: maintenant, dernierSignalOk: T0, maintenant })).toBe(false)
    expect(doitSignaler({ derniereActivite: maintenant, dernierSignalOk: T0, maintenant, force: true })).toBe(false)
  })
})

describe('delaiSignalDiffere', () => {
  it('activité 4 minutes après le signal : le signal part à signal + 5 minutes', () => {
    expect(
      delaiSignalDiffere({ derniereActivite: T0 + 4 * MIN, dernierSignalOk: T0, maintenant: T0 + 4 * MIN }),
    ).toBe(MIN)
  })
  it('aucune activité depuis le signal : rien à différer', () => {
    expect(delaiSignalDiffere({ derniereActivite: T0, dernierSignalOk: T0, maintenant: T0 + MIN })).toBeNull()
  })
  it('échéance dépassée : rien à différer', () => {
    expect(
      delaiSignalDiffere({ derniereActivite: T0 + 31 * MIN, dernierSignalOk: T0, maintenant: T0 + 31 * MIN }),
    ).toBeNull()
  })
})

describe('prochainReveil', () => {
  it("avant l'avertissement : délai jusqu'à l'avertissement", () => {
    expect(prochainReveil({ dernierSignalOk: T0, maintenant: T0 + 10 * MIN })).toBe(18 * MIN)
  })
  it("pendant l'avertissement : délai jusqu'à l'échéance", () => {
    expect(prochainReveil({ dernierSignalOk: T0, maintenant: T0 + 29 * MIN })).toBe(MIN)
  })
  it('échéance dépassée : zéro', () => {
    expect(prochainReveil({ dernierSignalOk: T0, maintenant: T0 + 40 * MIN })).toBe(0)
  })
})

describe('signalRecent', () => {
  it('moins de 30 minutes : récent ; 30 minutes ou plus : non', () => {
    expect(signalRecent(T0, T0 + 30 * MIN - 1)).toBe(true)
    expect(signalRecent(T0, T0 + 30 * MIN)).toBe(false)
  })
})
