// Gathers the forecast's inputs from the database and runs it.
import type { ForecastRequest, ForecastResponse, WhatIf } from '../../../shared/api.ts'
import { forecastRequestSchema } from '../../../shared/api.ts'
import type { Household, Pension } from '../../core/forecast/household.ts'
import { pensionIncomes } from '../../core/forecast/household.ts'
import { CPI_LATEST_YEAR, historicInflationAvg } from '../../core/forecast/inflation.ts'
import { portfolioByWrapper } from '../../core/forecast/portfolio.ts'
import { runScenarios } from '../../core/forecast/scenarios.ts'
import type { Income } from '../../core/forecast/types.ts'
import { buildDashboard } from '../../core/spend/dashboard.ts'
import { plannedAnnualPence } from '../../core/spend/planned.ts'
import { balancePence } from '../../core/spend/rules.ts'
import type { Transaction } from '../../core/spend/types.ts'
import * as queries from '../../db/queries.ts'

const DEFAULT_NAMES = { state: 'State pension', deferred: 'Deferred pension' }

function pensionViews(
  pensions: Pension[],
  incomes: Income[],
  startYear: number,
  inflationRate: number,
) {
  return pensions.map((pension, i) => {
    const income = incomes[i]!
    const years = Math.max(0, pension.startYear - startYear)
    return {
      name: pension.name ?? DEFAULT_NAMES[pension.kind],
      kind: pension.kind,
      startYear: pension.startYear,
      todayValue: income.annualAmount,
      valueAtStart: Math.round(income.annualAmount * Math.pow(1 + (inflationRate * income.uprating) / 100, years)),
      base: pension.kind === 'deferred' ? { amount: pension.baseAmount, year: pension.baseYear } : null,
    }
  })
}

/**
 * What this year's day-to-day spending is on course to be, in pounds. With no transactions at all, for example
 * when no bank is connected, it is the household's own monthly budgets over a year.
 */
export async function projectedSpend(db: D1Database, today: string): Promise<number> {
  const [rows, { types, budgetsPence }] = await Promise.all([queries.monthlyRows(db), queries.categoryTypes(db)])
  if (rows.length === 0) return plannedAnnualPence(types, budgetsPence) / 100
  return buildDashboard({ rows, asOf: today, categoryTypes: types, budgetsPence }).projectedExCapitalPence / 100
}

async function cashReserve(db: D1Database, transactions: Transaction[]): Promise<number> {
  const accounts = await queries.cashReserveOpeningPence(db)
  const pence = accounts.reduce(
    (total, account) =>
      total + balancePence(account.openingBalancePence, transactions.filter((t) => t.accountLabel === account.label)),
    0,
  )
  return pence / 100
}

export async function forecast(db: D1Database, today: string, request: ForecastRequest): Promise<ForecastResponse> {
  const { assumptions: edited, whatIf } = forecastRequestSchema.parse(request)
  const [household, saved, snapshots] = await Promise.all([
    queries.household(db),
    queries.forecastAssumptions(db),
    queries.snapshots(db),
  ])
  const missing = [
    !household && 'household details',
    !saved && !edited && 'forecast assumptions',
    snapshots.length === 0 && 'investment statements',
  ].filter((item): item is string => Boolean(item))
  const assumptions = edited ?? saved
  if (missing.length || !household || !assumptions) return { status: 'not-set-up', missing }

  const [accounts, transactions, events, spend] = await Promise.all([
    queries.investmentAccounts(db),
    queries.transactions(db),
    queries.planningEvents(db),
    projectedSpend(db, today),
  ])
  return runFor({
    today, household, assumptions, whatIf, snapshots, accounts, events,
    cash: await cashReserve(db, transactions), projected: spend,
  })
}

interface Gathered {
  today: string
  household: Household
  assumptions: NonNullable<Awaited<ReturnType<typeof queries.forecastAssumptions>>>
  whatIf: WhatIf
  snapshots: Awaited<ReturnType<typeof queries.snapshots>>
  accounts: Awaited<ReturnType<typeof queries.investmentAccounts>>
  events: Awaited<ReturnType<typeof queries.planningEvents>>
  cash: number
  projected: number
}

function runFor(g: Gathered): ForecastResponse {
  const startYear = Number(g.today.slice(0, 4))
  const { assumptions, whatIf, household } = g
  const lookback = assumptions.inflationLookbackYears
  const historicAverage = historicInflationAvg(lookback)
  const inflationRate = whatIf.inflationRate ?? historicAverage
  const annualExpenditure = whatIf.annualExpenditure ?? g.projected
  const useJisas = whatIf.useJisas ?? false
  const giaAddition = whatIf.giaAddition ?? 0

  const incomes = pensionIncomes(household.pensions, {
    currentYear: startYear, lookbackYears: lookback, statePensionUprating: assumptions.statePensionUprating,
  }).map((income, i) => {
    const override = household.pensions[i]!.kind === 'deferred' ? whatIf.pensionTodayValues?.[i] : undefined
    return override === undefined ? income : { ...income, annualAmount: override }
  })

  const { wrappers, unassigned } = portfolioByWrapper(g.snapshots, g.accounts.wrapperOf)
  const balances = {
    cash: g.cash, isa: wrappers.isa.total, sipp: wrappers.sipp.total, gia: wrappers.gia.total,
    bond: wrappers.bond.total, jisa: wrappers.jisa.total,
  }

  const rows = runScenarios({
    startYear,
    years: assumptions.years,
    balances: { ...balances, gia: balances.gia + giaAddition },
    annualExpenditure,
    useJisas,
    rules: household.rules,
    incomes,
    events: g.events.map((e) => ({ year: e.year, amount: e.amountPence / 100 })),
    assumptions: {
      returnRate: assumptions.returnRate, taxRate: assumptions.taxRate, inflationRate,
      cgtAllowance: assumptions.cgtAllowance, incomeTaxAllowance: assumptions.incomeTaxAllowance,
      bondAnnualAllowance: assumptions.bondAnnualAllowance,
    },
  })

  return {
    status: 'ready',
    startYear,
    assumptions,
    inflation: {
      historicAverage, fromYear: CPI_LATEST_YEAR - lookback + 1, toYear: CPI_LATEST_YEAR, workingRate: inflationRate,
    },
    annualExpenditure,
    projectedExpenditure: g.projected,
    useJisas,
    giaAddition,
    balances,
    totalPortfolio:
      balances.cash + balances.isa + balances.sipp + balances.gia + giaAddition + balances.bond +
      (useJisas ? balances.jisa : 0),
    wrappers,
    unassignedAccounts: unassigned,
    pensions: pensionViews(household.pensions, incomes, startYear, inflationRate),
    rules: household.rules,
    rows,
  }
}
