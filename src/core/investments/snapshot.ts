import type { Valuation } from '../forecast/portfolio.ts'

/** One account's statement for one quarter. Money is in pounds. */
export interface Snapshot extends Valuation {
  manager: string
  openingValue: number
  netContributions: number
  realisedGains: number
  unrealisedGains: number
  incomeReceived: number
  /** Time-weighted return for the quarter, percent. */
  twrPct: number
}

export interface AccountRef {
  accountId: string
  accountName: string
  manager: string
}

/**
 * Accounts are shown in the order given. Any not listed come after, grouped by
 * manager, so that none is ever left out.
 */
export function accountComparator(accountOrder: readonly string[]) {
  const position = new Map(accountOrder.map((id, index) => [id, index]))
  const rank = (a: AccountRef) => position.get(a.accountId) ?? accountOrder.length
  return (a: AccountRef, b: AccountRef) =>
    rank(a) - rank(b) || a.manager.localeCompare(b.manager) || a.accountId.localeCompare(b.accountId)
}
