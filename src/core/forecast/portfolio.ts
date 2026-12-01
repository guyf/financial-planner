import type { Wrapper } from './types.ts'

export type InvestmentWrapper = Exclude<Wrapper, 'cash'>

export interface Valuation {
  accountId: string
  accountName: string
  quarterEnd: string
  closingValue: number
}

export interface WrapperTotal {
  total: number
  accounts: { accountId: string; name: string; value: number }[]
}

/** Each account's most recent valuation, in the order the accounts first appear. */
export function latestValuations<T extends Valuation>(valuations: T[]): T[] {
  const latest = new Map<string, T>()
  for (const valuation of valuations) {
    const current = latest.get(valuation.accountId)
    if (!current || valuation.quarterEnd > current.quarterEnd) latest.set(valuation.accountId, valuation)
  }
  return [...latest.values()]
}

/**
 * Totals the latest valuations by wrapper. Each account's wrapper is stated
 * explicitly. An account without one is returned in `unassigned`, not guessed at.
 */
export function portfolioByWrapper(valuations: Valuation[], wrapperOf: ReadonlyMap<string, InvestmentWrapper>) {
  const empty = (): WrapperTotal => ({ total: 0, accounts: [] })
  const wrappers: Record<InvestmentWrapper, WrapperTotal> = {
    isa: empty(), sipp: empty(), gia: empty(), bond: empty(), jisa: empty(),
  }
  const unassigned: string[] = []
  for (const valuation of latestValuations(valuations)) {
    const wrapper = wrapperOf.get(valuation.accountId)
    if (!wrapper) {
      unassigned.push(valuation.accountId)
      continue
    }
    wrappers[wrapper].total += valuation.closingValue
    wrappers[wrapper].accounts.push({
      accountId: valuation.accountId,
      name: valuation.accountName,
      value: valuation.closingValue,
    })
  }
  return { wrappers, unassigned }
}
