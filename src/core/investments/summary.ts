import { accountComparator, type AccountRef, type Snapshot } from './snapshot.ts'
import { ukTaxYear } from './taxYears.ts'

export interface AccountYear extends AccountRef {
  opening: number
  closing: number
  /** Realised plus unrealised gains. */
  gain: number
  income: number
  netContributions: number
  /** The quarterly returns chained together, percent. */
  twrPct: number
}

export interface YearTotals {
  opening: number
  closing: number
  gain: number
  income: number
  netContributions: number
  /** Gain as a share of the opening value, percent. Null with nothing to start from. */
  returnPct: number | null
}

export interface TaxYearSummary {
  taxYear: string
  accounts: AccountYear[]
  totals: YearTotals
}

function totalsFor(accounts: AccountYear[]): YearTotals {
  const sum = (pick: (a: AccountYear) => number) => accounts.reduce((total, a) => total + pick(a), 0)
  const opening = sum((a) => a.opening)
  const gain = sum((a) => a.gain)
  return {
    opening,
    closing: sum((a) => a.closing),
    gain,
    income: sum((a) => a.income),
    netContributions: sum((a) => a.netContributions),
    returnPct: opening > 0 ? (gain / opening) * 100 : null,
  }
}

/** Each account's year, for each tax year, newest first. */
export function summariseByTaxYear(snapshots: Snapshot[], accountOrder: readonly string[]): TaxYearSummary[] {
  const years = new Map<string, Map<string, AccountYear & { growth: number }>>()

  // Opening and closing values depend on quarters being applied oldest first.
  for (const s of [...snapshots].sort((a, b) => a.quarterEnd.localeCompare(b.quarterEnd))) {
    const taxYear = ukTaxYear(s.quarterEnd)
    const accounts = years.get(taxYear) ?? new Map<string, AccountYear & { growth: number }>()
    years.set(taxYear, accounts)

    const account = accounts.get(s.accountId)
    if (!account) {
      accounts.set(s.accountId, {
        accountId: s.accountId, accountName: s.accountName, manager: s.manager,
        opening: s.openingValue, closing: s.closingValue, gain: s.realisedGains + s.unrealisedGains,
        income: s.incomeReceived, netContributions: s.netContributions, twrPct: 0, growth: 1 + s.twrPct / 100,
      })
    } else {
      account.closing = s.closingValue
      account.gain += s.realisedGains + s.unrealisedGains
      account.income += s.incomeReceived
      account.netContributions += s.netContributions
      account.growth *= 1 + s.twrPct / 100
    }
  }

  return [...years.keys()]
    .sort((a, b) => b.localeCompare(a))
    .map((taxYear) => {
      const accounts = [...years.get(taxYear)!.values()]
        .sort(accountComparator(accountOrder))
        .map(({ growth, ...account }) => ({ ...account, twrPct: (growth - 1) * 100 }))
      return { taxYear, accounts, totals: totalsFor(accounts) }
    })
}

export interface TaxPaid {
  taxYear: string
  amount: number
}

export interface NetWorthYear extends YearTotals {
  taxYear: string
  netChange: number
  /** Tax found among bank transactions, and tax typed in by hand. */
  transactionTax: number
  enteredTax: number
  /** Transaction tax wins when there is any. */
  taxPaid: number
  netGainAfterTax: number
}

/** The yearly net worth table, oldest first. */
export function netWorthByTaxYear(
  summary: TaxYearSummary[],
  transactionTax: Readonly<Record<string, number>>,
  enteredTax: TaxPaid[],
): NetWorthYear[] {
  return [...summary].reverse().map(({ taxYear, totals }) => {
    const fromTransactions = transactionTax[taxYear] ?? 0
    const entered = enteredTax.filter((e) => e.taxYear === taxYear).reduce((total, e) => total + e.amount, 0)
    const taxPaid = fromTransactions > 0 ? fromTransactions : entered
    const netChange = totals.closing - totals.opening
    return {
      taxYear, ...totals, netChange,
      transactionTax: fromTransactions, enteredTax: entered, taxPaid, netGainAfterTax: netChange - taxPaid,
    }
  })
}
