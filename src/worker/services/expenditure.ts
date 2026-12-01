import type { ExpenditureResponse, TransactionsResponse } from '../../../shared/api.ts'
import { runningBalances } from '../../core/spend/rules.ts'
import { categoryBreakdown, monthDebits } from '../../core/spend/summary.ts'
import { debitTotals } from '../../core/spend/totals.ts'
import * as db_ from '../../db/expenditure.ts'
import * as queries from '../../db/queries.ts'

export async function expenditure(db: D1Database, today: string, configured: boolean): Promise<ExpenditureResponse> {
  const year = Number(today.slice(0, 4))
  const [accounts, rows, { types }, categories, waiting, uncategorised, canRetry] = await Promise.all([
    db_.accounts(db), queries.monthlyRows(db), queries.categoryTypes(db), db_.categories(db),
    db_.waitingCount(db), db_.uncategorisedCount(db), db_.canRetry(db),
  ])
  const thisYear = rows.filter((r) => r.month.startsWith(`${year}-`))
  // Grouped by ID here, so that a renamed or duplicate label cannot merge two categories.
  const breakdown = [...Map.groupBy(thisYear, (r) => r.categoryId)].map(([categoryId, held]) => ({
    categoryId, months: categoryBreakdown(held)[0]!.months,
  }))
  return {
    year,
    accounts,
    months: monthDebits(rows),
    categoryTypes: types.map(({ code, label, isCapital }) => ({ code, label, isCapital })),
    categories: categories.map((c) => ({
      id: c.id, typeCode: c.typeCode, label: c.label, role: c.role, excludeFromTotals: c.excludeFromTotals,
    })),
    breakdown,
    categorisation: { configured, waiting, uncategorised, canRetry },
  }
}

export async function transactionList(db: D1Database, filter: db_.Filter): Promise<TransactionsResponse> {
  const found = await db_.listTransactions(db, filter)
  const rows = found.slice(0, db_.MAX_ROWS)

  // A running balance needs the account's whole history, whatever is being shown.
  let balances: Record<string, number> = {}
  const account = filter.account ? (await db_.accounts(db)).find((a) => a.label === filter.account) : undefined
  if (account && account.openingBalancePence !== null) {
    const history = (await queries.transactions(db)).filter((t) => t.accountLabel === account.label)
    balances = runningBalances(account.openingBalancePence, history)
  }
  return {
    transactions: rows.map((r) => ({ ...r, balancePence: balances[r.id] ?? null })),
    totals: debitTotals(rows),
    truncated: found.length > db_.MAX_ROWS,
  }
}
