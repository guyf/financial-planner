// A new household's answers, turned into the rows that tailor an empty database.
// The answers are personal, so the profile file lives in .planner/ (never committed).
// UK only: the allowances, wrappers and tax years are the UK's.
import { z } from 'zod'
import { DEFAULT_RULES } from '../../src/core/forecast/household.ts'
import { forecastAssumptionsSchema, householdSchema, incomeSchema } from '../../shared/settings.ts'
import { pence, type NewRow } from '../migrate-from-supabase/transform.ts'

const name = z.string().trim().min(1).max(60)
const pounds = z.number().min(0).max(1e9)

export const profileSchema = z.strictObject({
  /** Adults whose allowances count in the forecast. */
  adults: z.int().min(1).max(2),
  children: z.int().min(0).max(10).default(0),
  /** Day-to-day spending in groups, such as Housing and bills. The monthly amount is the budget. */
  spending: z
    .array(z.strictObject({ label: name, monthlyPounds: pounds, categories: z.array(name).max(40).default([]) }))
    .min(1)
    .max(12),
  /** Take-home pay each month, shown beside the budget. Not used in the forecast. */
  monthlyTakeHomePounds: pounds.optional(),
  /** Accounts with a balance but no bank connection. Each counts as cash in the forecast when it is a reserve. */
  cashAccounts: z.array(z.strictObject({ name, balancePounds: pounds, isReserve: z.boolean().default(true) })).max(20).default([]),
  /** Investments entered as a single value. Uploading statements later replaces the need for this. */
  investments: z
    .array(
      z.strictObject({
        name,
        provider: name,
        wrapper: z.enum(['isa', 'sipp', 'gia', 'bond', 'jisa']),
        valuePounds: pounds,
        valuedOn: z.iso.date(),
      }),
    )
    .max(50)
    .default([]),
  pensions: householdSchema.shape.pensions.default([]),
  /** One-off money in or out in a given year. Positive is money in. */
  oneOffs: z
    .array(z.strictObject({ year: z.int().min(2000).max(2200), description: z.string().trim().min(1).max(100), amountPounds: z.number().min(-1e9).max(1e9) }))
    .max(50)
    .default([]),
  /** Anything to change from the defaults. Household totals, not per person. */
  rules: householdSchema.shape.rules.partial().default({}),
  assumptions: forecastAssumptionsSchema.partial().default({}),
  categorisationNotes: z.string().max(2000).optional(),
})
export type Profile = z.infer<typeof profileSchema>

const slug = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'

/** Starting figures a person can change. Allowances are per adult. */
function defaultAssumptions(adults: number): z.infer<typeof forecastAssumptionsSchema> {
  return {
    years: 40, returnRate: 4, taxRate: 20, cgtAllowance: 3_000 * adults, incomeTaxAllowance: 12_570 * adults,
    bondAnnualAllowance: 0, inflationLookbackYears: 10, statePensionUprating: 1,
  }
}

function uniqueCodes(labels: string[]): string[] {
  const used = new Set(['capital'])
  return labels.map((label) => {
    let code = slug(label)
    for (let n = 2; used.has(code); n++) code = `${slug(label)}-${n}`
    used.add(code)
    return code
  })
}

export function profileTables(input: Profile, now: string): [string, NewRow[]][] {
  const profile = profileSchema.parse(input)
  const codes = uniqueCodes(profile.spending.map((group) => group.label))

  const categoryTypes: NewRow[] = [
    ...profile.spending.map((group, i) => ({
      code: codes[i]!, label: group.label, is_capital: 0, budgeted: 1, monthly_budget_pence: pence(group.monthlyPounds), sort_order: i,
    })),
    { code: 'capital', label: 'Capital spending', is_capital: 1, budgeted: 0, monthly_budget_pence: 0, sort_order: profile.spending.length },
  ]

  // The app relies on an Uncategorised category for each kind of spending, and one Income category.
  const categories: NewRow[] = []
  const addCategory = (typeCode: string, label: string, role: string | null, exclude: boolean) =>
    categories.push({
      id: `cat-${typeCode}-${slug(label)}`, type_code: typeCode, label, sort_order: categories.length,
      exclude_from_totals: exclude ? 1 : 0, role, tax_year: null, created_at: now,
    })
  profile.spending.forEach((group, i) => {
    const typeCode = codes[i]!
    const labels = new Set(group.categories.map((c) => c.toLowerCase()))
    for (const label of group.categories) addCategory(typeCode, label, null, false)
    if (!labels.has('uncategorised')) addCategory(typeCode, 'Uncategorised', 'uncategorised', false)
    if (i === 0 && !labels.has('income')) addCategory(typeCode, 'Income', 'income', true)
  })
  addCategory('capital', 'Major purchases', null, false)

  const taken = new Set<string>()
  const bankAccounts: NewRow[] = profile.cashAccounts.map((account) => {
    let label = slug(account.name)
    for (let n = 2; taken.has(label); n++) label = `${slug(account.name)}-${n}`
    taken.add(label)
    return {
      id: `account-${label}`, label, display_name: account.name, type_code: null, provider_account_id: null, iban: null,
      currency: 'GBP', opening_balance_pence: pence(account.balancePounds), is_cash_reserve: account.isReserve ? 1 : 0,
      last_synced_at: null, created_at: now,
    }
  })

  const investmentAccounts: NewRow[] = []
  const snapshots: NewRow[] = []
  profile.investments.forEach((item, i) => {
    const id = `manual-${i + 1}-${slug(item.name)}`
    const value = pence(item.valuePounds)
    investmentAccounts.push({ id, name: item.name, manager: 'manual', wrapper: item.wrapper, sort_order: i })
    snapshots.push({
      id: `snapshot-${id}`, account_id: id, quarter_end: item.valuedOn, opening_value_pence: value, closing_value_pence: value,
      net_contributions_pence: 0, realised_gains_pence: 0, unrealised_gains_pence: 0, income_received_pence: 0,
      fees_pence: 0, twr_pct: 0, created_at: now,
    })
  })

  const events: NewRow[] = profile.oneOffs.map((e, i) => ({
    id: `event-${i + 1}`, year: e.year, description: e.description, amount_pence: pence(e.amountPounds), category_id: null, created_at: now,
  }))

  const setting = (key: string, value: unknown): NewRow => ({ key, value: JSON.stringify(value), updated_at: now })
  const settings: NewRow[] = [
    setting('household', householdSchema.parse({
      pensions: profile.pensions,
      rules: {
        ...DEFAULT_RULES,
        isaTransferAnnual: DEFAULT_RULES.isaTransferAnnual * profile.adults,
        lumpSumCap: DEFAULT_RULES.lumpSumCap * profile.adults,
        ...profile.rules,
      },
    })),
    setting('forecast_assumptions', forecastAssumptionsSchema.parse({ ...defaultAssumptions(profile.adults), ...profile.assumptions })),
    setting('investment_managers', { manual: 'Entered by hand' }),
    ...(profile.monthlyTakeHomePounds === undefined
      ? []
      : [setting('income', incomeSchema.parse({ monthlyTakeHomePence: pence(profile.monthlyTakeHomePounds) }))]),
    ...(profile.categorisationNotes ? [setting('categorisation_notes', profile.categorisationNotes)] : []),
  ]

  /** In an order that satisfies every foreign key. */
  return [
    ['category_types', categoryTypes],
    ['categories', categories],
    ['bank_accounts', bankAccounts],
    ['investment_accounts', investmentAccounts],
    ['investment_snapshots', snapshots],
    ['planning_events', events],
    ['settings', settings],
  ]
}
