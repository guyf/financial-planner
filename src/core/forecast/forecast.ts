import { drawBond, drawGiaShare, drawJisas, drawSipp, drawUntaxed, fixLumpSum, type LumpSum, type YearState } from './drawdown.ts'
import { WRAPPERS, type Balances, type ForecastInput, type ForecastRow } from './types.ts'

/** Every pot grows at the same rate. Returns the growth added to each. */
function grow(pots: Balances, returnRate: number): Balances {
  const returns = { ...pots }
  for (const wrapper of WRAPPERS) {
    returns[wrapper] = pots[wrapper] * (returnRate / 100)
    pots[wrapper] += returns[wrapper]
  }
  return returns
}

/** Moves GIA money into tax-sheltered wrappers: ISAs first, then Junior ISAs. */
function shelterFromGia(pots: Balances, year: number, rules: ForecastInput['rules']) {
  const toIsa = Math.min(rules.isaTransferAnnual, Math.max(0, pots.gia))
  pots.gia -= toIsa
  pots.isa += toIsa

  const children = rules.jisaLastFundingYears.filter((lastYear) => year <= lastYear).length
  const toJisa = Math.min(children * rules.jisaAnnualPerChild, Math.max(0, pots.gia))
  pots.gia -= toJisa
  pots.jisa += toJisa
  return { toIsa, toJisa }
}

function guaranteedIncomeIn(year: number, index: number, input: ForecastInput): number {
  let total = 0
  for (const income of input.incomes) {
    if (year < income.startYear) continue
    total += income.annualAmount * Math.pow(1 + (input.assumptions.inflationRate * income.uprating) / 100, index)
  }
  return total
}

function eventTotals(year: number, events: ForecastInput['events']) {
  let inflow = 0
  let outflow = 0
  for (const event of events) {
    if (event.year !== year) continue
    if (event.amount > 0) inflow += event.amount
    else if (event.amount < 0) outflow += event.amount
  }
  return { inflow, outflow }
}

export function runForecast(input: ForecastInput): ForecastRow[] {
  const { assumptions, rules } = input
  const pots: Balances = { ...input.balances }
  const lumpSum: LumpSum = { remaining: 0, fixed: false }
  const rows: ForecastRow[] = []
  let cumulativeTax = 0

  for (let index = 0; index < input.years; index++) {
    const year = input.startYear + index

    const returns = grow(pots, assumptions.returnRate)
    // Capital gains tax is charged on each year's GIA growth, whether or not any is drawn.
    const grossGiaCgt = Math.max(0, returns.gia) * (assumptions.taxRate / 100)
    const giaTax = Math.max(0, returns.gia - assumptions.cgtAllowance) * (assumptions.taxRate / 100)

    const { toIsa, toJisa } = shelterFromGia(pots, year, rules)

    const expenditure = input.annualExpenditure * Math.pow(1 + assumptions.inflationRate / 100, index)
    const income = guaranteedIncomeIn(year, index, input)
    const events = eventTotals(year, input.events)
    const incomeTax = Math.max(0, income - assumptions.incomeTaxAllowance) * (assumptions.taxRate / 100)

    const state: YearState = {
      pots,
      need: expenditure - income - events.inflow - events.outflow + giaTax + incomeTax,
      incomeAllowanceLeft: Math.max(0, assumptions.incomeTaxAllowance - income),
    }
    if (pots.sipp >= rules.lumpSumTriggerValue) fixLumpSum(lumpSum, pots.sipp, rules)

    // The drawdown order. The sequence of these calls is the policy.
    const fromCash = drawUntaxed(state, 'cash')
    const fromJisa = input.useJisas ? drawJisas(state, year, rules) : 0
    let fromGia = drawGiaShare(state)
    const bond = drawBond(state, assumptions.bondAnnualAllowance, assumptions.taxRate)
    fromGia += drawUntaxed(state, 'gia')
    const sipp = drawSipp(state, lumpSum, rules, assumptions.taxRate)
    const fromIsa = drawUntaxed(state, 'isa')
    if (state.need < 0) pots.gia += -state.need

    const taxPaid = Math.round(giaTax + bond.tax + sipp.tax + incomeTax)
    cumulativeTax += taxPaid

    rows.push({
      year,
      investmentReturn: Math.round(returns.cash + returns.isa + returns.sipp + returns.gia + returns.bond + returns.jisa),
      taxAmount: -taxPaid,
      expenditureAmount: -Math.round(expenditure),
      guaranteedIncome: Math.round(income),
      eventInflow: Math.round(events.inflow),
      eventOutflow: Math.round(events.outflow),
      netWorth: Math.round(pots.cash + pots.isa + pots.sipp + pots.gia + pots.bond + (input.useJisas ? pots.jisa : 0)),
      drawCash: Math.round(fromCash),
      drawBond: Math.round(bond.drawn),
      drawIsa: Math.round(fromIsa),
      drawGia: Math.round(fromGia),
      drawSipp: Math.round(sipp.drawn),
      drawJisa: Math.round(fromJisa),
      pclsRemaining: Math.round(lumpSum.remaining),
      taxBondIt: Math.round(bond.tax),
      taxGiaCgt: Math.round(giaTax),
      taxSippIt: Math.round(sipp.tax),
      taxGuaranteedIt: Math.round(incomeTax),
      grossBondIt: Math.round(bond.grossTax),
      grossGiaCgt: Math.round(grossGiaCgt),
      grossSippIt: Math.round(sipp.grossTax),
      fundIsa: Math.round(toIsa),
      fundJisa: Math.round(toJisa),
      valCash: Math.round(pots.cash),
      valBond: Math.round(pots.bond),
      valIsa: Math.round(pots.isa),
      valGia: Math.max(0, Math.round(pots.gia)),
      valSipp: Math.max(0, Math.round(pots.sipp)),
      valJisa: Math.round(pots.jisa),
      cumulativeTax,
    })
  }
  return rows
}
