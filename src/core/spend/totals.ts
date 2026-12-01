import { countsTowardsSpend } from './rules.ts'

interface Row {
  accountLabel: string
  amountPence: number
  needsReview: boolean
  isInternalTransfer: boolean
  isSplitParent: boolean
}

/** The headline figures for a list of transactions: money out, and how much of it needs checking. */
export function debitTotals(rows: Row[]) {
  const counted = rows.filter((r) => !r.isInternalTransfer && countsTowardsSpend(r))
  const debits = counted.filter((r) => r.amountPence < 0)
  const byAccount: Record<string, number> = {}
  for (const r of debits) byAccount[r.accountLabel] = (byAccount[r.accountLabel] ?? 0) - r.amountPence
  return {
    count: counted.length,
    debitsPence: debits.reduce((total, r) => total - r.amountPence, 0),
    byAccount,
    needsReview: debits.filter((r) => r.needsReview).length,
  }
}
