// Everything here is invented.
import { describe, expect, it } from 'vitest'
import { buildPerformance, netOfSpending, twrStats } from '../../src/core/investments/performance'
import type { Snapshot } from '../../src/core/investments/snapshot'
import { netWorthByTaxYear, summariseByTaxYear } from '../../src/core/investments/summary'
import { ukTaxYear } from '../../src/core/investments/taxYears'

function snapshot(accountId: string, quarterEnd: string, changes: Partial<Snapshot> = {}): Snapshot {
  return {
    accountId, accountName: `Account ${accountId}`, manager: 'Example', quarterEnd,
    openingValue: 1_000, closingValue: 1_100, netContributions: 0, realisedGains: 40, unrealisedGains: 60,
    incomeReceived: 5, twrPct: 10, ...changes,
  }
}

const snapshots = [
  snapshot('a', '2030-06-30', { openingValue: 1_100, closingValue: 1_210 }),
  snapshot('a', '2030-03-31'),
  snapshot('b', '2030-06-30', { openingValue: 0, closingValue: 500, netContributions: 500, realisedGains: 0, unrealisedGains: 0, twrPct: 0 }),
]

describe('ukTaxYear', () => {
  it('turns over on 6 April', () => {
    expect([ukTaxYear('2030-04-05'), ukTaxYear('2030-04-06'), ukTaxYear('2099-12-31')]).toEqual(['2029/30', '2030/31', '2099/00'])
  })
})

describe('summariseByTaxYear', () => {
  it('groups quarters into tax years, newest first, whatever order they arrive in', () => {
    const summary = summariseByTaxYear(snapshots, ['a', 'b'])
    expect(summary.map((y) => y.taxYear)).toEqual(['2030/31', '2029/30'])
    expect(summary[0]!.totals).toMatchObject({ opening: 1_100, closing: 1_710, gain: 100, netContributions: 500 })
  })

  it('keeps accounts that are not in the display order', () => {
    expect(summariseByTaxYear(snapshots, ['b'])[0]!.accounts.map((a) => a.accountId)).toEqual(['b', 'a'])
    expect(summariseByTaxYear(snapshots, [])[0]!.accounts).toHaveLength(2)
  })

  it('chains quarterly returns within a year', () => {
    const year = summariseByTaxYear([snapshot('a', '2030-06-30'), snapshot('a', '2030-09-30')], ['a'])[0]!
    expect(year.accounts[0]!.twrPct).toBeCloseTo(21)
  })

  it('has no return figure when nothing was there to start with', () => {
    const year = summariseByTaxYear([snapshots[2]!], [])[0]!
    expect(year.totals.returnPct).toBeNull()
  })
})

describe('netWorthByTaxYear', () => {
  const summary = summariseByTaxYear(snapshots, ['a', 'b'])

  it('prefers tax found in transactions to tax typed in, oldest year first', () => {
    const table = netWorthByTaxYear(summary, { '2030/31': 20 }, [
      { taxYear: '2030/31', amount: 999 },
      { taxYear: '2029/30', amount: 7 },
    ])
    expect(table.map((y) => [y.taxYear, y.taxPaid, y.netGainAfterTax])).toEqual([['2029/30', 7, 93], ['2030/31', 20, 590]])
  })
})

describe('performance', () => {
  const performance = buildPerformance(snapshots, ['a', 'b'])

  it('accumulates each account’s gain, counting zero before its first statement', () => {
    expect(performance.cumulative.map((r) => [r.date, r.gains.a, r.gains.b, r.total])).toEqual([
      ['2030-03-31', 100, 0, 100],
      ['2030-06-30', 210, 0, 210],
    ])
  })

  it('weights the portfolio return by opening value', () => {
    expect(performance.portfolio[1]!.twrPct).toBeCloseTo(10)
  })

  it('needs four quarters for a one-year return', () => {
    expect(twrStats(performance.portfolio).lastYear).toBeNull()
    expect(twrStats([])).toEqual({ lastQuarter: null, lastYear: null, allTime: null })
    expect(twrStats(Array(4).fill({ twrPct: 10 })).lastYear).toBeCloseTo(46.41)
  })

  it('sets this year’s gain against spending up to each quarter end', () => {
    const { rows } = netOfSpending(performance, { '2029-12': 999, '2030-02': 30, '2030-05': 20, '2030-07': 999 }, 2030)
    expect(rows.map((r) => [r.date, r.total, r.spend, r.net])).toEqual([
      ['2029-12-31', 0, 0, 0],
      ['2030-03-31', 100, -30, 70],
      ['2030-06-30', 210, -50, 160],
    ])
  })

  it('is empty for a year with no statements', () => {
    expect(netOfSpending(performance, {}, 2035)).toEqual({ accounts: [], rows: [] })
  })
})
