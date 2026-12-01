// Everything here is invented. No test uses a real household.
import { describe, expect, it } from 'vitest'
import { runForecast } from '../../src/core/forecast/forecast'
import { DEFAULT_RULES, pensionIncomes, revaluedToToday } from '../../src/core/forecast/household'
import { CPI_LATEST_YEAR, historicInflationAvg, UK_CPI } from '../../src/core/forecast/inflation'
import { portfolioByWrapper, type InvestmentWrapper } from '../../src/core/forecast/portfolio'
import { runScenarios } from '../../src/core/forecast/scenarios'
import type { Assumptions, Balances, ForecastInput, Rules } from '../../src/core/forecast/types'

const NO_MONEY: Balances = { cash: 0, isa: 0, sipp: 0, gia: 0, bond: 0, jisa: 0 }
const FLAT: Assumptions = {
  returnRate: 0, taxRate: 20, inflationRate: 0, cgtAllowance: 6_000, incomeTaxAllowance: 10_000, bondAnnualAllowance: 5_000,
}
const NO_TRANSFERS: Rules = { ...DEFAULT_RULES, isaTransferAnnual: 0 }

function input(
  changes: Partial<Omit<ForecastInput, 'balances' | 'assumptions'>> & {
    balances?: Partial<Balances>
    assumptions?: Partial<Assumptions>
  } = {},
): ForecastInput {
  return {
    startYear: 2030, years: 1, annualExpenditure: 0, incomes: [], events: [], rules: NO_TRANSFERS, useJisas: false,
    ...changes,
    balances: { ...NO_MONEY, ...changes.balances },
    assumptions: { ...FLAT, ...changes.assumptions },
  }
}
const firstYear = (changes: Parameters<typeof input>[0]) => runForecast(input(changes))[0]!

describe('runForecast', () => {
  it('returns one row per year from the start year', () => {
    expect(runForecast(input({ years: 3 })).map((r) => r.year)).toEqual([2030, 2031, 2032])
    expect(runForecast(input({ years: 0 }))).toEqual([])
  })

  it('does not change the balances it is given', () => {
    const given = input({ balances: { cash: 100 }, annualExpenditure: 50 })
    runForecast(given)
    expect(given.balances.cash).toBe(100)
  })

  it('draws cash, then GIA and bond, then SIPP, with the ISA last', () => {
    const row = firstYear({
      annualExpenditure: 10_000,
      balances: { cash: 1_000, gia: 2_000, bond: 3_000, sipp: 2_000, isa: 9_000 },
    })
    expect(row).toMatchObject({ drawCash: 1_000, drawGia: 2_000, drawBond: 3_000, drawSipp: 2_000, drawIsa: 2_000 })
  })

  it('splits between the GIA and bond, with the GIA taking half', () => {
    const row = firstYear({ annualExpenditure: 4_000, balances: { gia: 50_000, bond: 50_000 } })
    expect(row).toMatchObject({ drawGia: 2_000, drawBond: 2_000 })
  })

  it('draws the bond above its allowance and taxes the excess after the income allowance', () => {
    // Need 20,000: 5,000 is bond allowance and 10,000 income allowance. The last 5,000 needs 6,250 gross.
    const row = firstYear({ annualExpenditure: 20_000, balances: { bond: 100_000 } })
    expect(row).toMatchObject({ drawBond: 21_250, taxBondIt: 1_250, grossBondIt: 3_250 })
  })

  it('uses the tax-free SIPP pool first, then taxes the rest', () => {
    // A quarter of 40,000 is tax free. The other 10,000 needed falls within the income allowance.
    const row = firstYear({ annualExpenditure: 20_000, balances: { sipp: 40_000 } })
    expect(row).toMatchObject({ drawSipp: 20_000, taxSippIt: 0, grossSippIt: 2_000, pclsRemaining: 0 })
  })

  it('fixes the tax-free pool once the SIPP reaches the trigger, up to the cap', () => {
    expect(firstYear({ balances: { sipp: 1_100_000 } }).pclsRemaining).toBe(268_275)
    expect(firstYear({ balances: { sipp: 900_000 } }).pclsRemaining).toBe(0)
  })

  it('charges capital gains tax on GIA growth above the allowance, drawn or not', () => {
    // 200,000 at 5% grows by 10,000, of which 4,000 is over the allowance.
    const row = firstYear({ balances: { gia: 200_000 }, assumptions: { returnRate: 5 } })
    expect(row).toMatchObject({ taxGiaCgt: 800, grossGiaCgt: 2_000, taxAmount: -800 })
  })

  it('taxes guaranteed income above the allowance, and adds any surplus to the GIA', () => {
    const row = firstYear({ incomes: [{ startYear: 2030, annualAmount: 15_000, uprating: 1 }] })
    expect(row).toMatchObject({ guaranteedIncome: 15_000, taxGuaranteedIt: 1_000, valGia: 14_000 })
  })

  it('uprates each income by its own share of inflation, from its start year', () => {
    const rows = runForecast(
      input({
        years: 3, assumptions: { inflationRate: 10 },
        incomes: [
          { startYear: 2031, annualAmount: 1_000, uprating: 1 },
          { startYear: 2030, annualAmount: 1_000, uprating: 0.5 },
          { startYear: 2030, annualAmount: 1_000, uprating: 0 },
        ],
      }),
    )
    expect(rows.map((r) => r.guaranteedIncome)).toEqual([2_000, 3_150, 3_313])
  })

  it('applies events in their year only', () => {
    const rows = runForecast(
      input({ years: 2, balances: { cash: 10_000 }, events: [{ year: 2031, amount: -4_000 }, { year: 2031, amount: 1_000 }] }),
    )
    expect(rows.map((r) => [r.eventInflow, r.eventOutflow, r.valCash])).toEqual([[0, 0, 10_000], [1_000, -4_000, 7_000]])
  })

  it('moves GIA money into ISAs, then Junior ISAs for each child still eligible', () => {
    const rules = { ...DEFAULT_RULES, isaTransferAnnual: 20_000, jisaLastFundingYears: [2030, 2031] }
    const rows = runForecast(input({ years: 3, rules, balances: { gia: 200_000 } }))
    expect(rows.map((r) => [r.fundIsa, r.fundJisa])).toEqual([[20_000, 18_000], [20_000, 9_000], [20_000, 0]])
  })

  it('spreads Junior ISAs over the draw years, and counts them only when they are used', () => {
    const rules = { ...NO_TRANSFERS, jisaDraw: { from: 2030, to: 2032 } }
    const used = runForecast(input({ years: 3, rules, useJisas: true, balances: { jisa: 9_000 } }))
    expect(used.map((r) => r.drawJisa)).toEqual([3_000, 3_000, 3_000])
    expect(used[0]!.netWorth).toBe(9_000) // 6,000 left in the Junior ISA, and the 3,000 surplus in the GIA
    expect(firstYear({ rules, balances: { jisa: 9_000 } })).toMatchObject({ drawJisa: 0, netWorth: 0, valJisa: 9_000 })
  })

  it('keeps a running total of tax paid', () => {
    const rows = runForecast(input({ years: 3, incomes: [{ startYear: 2030, annualAmount: 15_000, uprating: 0 }] }))
    expect(rows.map((r) => r.cumulativeTax)).toEqual([1_000, 2_000, 3_000])
  })
})

