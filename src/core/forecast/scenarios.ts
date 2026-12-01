import { runForecast } from './forecast.ts'
import type { Assumptions, ForecastInput, ForecastRow } from './types.ts'

export interface ScenarioRow extends ForecastRow {
  /** Net worth if spending is 20% lower or higher. */
  netWorthLow: number
  netWorthHigh: number
  /** Net worth if returns are half a point lower or higher. */
  netWorthReturnLow: number
  netWorthReturnHigh: number
  /** Net worth if inflation is half a point lower or higher. */
  netWorthInflationLow: number
  netWorthInflationHigh: number
}

/** The forecast as entered, with the net worth of six alternative scenarios beside each year. */
export function runScenarios(input: ForecastInput): ScenarioRow[] {
  const spending = (factor: number) =>
    runForecast({ ...input, annualExpenditure: input.annualExpenditure * factor })
  const shifted = (key: keyof Assumptions, by: number) =>
    runForecast({ ...input, assumptions: { ...input.assumptions, [key]: input.assumptions[key] + by } })

  const bands = {
    netWorthLow: spending(0.8),
    netWorthHigh: spending(1.2),
    netWorthReturnLow: shifted('returnRate', -0.5),
    netWorthReturnHigh: shifted('returnRate', 0.5),
    netWorthInflationLow: shifted('inflationRate', -0.5),
    netWorthInflationHigh: shifted('inflationRate', 0.5),
  }

  return runForecast(input).map((row, i) => ({
    ...row,
    netWorthLow: bands.netWorthLow[i]!.netWorth,
    netWorthHigh: bands.netWorthHigh[i]!.netWorth,
    netWorthReturnLow: bands.netWorthReturnLow[i]!.netWorth,
    netWorthReturnHigh: bands.netWorthReturnHigh[i]!.netWorth,
    netWorthInflationLow: bands.netWorthInflationLow[i]!.netWorth,
    netWorthInflationHigh: bands.netWorthInflationHigh[i]!.netWorth,
  }))
}
