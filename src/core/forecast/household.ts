// Turns a household's own details into forecast inputs. The details themselves are data, never code.
import { historicInflationAvg } from './inflation.ts'
import type { Income, Rules } from './types.ts'

export type Pension =
  /** A state pension: a known amount in today's money, uprated by a chosen share of inflation. */
  | { kind: 'state'; name?: string; startYear: number; annualAmount: number }
  /** A deferred defined benefit pension: an old amount, revalued in line with inflation. */
  | { kind: 'deferred'; name?: string; startYear: number; baseAmount: number; baseYear: number }

export interface Household {
  pensions: Pension[]
  rules: Rules
}

/** UK allowances. A household overrides these with its own totals and years. */
export const DEFAULT_RULES: Rules = {
  isaTransferAnnual: 20_000,
  jisaAnnualPerChild: 9_000,
  jisaLastFundingYears: [],
  jisaDraw: null,
  lumpSumFraction: 0.25,
  lumpSumCap: 268_275,
  lumpSumTriggerValue: 1_000_000,
}

/** What a deferred pension is worth today, using average inflation over the lookback period. */
export function revaluedToToday(baseAmount: number, baseYear: number, currentYear: number, lookbackYears: number): number {
  const rate = historicInflationAvg(lookbackYears)
  return Math.round(baseAmount * Math.pow(1 + rate / 100, currentYear - baseYear))
}

export function pensionIncomes(
  pensions: Pension[],
  options: { currentYear: number; lookbackYears: number; statePensionUprating: number },
): Income[] {
  return pensions.map((pension) =>
    pension.kind === 'state'
      ? { startYear: pension.startYear, annualAmount: pension.annualAmount, uprating: options.statePensionUprating }
      : {
          startYear: pension.startYear,
          annualAmount: revaluedToToday(pension.baseAmount, pension.baseYear, options.currentYear, options.lookbackYears),
          uprating: 1,
        },
  )
}
