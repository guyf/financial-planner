import type { InvestmentsResponse } from '../../../shared/api.ts'
import { buildPerformance, twrStats } from '../../core/investments/performance.ts'
import type { Snapshot } from '../../core/investments/snapshot.ts'
import { netWorthByTaxYear, summariseByTaxYear } from '../../core/investments/summary.ts'
import { taxPaidByYear } from '../../core/spend/rules.ts'
import * as queries from '../../db/queries.ts'

function statementRow(s: Snapshot) {
  const gain = s.realisedGains + s.unrealisedGains
  return {
    quarterEnd: s.quarterEnd, openingValue: s.openingValue, closingValue: s.closingValue, gain,
    gainPct: s.openingValue > 0 ? (gain / s.openingValue) * 100 : null,
    incomeReceived: s.incomeReceived, netContributions: s.netContributions, twrPct: s.twrPct,
  }
}

/** Statements grouped by manager, then account, in the household's display order. */
function statementGroups(snapshots: Snapshot[], order: string[], names: Record<string, string>) {
  const position = (accountId: string) => {
    const index = order.indexOf(accountId)
    return index === -1 ? order.length : index
  }
  const sorted = [...snapshots].sort(
    (a, b) => position(a.accountId) - position(b.accountId) || a.accountId.localeCompare(b.accountId) ||
      b.quarterEnd.localeCompare(a.quarterEnd),
  )
  return [...Map.groupBy(sorted, (s) => s.manager)].map(([manager, held]) => ({
    manager,
    name: names[manager] ?? manager,
    showsIncome: held.some((s) => s.incomeReceived !== 0),
    accounts: [...Map.groupBy(held, (s) => s.accountId)].map(([accountId, rows]) => ({
      accountId, accountName: rows[0]!.accountName, rows: rows.map(statementRow),
    })),
  }))
}

export async function taxYearsAndNetWorth(db: D1Database, snapshots: Snapshot[], order: string[]) {
  const [transactions, taxCategories, enteredTax] = await Promise.all([
    queries.transactions(db), queries.taxYearByCategory(db), queries.enteredTax(db),
  ])
  const fromTransactions = Object.fromEntries(
    Object.entries(taxPaidByYear(transactions, taxCategories)).map(([year, pence]) => [year, pence / 100]),
  )
  const taxYears = summariseByTaxYear(snapshots, order)
  const netWorth = netWorthByTaxYear(
    taxYears, fromTransactions, enteredTax.map((e) => ({ taxYear: e.taxYear, amount: e.amountPence / 100 })),
  )
  return { taxYears, netWorth }
}

export async function investments(db: D1Database): Promise<InvestmentsResponse> {
  const [snapshots, accounts, managerNames] = await Promise.all([
    queries.snapshots(db), queries.investmentAccounts(db), queries.managerNames(db),
  ])
  const performance = buildPerformance(snapshots, accounts.order)
  return {
    ...(await taxYearsAndNetWorth(db, snapshots, accounts.order)),
    performance: {
      ...performance,
      stats: twrStats(performance.portfolio),
      accountStats: Object.fromEntries(Object.entries(performance.byAccount).map(([id, points]) => [id, twrStats(points)])),
    },
    statements: statementGroups(snapshots, accounts.order, managerNames),
    managerNames,
  }
}
