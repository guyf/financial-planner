// The steps that meet a year's spending need, in the order they are applied.
// Each one takes money from a pot and reduces what is still needed.
import type { Balances, Rules } from './types.ts'

export interface YearState {
  pots: Balances
  /** Spending still to be funded this year. Negative means a surplus. */
  need: number
  incomeAllowanceLeft: number
}

export interface LumpSum {
  remaining: number
  fixed: boolean
}

/** Fixes the tax-free pool from the SIPP's value. This happens only once. */
export function fixLumpSum(lumpSum: LumpSum, sipp: number, rules: Rules): void {
  if (lumpSum.fixed) return
  lumpSum.remaining = Math.min(sipp * rules.lumpSumFraction, rules.lumpSumCap)
  lumpSum.fixed = true
}

/** Takes up to `limit` from a pot that is not taxed on withdrawal. */
export function drawUntaxed(state: YearState, pot: 'cash' | 'gia' | 'isa', limit = Infinity): number {
  if (!(state.need > 0 && state.pots[pot] > 0)) return 0
  const amount = Math.min(state.need, limit, state.pots[pot])
  state.pots[pot] -= amount
  state.need -= amount
  return amount
}

/** Spends Junior ISAs evenly over the draw years, whether or not the money is needed. */
export function drawJisas(state: YearState, year: number, rules: Rules): number {
  const window = rules.jisaDraw
  if (!window || year < window.from || year > window.to || state.pots.jisa <= 0) return 0
  const amount = state.pots.jisa / (window.to - year + 1)
  state.pots.jisa -= amount
  state.need -= amount
  return amount
}

/** The GIA covers up to half of what is needed, leaving the rest for the bond. */
export function drawGiaShare(state: YearState): number {
  return drawUntaxed(state, 'gia', state.need * 0.5)
}

/**
 * Tax free up to the annual allowance. It is drawn above the allowance if needed,
 * and the excess is taxed as income after any unused income allowance.
 */
export function drawBond(state: YearState, annualAllowance: number, taxRate: number) {
  const none = { drawn: 0, tax: 0, grossTax: 0 }
  if (!(state.need > 0 && state.pots.bond > 0)) return none
  const rate = taxRate / 100

  let target = state.need
  if (state.need > annualAllowance) {
    const netExcess = state.need - annualAllowance
    const grossExcess =
      netExcess <= state.incomeAllowanceLeft
        ? netExcess
        : (netExcess - state.incomeAllowanceLeft * rate) / (1 - rate)
    target = annualAllowance + grossExcess
  }

  const drawn = Math.min(target, state.pots.bond)
  const excess = Math.max(0, drawn - annualAllowance)
  const tax = Math.max(0, excess - state.incomeAllowanceLeft) * rate
  state.incomeAllowanceLeft = Math.max(0, state.incomeAllowanceLeft - excess)
  state.pots.bond -= drawn
  state.need -= drawn - tax
  return { drawn, tax, grossTax: excess * rate }
}

/** The tax-free pool is used first. Anything more is taxed as income. */
export function drawSipp(state: YearState, lumpSum: LumpSum, rules: Rules, taxRate: number) {
  let drawn = 0
  let tax = 0
  let grossTax = 0
  if (!(state.need > 0 && state.pots.sipp > 0)) return { drawn, tax, grossTax }
  fixLumpSum(lumpSum, state.pots.sipp, rules)

  if (lumpSum.remaining > 0) {
    const taxFree = Math.min(state.need, lumpSum.remaining, Math.max(0, state.pots.sipp))
    drawn += taxFree
    lumpSum.remaining -= taxFree
    state.pots.sipp -= taxFree
    state.need -= taxFree
  }

  if (state.need > 0 && state.pots.sipp > 0) {
    const rate = taxRate / 100
    const grossNeeded =
      state.need <= state.incomeAllowanceLeft
        ? state.need
        : (state.need - state.incomeAllowanceLeft * rate) / (1 - rate)
    const taxable = Math.min(grossNeeded, Math.max(0, state.pots.sipp))
    grossTax = taxable * rate
    tax = Math.max(0, taxable - state.incomeAllowanceLeft) * rate
    drawn += taxable
    state.pots.sipp -= taxable
    state.need -= taxable - tax
  }
  return { drawn, tax, grossTax }
}
