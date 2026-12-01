import type { DashboardResponse } from '../../../shared/api.ts'
import { buildPerformance, netOfSpending } from '../../core/investments/performance.ts'
import { buildDashboard } from '../../core/spend/dashboard.ts'
import * as queries from '../../db/queries.ts'
import { forecast } from './forecast.ts'
import { taxYearsAndNetWorth } from './investments.ts'

export async function dashboard(db: D1Database, today: string): Promise<DashboardResponse> {
  const [rows, { types, budgetsPence }, snapshots, accounts] = await Promise.all([
    queries.monthlyRows(db),
    queries.categoryTypes(db),
    queries.snapshots(db),
    queries.investmentAccounts(db),
  ])
  const spend = buildDashboard({ rows, asOf: today, categoryTypes: types, budgetsPence })
  const label = (code: string) => types.find((t) => t.code === code)?.label ?? code
  const capitalLabel = types.filter((t) => t.isCapital).map((t) => t.label).join(' and ')

  const toPounds = (values: Record<string, number>) =>
    Object.fromEntries(Object.entries(values).map(([key, pence]) => [key, pence / 100]))
  const { netWorth } = await taxYearsAndNetWorth(db, snapshots, accounts.order)
  const netPerformance = netOfSpending(
    buildPerformance(snapshots, accounts.order),
    toPounds(spend.monthlySpend),
    spend.year,
  )

  return {
    year: spend.year,
    categoryTypeCodes: types.map((t) => t.code),
    monthsElapsed: spend.monthsElapsed,
    spend: {
      ytdExCapitalPence: spend.ytd.totalExCapitalPence,
      ytdCapitalPence: spend.ytd.capitalPence,
      projectedExCapitalPence: spend.projectedExCapitalPence,
      subtotals: {
        byType: spend.subtotals.byType.map(({ type, ...row }) => ({ ...row, code: type, label: label(type) })),
        total: spend.subtotals.total,
        capital: spend.subtotals.capital ? { ...spend.subtotals.capital, label: capitalLabel } : null,
      },
      topCategories: spend.topCategories.map(({ type, ...c }) => ({ ...c, typeCode: type })),
    },
    netWorth,
    netPerformance,
    forecast: await forecast(db, today, {}),
  }
}
