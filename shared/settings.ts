// Shapes of the JSON values in the settings table.
import { z } from 'zod'

const pensionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('state'), name: z.string().optional(), startYear: z.int(), annualAmount: z.number() }),
  z.strictObject({
    kind: z.literal('deferred'), name: z.string().optional(), startYear: z.int(), baseAmount: z.number(), baseYear: z.int(),
  }),
])

export const householdSchema = z.strictObject({
  pensions: z.array(pensionSchema),
  rules: z.strictObject({
    isaTransferAnnual: z.number(),
    jisaAnnualPerChild: z.number(),
    jisaLastFundingYears: z.array(z.int()),
    jisaDraw: z.strictObject({ from: z.int(), to: z.int() }).nullable(),
    lumpSumFraction: z.number(),
    lumpSumCap: z.number(),
    lumpSumTriggerValue: z.number(),
  }),
})

export const forecastAssumptionsSchema = z.strictObject({
  years: z.int().min(1).max(80),
  returnRate: z.number(),
  taxRate: z.number().min(0).max(99),
  cgtAllowance: z.number(),
  incomeTaxAllowance: z.number(),
  bondAnnualAllowance: z.number(),
  inflationLookbackYears: z.int().min(5).max(25),
  statePensionUprating: z.number().min(0).max(1),
})

export type ForecastAssumptions = z.infer<typeof forecastAssumptionsSchema>

/** For statement layouts that name a portfolio without numbering it: parser ID, then name to account ID. */
export const statementAliasesSchema = z.record(z.string(), z.record(z.string(), z.string()))

/** Manager keys to the names shown on screen. */
export const managerNamesSchema = z.record(z.string(), z.string())

/** What the household says it takes home each month. Shown beside the budget when there is no bank data. */
export const incomeSchema = z.strictObject({ monthlyTakeHomePence: z.int().min(0).max(1e12) })
