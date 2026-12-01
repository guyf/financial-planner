import type { MonthlyRow } from './types.ts'

const UNCATEGORISED = 'Uncategorised'

/** Money out less money in. */
export const netPence = (row: MonthlyRow) => row.debitsPence - row.creditsPence

function add(totals: Record<string, number>, key: string, amount: number) {
  totals[key] = (totals[key] ?? 0) + amount
}

export interface CategoryMonths {
  label: string
  type: string
  excludeFromTotals: boolean
  /** Net pence by YYYY-MM. */
  months: Record<string, number>
}

export function categoryBreakdown(rows: MonthlyRow[]): CategoryMonths[] {
  const categories = new Map<string, CategoryMonths>()
  for (const row of rows) {
    const label = row.categoryLabel ?? UNCATEGORISED
    const type = row.categoryType ?? '?'
    const key = JSON.stringify([label, type])
    let category = categories.get(key)
    if (!category) {
      category = { label, type, excludeFromTotals: row.excludeFromTotals, months: {} }
      categories.set(key, category)
    }
    add(category.months, row.month, netPence(row))
  }
  return [...categories.values()]
}

export interface PeriodTotals {
  totalPence: number
  capitalPence: number
  totalExCapitalPence: number
  byAccount: Record<string, number>
  /** Largest first. */
  byCategory: { label: string; type: string; totalPence: number }[]
}

export function periodTotals(rows: MonthlyRow[], capitalTypes: ReadonlySet<string>): PeriodTotals {
  const counted = rows.filter((row) => !row.excludeFromTotals)
  const byAccount: Record<string, number> = {}
  let total = 0
  let capital = 0
  for (const row of counted) {
    total += netPence(row)
    if (row.categoryType && capitalTypes.has(row.categoryType)) capital += netPence(row)
    add(byAccount, row.accountLabel, netPence(row))
  }
  const byCategory = categoryBreakdown(counted)
    .map((c) => ({ label: c.label, type: c.type, totalPence: Object.values(c.months).reduce((s, v) => s + v, 0) }))
    .sort((a, b) => b.totalPence - a.totalPence)
  return { totalPence: total, capitalPence: capital, totalExCapitalPence: total - capital, byAccount, byCategory }
}

/** Net spending by month, leaving out categories excluded from totals. */
export function monthlySpend(rows: MonthlyRow[]): Record<string, number> {
  const months: Record<string, number> = {}
  for (const row of rows) if (!row.excludeFromTotals) add(months, row.month, netPence(row))
  return Object.fromEntries(Object.entries(months).sort(([a], [b]) => a.localeCompare(b)))
}

/** Money out by month and account, newest month first, for the list of months. */
export function monthDebits(rows: MonthlyRow[]) {
  const months = new Map<string, Record<string, number>>()
  for (const row of rows) {
    const byAccount = months.get(row.month) ?? {}
    months.set(row.month, byAccount)
    if (row.debitsPence > 0) add(byAccount, row.accountLabel, row.debitsPence)
  }
  return [...months]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, byAccount]) => ({ month, byAccount }))
}
