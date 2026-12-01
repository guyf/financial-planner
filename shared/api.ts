// What the UI sends to the API, and what it gets back.
// Spending amounts are whole pence. Investment and forecast amounts are pounds.
import { z } from 'zod'
import type { NetGainRow, Performance } from '../src/core/investments/performance.ts'
import type { AccountRef } from '../src/core/investments/snapshot.ts'
import type { NetWorthYear, TaxYearSummary } from '../src/core/investments/summary.ts'
import type { InvestmentWrapper, WrapperTotal } from '../src/core/forecast/portfolio.ts'
import type { ScenarioRow } from '../src/core/forecast/scenarios.ts'
import type { Balances, Rules } from '../src/core/forecast/types.ts'
import type { SubtotalRow } from '../src/core/spend/dashboard.ts'
import { forecastAssumptionsSchema, type ForecastAssumptions } from './settings.ts'

export type { ForecastAssumptions, NetWorthYear, Performance, ScenarioRow, SubtotalRow, TaxYearSummary }

const money = z.number().min(-1e10).max(1e10)
const pence = z.int().min(-1e12).max(1e12)

/** Temporary changes that shape one forecast and are never saved. */
export const whatIfSchema = z.strictObject({
  inflationRate: z.number().min(-10).max(30).optional(),
  annualExpenditure: money.min(0).optional(),
  giaAddition: money.min(0).optional(),
  useJisas: z.boolean().optional(),
  /** Today's value of a deferred pension, by its position in the list. */
  pensionTodayValues: z.record(z.string(), money.min(0)).optional(),
})
export type WhatIf = z.infer<typeof whatIfSchema>

export const forecastRequestSchema = z.strictObject({
  /** Assumptions being edited, used in place of the saved ones. */
  assumptions: forecastAssumptionsSchema.optional(),
  whatIf: whatIfSchema.default({}),
})
export type ForecastRequest = z.input<typeof forecastRequestSchema>

export interface PensionView {
  name: string
  kind: 'state' | 'deferred'
  startYear: number
  /** Annual amount in today's money. */
  todayValue: number
  /** What it will be worth in its first year at the working inflation rate. */
  valueAtStart: number
  base: { amount: number; year: number } | null
}

export type ForecastResponse =
  | { status: 'not-set-up'; missing: string[] }
  | {
      status: 'ready'
      startYear: number
      assumptions: ForecastAssumptions
      inflation: { historicAverage: number; fromYear: number; toYear: number; workingRate: number }
      /** Spending used in the forecast, and this year's projection that it defaults to. */
      annualExpenditure: number
      projectedExpenditure: number
      useJisas: boolean
      giaAddition: number
      /** Opening balances, before any what-if addition. */
      balances: Balances
      totalPortfolio: number
      wrappers: Record<InvestmentWrapper, WrapperTotal>
      /** Investment accounts with no wrapper set. They are left out of the forecast. */
      unassignedAccounts: string[]
      pensions: PensionView[]
      rules: Rules
      rows: ScenarioRow[]
    }

export interface TwrFigures {
  lastQuarter: number | null
  lastYear: number | null
  allTime: number | null
}

export interface StatementRow {
  quarterEnd: string
  openingValue: number
  closingValue: number
  /** Realised plus unrealised, and as a share of the opening value. */
  gain: number
  gainPct: number | null
  incomeReceived: number
  netContributions: number
  twrPct: number
}

export interface InvestmentsResponse {
  netWorth: NetWorthYear[]
  /** Newest first. */
  taxYears: TaxYearSummary[]
  performance: Performance & { stats: TwrFigures; accountStats: Record<string, TwrFigures> }
  /** Each manager's accounts, with statements newest first. */
  statements: {
    manager: string
    name: string
    showsIncome: boolean
    accounts: { accountId: string; accountName: string; rows: StatementRow[] }[]
  }[]
  managerNames: Record<string, string>
}

const figure = z.number().min(-1e10).max(1e10)

export const statementSchema = z.strictObject({
  accountId: z.string().min(1).max(60),
  quarterEnd: z.iso.date(),
  openingValue: figure,
  closingValue: figure,
  netContributions: figure,
  realisedGains: figure,
  unrealisedGains: figure,
  incomeReceived: figure,
  fees: figure,
  twrPct: z.number().min(-1000).max(1000),
})

export const newAccountSchema = z.strictObject({
  id: z.string().min(1).max(60),
  name: z.string().trim().min(1).max(100),
  manager: z.string().min(1).max(60),
  wrapper: z.enum(['isa', 'sipp', 'gia', 'bond', 'jisa']),
})

export const saveStatementsSchema = z.strictObject({
  accounts: z.array(newAccountSchema).max(50),
  statements: z.array(statementSchema).min(1).max(200),
})
export type SaveStatements = z.infer<typeof saveStatementsSchema>
export type ParsedStatementInput = z.infer<typeof statementSchema>

export interface StatementPreview {
  manager: string
  statements: (ParsedStatementInput & {
    /** Null for an account not seen before. */
    accountName: string | null
    alreadyHeld: boolean
  })[]
}