describe('runScenarios', () => {
  it('puts the six alternative net worths beside the forecast', () => {
    const given = input({ years: 10, annualExpenditure: 40_000, balances: { isa: 800_000 }, assumptions: { returnRate: 5, inflationRate: 2 } })
    const last = runScenarios(given).at(-1)!
    expect(last.netWorth).toBe(runForecast(given).at(-1)!.netWorth)
    expect(last.netWorthLow).toBeGreaterThan(last.netWorth)
    expect(last.netWorthHigh).toBeLessThan(last.netWorth)
    expect(last.netWorthReturnLow).toBeLessThan(last.netWorth)
    expect(last.netWorthReturnHigh).toBeGreaterThan(last.netWorth)
    expect(last.netWorthInflationLow).toBeGreaterThan(last.netWorth)
    expect(last.netWorthInflationHigh).toBeLessThan(last.netWorth)
  })
})

describe('inflation and pensions', () => {
  it('averages the latest years of CPI', () => {
    expect(historicInflationAvg(5)).toBe(4.9)
    expect(historicInflationAvg(1)).toBe(UK_CPI[CPI_LATEST_YEAR])
    expect(historicInflationAvg(100)).toBe(historicInflationAvg(25))
  })

  it('revalues a deferred pension and keeps it fully protected, whatever the state uprating', () => {
    const incomes = pensionIncomes(
      [
        { kind: 'state', startYear: 2040, annualAmount: 10_000 },
        { kind: 'deferred', startYear: 2038, baseAmount: 1_000, baseYear: 2020 },
      ],
      { currentYear: 2030, lookbackYears: 5, statePensionUprating: 0.5 },
    )
    expect(incomes).toEqual([
      { startYear: 2040, annualAmount: 10_000, uprating: 0.5 },
      { startYear: 2038, annualAmount: revaluedToToday(1_000, 2020, 2030, 5), uprating: 1 },
    ])
    expect(revaluedToToday(1_000, 2020, 2030, 5)).toBe(1_613)
  })
})

describe('portfolioByWrapper', () => {
  const value = (accountId: string, closingValue: number, quarterEnd = '2030-03-31') => ({
    accountId, accountName: `Account ${accountId}`, quarterEnd, closingValue,
  })
  const wrapperOf = new Map<string, InvestmentWrapper>([['a', 'isa'], ['b', 'isa'], ['c', 'bond']])

  it('totals the latest value of each account by its stated wrapper', () => {
    const { wrappers } = portfolioByWrapper([value('a', 80, '2029-12-31'), value('a', 100), value('b', 50), value('c', 7)], wrapperOf)
    expect([wrappers.isa.total, wrappers.bond.total, wrappers.sipp.total]).toEqual([150, 7, 0])
    expect(wrappers.isa.accounts).toHaveLength(2)
  })

  it('reports an account with no wrapper instead of guessing one', () => {
    const result = portfolioByWrapper([value('mystery', 99)], wrapperOf)
    expect(result.unassigned).toEqual(['mystery'])
    expect(result.wrappers.bond.total).toBe(0)
  })
})
