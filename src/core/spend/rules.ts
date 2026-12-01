// A split keeps the original bank row and adds one row per part, and the parts
// need not add up to it. Spending counts the parts. Balances count the original.
import type { Transaction } from './types.ts'

export const countsTowardsSpend = (tx: Pick<Transaction, 'isSplitParent'>) => !tx.isSplitParent
export const countsTowardsBalance = (tx: Pick<Transaction, 'splitFromId'>) => tx.splitFromId === null

export function balancePence(openingPence: number, transactions: Transaction[]): number {
  return transactions.filter(countsTowardsBalance).reduce((total, tx) => total + tx.amountPence, openingPence)
}

/** The balance after each bank row, oldest first. Split parts get no entry. */
export function runningBalances(openingPence: number, transactions: Transaction[]): Record<string, number> {
  const rows = transactions
    .filter(countsTowardsBalance)
    .sort((a, b) => a.bookingDate.localeCompare(b.bookingDate) || a.id.localeCompare(b.id))
  const balances: Record<string, number> = {}
  let balance = openingPence
  for (const tx of rows) {
    balance += tx.amountPence
    balances[tx.id] = balance
  }
  return balances
}

/** Net spending per tax year from categories that are marked as that year's tax. */
export function taxPaidByYear(transactions: Transaction[], taxYearOfCategory: ReadonlyMap<string, string>) {
  const totals: Record<string, number> = {}
  for (const tx of transactions) {
    const taxYear = tx.categoryId ? taxYearOfCategory.get(tx.categoryId) : undefined
    if (taxYear && countsTowardsSpend(tx)) totals[taxYear] = (totals[taxYear] ?? 0) - tx.amountPence
  }
  return totals
}

/** What a planning event's category actually moved in its year. Null if nothing has yet. */
export function eventActualPence(
  event: { year: number; categoryId: string | null },
  transactions: Transaction[],
): number | null {
  if (!event.categoryId) return null
  const matches = transactions.filter(
    (tx) =>
      tx.categoryId === event.categoryId &&
      !tx.isInternalTransfer &&
      countsTowardsSpend(tx) &&
      tx.bookingDate.startsWith(`${event.year}-`),
  )
  return matches.length ? matches.reduce((total, tx) => total + tx.amountPence, 0) : null
}
