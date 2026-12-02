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
  /** The adults whose allowances count in the forecast. A name is used for their tax categories, and may be a first name. */
  adults: z.array(z.strictObject({ name: name.optional() })).min(1).max(2),
  /** Children, if the household wants them planned for. A child with no name shares one set of general categories. */
  children: z.array(z.strictObject({ name: name.optional() })).max(10).default([]),
  /** Monthly budget for each kind of day-to-day spending. */
  budgets: z.strictObject({ essentialMonthlyPounds: pounds, discretionaryMonthlyPounds: pounds }),
  /** Categories to add, by kind, to the standard ones. */
  extraCategories: z.strictObject({ essential: z.array(name).max(40).default([]), discretionary: z.array(name).max(40).default([]) }).default({ essential: [], discretionary: [] }),
  /** Standard categories to leave out, by label. */
  dropCategories: z.array(name).max(100).default([]),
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

/** The standard categories. {child} is filled in for each named child. */
const ESSENTIAL = [
  'Council Tax', 'Electricity', 'Water', 'Phone & Broadband', 'Insurance', 'Life Insurance', 'House Insurance',
  'Car Insurance', 'Car Tax', 'Car Fuel', 'Car Maintenance', 'House Maintenance', 'Dentists Regular', 'Opticians',
  'Private Health & Dentistry', 'Non-food Groceries', 'Work Expenses', 'Holiday - Summer', 'Holiday - Winter',
  'Holiday - Other', 'Xmas Holiday & Presents', 'Presents & Gifts', 'Tech Kit Depreciation', 'Interest',
]
const DISCRETIONARY = [
  'Groceries', 'Going out & take away', 'Entertaining', 'Wine', 'Subscriptions & TV', 'Apps', 'SaaS',
  'Books & Magazines', 'Cash', 'Charities', 'Cleaning', 'Garden & Machinery', 'Homeware', 'House Service',
  'Health & Supplements', 'Pets', 'Postage', 'Car Parking', 'Special Occasions',
]
const CAPITAL = ['Car Replacement', 'House Project', 'House Sale', 'Large Gifts']
const CHILD_ESSENTIAL = ['Clubs & Tuition', 'Uniform & Kit', 'Trips']
const CHILD_DISCRETIONARY = ['Clothes', 'Going Out & Trips']
const CHILD_CAPITAL = ['Education Fees']

/** The tax year (6 April to 5 April) that a date falls in, by its first year. */
function taxYearStart(now: string): number {
  const year = Number(now.slice(0, 4))
  const after = now.slice(5, 10) >= '04-06'
  return after ? year : year - 1
}

export function profileTables(input: Profile, now: string): [string, NewRow[]][] {
  const profile = profileSchema.parse(input)
  const dropped = new Set(profile.dropCategories.map((c) => c.toLowerCase()))

  const categoryTypes: NewRow[] = [
    { code: 'essential', label: 'Essential', is_capital: 0, budgeted: 1, monthly_budget_pence: pence(profile.budgets.essentialMonthlyPounds), sort_order: 0 },
    { code: 'discretionary', label: 'Discretionary', is_capital: 0, budgeted: 1, monthly_budget_pence: pence(profile.budgets.discretionaryMonthlyPounds), sort_order: 1 },
    { code: 'capital', label: 'Capital', is_capital: 1, budgeted: 0, monthly_budget_pence: 0, sort_order: 2 },
  ]

  const named = profile.children.flatMap((c) => (c.name ? [c.name] : []))
  const hasUnnamed = profile.children.some((c) => !c.name)
  const perChild = (templates: string[]) => [
    ...named.flatMap((child) => templates.map((t) => `${child} ${t}`)),
    ...(hasUnnamed ? templates.map((t) => `Children ${t}`) : []),
  ]
  const withChildren = profile.children.length > 0

  const categories: NewRow[] = []
  const seen = new Set<string>()
  const addCategory = (typeCode: string, label: string, extra: { role?: string; exclude?: boolean; taxYear?: string } = {}) => {
    const key = `${typeCode}|${label.toLowerCase()}`
    if (seen.has(key) || (!extra.role && dropped.has(label.toLowerCase()))) return
    seen.add(key)
    categories.push({
      id: `cat-${typeCode}-${slug(label)}`, type_code: typeCode, label, sort_order: categories.length,
      exclude_from_totals: extra.exclude ? 1 : 0, role: extra.role ?? null, tax_year: extra.taxYear ?? null, created_at: now,
    })
  }

  // Tax set aside for this tax year and the next, for each adult.
  const firstYear = taxYearStart(now)
  const taxCategories = profile.adults.flatMap((adult, i) =>
    [firstYear, firstYear + 1].map((year) => ({
      label: `Tax - ${adult.name ?? `Adult ${i + 1}`} ${String(year).slice(2)}-${String(year + 1).slice(2)}`,
      taxYear: `${year}/${String(year + 1).slice(2)}`,
    })),
  )

  for (const type of ['essential', 'discretionary']) {
    // The app relies on one Uncategorised category per kind of spending, and an Income category to leave out of totals.
    addCategory(type, 'Uncategorised', { role: 'uncategorised' })
    addCategory(type, 'Income', { role: 'income', exclude: true })
  }
  for (const label of [...ESSENTIAL, ...perChild(CHILD_ESSENTIAL), ...(withChildren ? ["Kids' Birthdays", 'School Meals'] : []), ...profile.extraCategories.essential]) addCategory('essential', label)
  for (const tax of taxCategories) addCategory('essential', tax.label, { taxYear: tax.taxYear })
  for (const label of [...DISCRETIONARY, ...perChild(CHILD_DISCRETIONARY), ...profile.extraCategories.discretionary]) addCategory('discretionary', label)
  for (const label of [...CAPITAL, ...perChild(CHILD_CAPITAL)]) addCategory('capital', label)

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
        isaTransferAnnual: DEFAULT_RULES.isaTransferAnnual * profile.adults.length,
        lumpSumCap: DEFAULT_RULES.lumpSumCap * profile.adults.length,
        ...profile.rules,
      },
    })),
    setting('forecast_assumptions', forecastAssumptionsSchema.parse({ ...defaultAssumptions(profile.adults.length), ...profile.assumptions })),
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