export interface ExpenditureResponse {
  year: number
  accounts: { label: string; name: string; /** Set for accounts that show a running balance. */ openingBalancePence: number | null }[]
  /** Months with spending, newest first. */
  months: { month: string; byAccount: Record<string, number> }[]
  categoryTypes: { code: string; label: string; isCapital: boolean }[]
  categories: { id: string; typeCode: string; label: string; role: 'uncategorised' | 'income' | null; excludeFromTotals: boolean }[]
  /** This year's net spending by category and month. */
  breakdown: { categoryId: string | null; months: Record<string, number> }[]
  categorisation: { configured: boolean; waiting: number; uncategorised: number; canRetry: boolean }
}

export interface TransactionView {
  id: string
  accountLabel: string
  bookingDate: string
  amountPence: number
  merchantName: string | null
  remittanceInfo: string | null
  categoryId: string | null
  categoryConfirmed: boolean
  needsReview: boolean
  suggestions: { categoryId: string; label: string; typeCode: string }[]
  isInternalTransfer: boolean
  isSplitParent: boolean
  splitFromId: string | null
  /** The balance after this row, on an account that shows one. */
  balancePence: number | null
}

export interface TransactionsResponse {
  /** Newest first. */
  transactions: TransactionView[]
  /** Money out, leaving out internal transfers and the originals of splits. */
  totals: { count: number; debitsPence: number; byAccount: Record<string, number>; needsReview: number }
  truncated: boolean
}

export const setCategorySchema = z.strictObject({ categoryId: z.string().min(1) })

export const splitSchema = z.strictObject({
  parts: z
    .array(
      z.strictObject({
        description: z.string().trim().min(1).max(200),
        amountPence: pence.refine((v) => v !== 0, 'A part needs an amount'),
        categoryId: z.string().min(1).nullable(),
      }),
    )
    .min(1)
    .max(100),
})
export type SplitInput = z.infer<typeof splitSchema>

export const newCategorySchema = z.strictObject({ typeCode: z.string().min(1), label: z.string().trim().min(1).max(80) })
export const deleteCategorySchema = z.strictObject({ moveToId: z.string().min(1).optional() })
export const openingBalanceSchema = z.strictObject({ pence })

export interface BankStatus {
  configured: boolean
  accounts: { label: string; name: string; connected: boolean; lastSyncedAt: string | null }[]
  /** When the earliest bank permission runs out. */
  consentExpiresAt: string | null
  lastRun: {
    id: string
    status: 'running' | 'success' | 'partial' | 'error'
    startedAt: string
    finishedAt: string | null
    added: number | null
    error: string | null
  } | null
}

export interface BankSignIn {
  connectionId: string
  accounts: { providerAccountId: string; name: string; lastDigits: string; suggestedLabel: string | null }[]
  existing: { label: string; name: string }[]
  categoryTypes: { code: string; label: string }[]
}

export const completeSignInSchema = z.strictObject({ code: z.string().min(1).max(4000), state: z.uuid() })

export const assignAccountsSchema = z.strictObject({
  connectionId: z.uuid(),
  assignments: z
    .array(
      z.strictObject({
        providerAccountId: z.string().min(1).max(200),
        target: z.union([
          z.strictObject({ label: z.string().min(1) }),
          z.strictObject({ name: z.string().trim().min(1).max(80), typeCode: z.string().min(1).nullable() }),
        ]),
      }),
    )
    .min(1)
    .max(20),
})
export type AssignAccounts = z.infer<typeof assignAccountsSchema>

export interface DashboardResponse {
  year: number
  /** In the household's order, which decides each type's colour. */
  categoryTypeCodes: string[]
  monthsElapsed: number
  spend: {
    /** Where the spending figures come from: transactions, or the household's budgets when there are none. */
    source: 'transactions' | 'budget'
    /** The monthly total of the day-to-day budgets. */
    plannedMonthlyPence: number
    /** What the household says it takes home each month, if it said. */
    monthlyIncomePence: number | null
    ytdExCapitalPence: number
    ytdCapitalPence: number
    projectedExCapitalPence: number
    subtotals: {
      byType: (SubtotalRow & { code: string; label: string })[]
      total: SubtotalRow
      capital: (SubtotalRow & { label: string }) | null
    }
    topCategories: {
      label: string
      typeCode: string
      spentPence: number
      monthlyAveragePence: number
      share: number | null
    }[]
  }
  netWorth: NetWorthYear[]
  netPerformance: { accounts: AccountRef[]; rows: NetGainRow[] }
  forecast: ForecastResponse
}

export const budgetSchema = z.strictObject({ monthlyBudgetPence: pence.min(0) })

export const enteredTaxSchema = z.strictObject({
  taxYear: z.string().regex(/^\d{4}\/\d{2}$/),
  amountPence: pence.min(0),
})

const eventFields = {
  year: z.int().min(1900).max(2200),
  description: z.string().trim().min(1).max(200),
  amountPence: pence.refine((v) => v !== 0, 'An event needs an amount'),
  categoryId: z.string().min(1).nullable(),
}
export const newEventSchema = z.strictObject(eventFields)
export const eventChangesSchema = z.strictObject({
  amountPence: eventFields.amountPence.optional(),
  categoryId: eventFields.categoryId.optional(),
})
export type NewEvent = z.infer<typeof newEventSchema>
export type EventChanges = z.infer<typeof eventChangesSchema>

export interface EventsResponse {
  events: (NewEvent & { id: string; actualPence: number | null })[]
  /** Categories an event can be linked to, to show what was actually paid. */
  linkableCategories: { id: string; label: string }[]
}
