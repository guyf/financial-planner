// Everything here is invented.
import { describe, expect, it } from 'vitest'
import { buildDashboard } from '../../src/core/spend/dashboard'
import { balancePence, eventActualPence, runningBalances, taxPaidByYear } from '../../src/core/spend/rules'
import { monthDebits } from '../../src/core/spend/summary'
import type { MonthlyRow, Transaction } from '../../src/core/spend/types'

const tx = (id: string, amountPence: number, changes: Partial<Transaction> = {}): Transaction => ({
  id, amountPence, accountLabel: 'main', categoryId: null, bookingDate: '2030-01-10',
  isInternalTransfer: false, isSplitParent: false, splitFromId: null, ...changes,
})

// A 100 payment split into parts of 60 and 30, which deliberately do not add up.
const split = [
  tx('1', -10_000, { isSplitParent: true, categoryId: 'tax' }),
  tx('2', -6_000, { splitFromId: '1', categoryId: 'tax' }),
  tx('3', -3_000, { splitFromId: '1', categoryId: 'other' }),
]

describe('split rules', () => {
  it('balances count the original bank row', () => {
    expect(balancePence(50_000, split)).toBe(40_000)
    expect(runningBalances(50_000, [tx('4', 100, { bookingDate: '2030-01-09' }), ...split])).toEqual({ '4': 50_100, '1': 40_100 })
  })

  it('tax and event figures count the parts', () => {
    expect(taxPaidByYear(split, new Map([['tax', '2029/30']]))).toEqual({ '2029/30': 6_000 })
    expect(eventActualPence({ year: 2030, categoryId: 'tax' }, split)).toBe(-6_000)
  })

  it('event actuals leave out transfers and other years, and are null with no match', () => {
    const rows = [tx('1', -500, { categoryId: 'c', isInternalTransfer: true }), tx('2', -500, { categoryId: 'c', bookingDate: '2029-12-31' })]
    expect(eventActualPence({ year: 2030, categoryId: 'c' }, rows)).toBeNull()
    expect(eventActualPence({ year: 2030, categoryId: null }, rows)).toBeNull()
  })
})

const row = (month: string, label: string, type: string, debitsPence: number, changes: Partial<MonthlyRow> = {}): MonthlyRow => ({
  month, categoryLabel: label, categoryType: type, debitsPence, creditsPence: 0,
  accountLabel: 'main', categoryId: label, excludeFromTotals: false, ...changes,
})

const types = [
  { code: 'LIVING', isCapital: false, budgeted: true },
  { code: 'FUN', isCapital: false, budgeted: true },
  { code: 'BIG', isCapital: true, budgeted: false },
]
const dashboard = buildDashboard({
  asOf: '2030-03-15',
  categoryTypes: types,
  budgetsPence: { LIVING: 1_000, FUN: 0, BIG: 999 },
  rows: [
    row('2029-12', 'Food', 'LIVING', 77),
    row('2030-01', 'Food', 'LIVING', 900),
    row('2030-02', 'Food', 'LIVING', 800, { creditsPence: 100 }),
    row('2030-03', 'Food', 'LIVING', 400),
    row('2030-01', 'Cinema', 'FUN', 300),
    row('2030-02', 'Car', 'BIG', 5_000),
    row('2030-02', 'Pay', 'LIVING', 0, { creditsPence: 90_000, excludeFromTotals: true }),
  ],
})

describe('buildDashboard', () => {
  it('totals complete months, with credits reducing spend and capital shown apart', () => {
    expect(dashboard.monthsElapsed).toBe(2)
    expect(dashboard.ytd).toMatchObject({ totalPence: 6_900, capitalPence: 5_000, totalExCapitalPence: 1_900 })
    expect(dashboard.projectedPence).toBe(41_400)
    expect(dashboard.projectedExCapitalPence).toBe(11_400)
  })

  it('reports last year as well', () => {
    expect(dashboard.previousYear.totalPence).toBe(77)
  })

  it('compares each budgeted type with its budget to date', () => {
    expect(dashboard.subtotals.byType.map((r) => [r.type, r.ytdPence, r.variancePence])).toEqual([
      ['LIVING', 1_600, 400],
      ['FUN', 300, null],
    ])
    expect(dashboard.subtotals.total).toMatchObject({ ytdPence: 1_900, monthlyBudgetPence: 1_000, variancePence: 100 })
    expect(dashboard.subtotals.capital).toMatchObject({ ytdPence: 5_000, variancePence: null })
  })

  it('ranks day-to-day categories, including the current month', () => {
    expect(dashboard.topCategories.map((c) => [c.label, c.spentPence, c.monthlyAveragePence])).toEqual([
      ['Food', 2_000, 1_000],
      ['Cinema', 300, 150],
    ])
  })

  it('counts January as one month elapsed', () => {
    const january = buildDashboard({ asOf: '2030-01-20', rows: [], categoryTypes: types, budgetsPence: {} })
    expect([january.monthsElapsed, january.projectedPence, january.subtotals.capital]).toEqual([1, 0, null])
  })
})

describe('monthDebits', () => {
  it('lists months newest first with money out by account', () => {
    expect(monthDebits([row('2030-01', 'A', 'X', 5), row('2030-02', 'A', 'X', 0, { creditsPence: 9 }), row('2030-01', 'B', 'X', 7)])).toEqual([
      { month: '2030-02', byAccount: {} },
      { month: '2030-01', byAccount: { main: 12 } },
    ])
  })
})
