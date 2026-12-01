import { accountComparator, type AccountRef, type Snapshot } from './snapshot.ts'

export interface QuarterPoint {
  date: string
  /** Closing less opening less money added or taken out. The same for every manager. */
  gain: number
  cumulativeGain: number
  value: number
  /** Chained return to date, and the quarter's own return, percent. */
  chainedTwrPct: number
  twrPct: number
}

export interface GainRow {
  date: string
  /** Gain for each account ID. */
  gains: Record<string, number>
  total: number
}

export interface Performance {
  accounts: AccountRef[]
  /** One row per quarter end, holding each account's cumulative gain. */
  cumulative: GainRow[]
  byAccount: Record<string, QuarterPoint[]>
  /** The whole portfolio's return each quarter: total gain over total opening value. */
  portfolio: { date: string; twrPct: number }[]
}

const quarterGain = (s: Snapshot) => s.closingValue - s.openingValue - s.netContributions

function accountPoints(snapshots: Snapshot[]): QuarterPoint[] {
  let cumulativeGain = 0
  let growth = 1
  return [...snapshots]
    .sort((a, b) => a.quarterEnd.localeCompare(b.quarterEnd))
    .map((s) => {
      const gain = quarterGain(s)
      cumulativeGain += gain
      growth *= 1 + s.twrPct / 100
      return {
        date: s.quarterEnd, gain, cumulativeGain, value: s.closingValue,
        chainedTwrPct: (growth - 1) * 100, twrPct: s.twrPct,
      }
    })
}

export function buildPerformance(snapshots: Snapshot[], accountOrder: readonly string[]): Performance {
  const refs = new Map<string, AccountRef>()
  const grouped = new Map<string, Snapshot[]>()
  for (const s of snapshots) {
    refs.set(s.accountId, { accountId: s.accountId, accountName: s.accountName, manager: s.manager })
    const group = grouped.get(s.accountId)
    if (group) group.push(s)
    else grouped.set(s.accountId, [s])
  }
  const accounts = [...refs.values()].sort(accountComparator(accountOrder))
  const byAccount = Object.fromEntries([...grouped].map(([id, group]) => [id, accountPoints(group)]))
  const dates = [...new Set(snapshots.map((s) => s.quarterEnd))].sort()

  const cumulative = dates.map((date) => {
    const gains: Record<string, number> = {}
    let total = 0
    for (const { accountId } of accounts) {
      // An account with no statement this quarter keeps its last figure, and is 0 before its first.
      const latest = byAccount[accountId]!.findLast((point) => point.date <= date)
      gains[accountId] = latest?.cumulativeGain ?? 0
      total += gains[accountId]
    }
    return { date, gains, total }
  })

  const portfolio = dates.map((date) => {
    const quarter = snapshots.filter((s) => s.quarterEnd === date)
    const opening = quarter.reduce((total, s) => total + s.openingValue, 0)
    const gain = quarter.reduce((total, s) => total + quarterGain(s), 0)
    return { date, twrPct: opening > 0 ? (gain / opening) * 100 : 0 }
  })

  return { accounts, cumulative, byAccount, portfolio }
}

/** Returns for the last quarter, the last four quarters, and all quarters, percent. */
export function twrStats(quarters: { twrPct: number }[]) {
  const chain = (items: { twrPct: number }[]) => (items.reduce((p, q) => p * (1 + q.twrPct / 100), 1) - 1) * 100
  const lastFour = quarters.slice(-4)
  return {
    lastQuarter: quarters.at(-1)?.twrPct ?? null,
    lastYear: lastFour.length === 4 ? chain(lastFour) : null,
    allTime: quarters.length ? chain(quarters) : null,
  }
}

export interface NetGainRow extends GainRow {
  /** Spending since 1 January, as a negative number. */
  spend: number
  net: number
}

/** Investment gain since 1 January set against spending over the same period. */
export function netOfSpending(
  performance: Performance,
  monthlySpend: Readonly<Record<string, number>>,
  year: number,
): { accounts: AccountRef[]; rows: NetGainRow[] } {
  const yearStart = `${year}-01-01`
  const baseline = performance.cumulative.findLast((row) => row.date < yearStart)
  const inYear = performance.cumulative.filter((row) => row.date >= yearStart && row.date < `${year + 1}-01-01`)
  if (!inYear.length) return { accounts: [], rows: [] }

  const accounts = performance.accounts.filter(({ accountId }) =>
    inYear.some((row) => row.gains[accountId] !== 0 || Boolean(baseline?.gains[accountId])),
  )
  const start: NetGainRow = {
    date: `${year - 1}-12-31`,
    gains: Object.fromEntries(accounts.map((a) => [a.accountId, 0])),
    total: 0, spend: 0, net: 0,
  }

  const rows = inYear.map((row) => {
    const gains: Record<string, number> = {}
    let total = 0
    for (const { accountId } of accounts) {
      gains[accountId] = row.gains[accountId]! - (baseline?.gains[accountId] ?? 0)
      total += gains[accountId]
    }
    const month = row.date.slice(0, 7)
    const spent = Object.entries(monthlySpend)
      .filter(([m]) => m.startsWith(`${year}-`) && m <= month)
      .reduce((sum, [, amount]) => sum + amount, 0)
    return { date: row.date, gains, total, spend: -spent, net: total - spent }
  })

  return { accounts, rows: [start, ...rows] }
}
