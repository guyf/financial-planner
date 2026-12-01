// All money is in pounds, and calculations stay in floating point. Rates are percentages.

export const WRAPPERS = ['cash', 'isa', 'sipp', 'gia', 'bond', 'jisa'] as const
export type Wrapper = (typeof WRAPPERS)[number]
export type Balances = Record<Wrapper, number>

/** Guaranteed income, such as a state or defined benefit pension. */
export interface Income {
  startYear: number
  /** Annual amount in today's money. */
  annualAmount: number
  /** Share of inflation it rises by each year: 1 is fully protected, 0 is frozen. */
  uprating: number
}

/** A one-off cashflow. Positive is money in. */
export interface ForecastEvent {
  year: number
  amount: number
}

/** Tax and transfer rules for the whole household. */
export interface Rules {
  /** Most that moves from the GIA into ISAs each year, across all adults. */
  isaTransferAnnual: number
  jisaAnnualPerChild: number
  /** For each child, the last year their Junior ISA is paid into. */
  jisaLastFundingYears: number[]
  /** Years over which Junior ISAs are spent, if they count towards the plan. */
  jisaDraw: { from: number; to: number } | null
  /** Share of a SIPP that can be taken tax free, and the most that share can be. */
  lumpSumFraction: number
  lumpSumCap: number
  /** The tax-free pool is fixed when the SIPP reaches this value, or when first drawn. */
  lumpSumTriggerValue: number
}

export interface Assumptions {
  returnRate: number
  /** Used for both capital gains tax and income tax. */
  taxRate: number
  inflationRate: number
  /** Household totals, not per person. */
  cgtAllowance: number
  incomeTaxAllowance: number
  /** Bond withdrawals up to this much a year are tax free. */
  bondAnnualAllowance: number
}

export interface ForecastInput {
  startYear: number
  years: number
  balances: Balances
  annualExpenditure: number
  assumptions: Assumptions
  incomes: Income[]
  events: ForecastEvent[]
  rules: Rules
  /** Whether Junior ISAs are spent in their draw years and counted in net worth. */
  useJisas: boolean
}

/** One year of the forecast, in whole pounds. Tax and spending amounts shown as outflows are negative. */
export interface ForecastRow {
  year: number
  investmentReturn: number
  taxAmount: number
  expenditureAmount: number
  eventInflow: number
  eventOutflow: number
  guaranteedIncome: number
  netWorth: number
  drawCash: number
  drawBond: number
  drawIsa: number
  drawGia: number
  drawSipp: number
  drawJisa: number
  pclsRemaining: number
  /** Tax actually paid, after allowances. */
  taxBondIt: number
  taxGiaCgt: number
  taxSippIt: number
  taxGuaranteedIt: number
  /** Tax before allowances. */
  grossBondIt: number
  grossGiaCgt: number
  grossSippIt: number
  fundIsa: number
  fundJisa: number
  /** Balances at the end of the year. */
  valCash: number
  valBond: number
  valIsa: number
  valGia: number
  valSipp: number
  valJisa: number
  /** All tax paid from the first year to this one. */
  cumulativeTax: number
}
