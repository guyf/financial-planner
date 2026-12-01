import { categoryBreakdown, monthlySpend, periodTotals, type CategoryMonths } from './summary.ts'
import type { CategoryType, MonthlyRow } from './types.ts'

export interface SubtotalRow {
  /** Net pence for January to December. */
  months: number[]
  /** Complete months only. */
  ytdPence: number
  /** Null where no budget applies. */
  monthlyBudgetPence: number | null
  /** Budget to date less spending to date. Positive is under budget. Null without a budget. */
  variancePence: number | null
}

export interface DashboardInput {
  rows: MonthlyRow[]
  /** Today, as YYYY-MM-DD. */
  asOf: string
  /** In display order. */
  categoryTypes: CategoryType[]
  /** Monthly budget in pence, by category type code. */
  budgetsPence: Readonly<Record<string, number>>
  topCategoryCount?: number
}

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0)

export function buildDashboard({ rows, asOf, categoryTypes, budgetsPence, topCategoryCount = 10 }: DashboardInput) {
  const year = Number(asOf.slice(0, 4))
  const currentMonth = asOf.slice(0, 7)
  // Complete months only. January counts as one, to avoid dividing by nothing.
  const monthsElapsed = Math.max(1, Number(asOf.slice(5, 7)) - 1)
  const monthKeys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  const capitalTypes = new Set(categoryTypes.filter((t) => t.isCapital).map((t) => t.code))

  const thisYear = rows.filter((r) => r.month.startsWith(`${year}-`))
  const lastYear = rows.filter((r) => r.month.startsWith(`${year - 1}-`))
  const ytd = periodTotals(thisYear.filter((r) => r.month < currentMonth), capitalTypes)
  const annualised = (pence: number) => Math.round((pence / monthsElapsed) * 12)

  const categories = categoryBreakdown(thisYear)
  const counted = categories.filter((c) => !c.excludeFromTotals)

  const subtotal = (included: CategoryMonths[], budgetPence: number | null): SubtotalRow => {
    const months = monthKeys.map((key) => sum(included.map((c) => c.months[key] ?? 0)))
    const ytdPence = sum(months.slice(0, monthsElapsed))
    const budgetToDate = (budgetPence ?? 0) * monthsElapsed
    return {
      months, ytdPence, monthlyBudgetPence: budgetPence,
      variancePence: budgetToDate > 0 ? budgetToDate - ytdPence : null,
    }
  }
  const budgetFor = (type: CategoryType) => (type.budgeted ? (budgetsPence[type.code] ?? 0) : null)
  const revenueTypes = categoryTypes.filter((t) => !t.isCapital)

  const byType = revenueTypes
    .map((type) => ({ type: type.code, categories: counted.filter((c) => c.type === type.code), budget: budgetFor(type) }))
    .filter((entry) => entry.categories.length > 0)
    .map((entry) => ({ type: entry.type, ...subtotal(entry.categories, entry.budget) }))

  const dayToDay = counted.filter((c) => !capitalTypes.has(c.type))
  const total = subtotal(dayToDay, sum(revenueTypes.map((t) => budgetFor(t) ?? 0)))
  const capitalCategories = counted.filter((c) => capitalTypes.has(c.type))
  const capital = capitalCategories.length ? subtotal(capitalCategories, null) : null

  // Includes the current part month, but averages over complete months, as the old dashboard did.
  const ranked = dayToDay
    .map((c) => ({ label: c.label, type: c.type, spentPence: sum(Object.values(c.months)) }))
    .filter((c) => c.spentPence > 0)
    .sort((a, b) => b.spentPence - a.spentPence)
  const rankedTotal = sum(ranked.map((c) => c.spentPence))
  const topCategories = ranked.slice(0, topCategoryCount).map((c) => ({
    ...c,
    monthlyAveragePence: c.spentPence / monthsElapsed,
    share: rankedTotal ? c.spentPence / rankedTotal : null,
  }))

  return {
    year,
    monthsElapsed,
    ytd,
    previousYear: periodTotals(lastYear, capitalTypes),
    projectedPence: annualised(ytd.totalPence),
    projectedExCapitalPence: annualised(ytd.totalExCapitalPence),
    monthlySpend: monthlySpend(thisYear),
    subtotals: { byType, total, capital },
    topCategories,
    categories,
  }
}
