// A made-up household, loaded the way a new user's answers are.
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DashboardResponse } from '../shared/api.ts'
import { createApp } from '../src/worker/app.ts'
import { statements } from '../tools/migrate-from-supabase/sql'
import { profileSchema, profileTables, type Profile } from '../tools/setup/profile'

const profile: Profile = profileSchema.parse({
  adults: [{ name: 'Alex' }, { name: 'Sam' }],
  children: [{ name: 'Robin' }, {}],
  budgets: { essentialMonthlyPounds: 1_800, discretionaryMonthlyPounds: 1_200.5 },
  extraCategories: { essential: ['Mortgage'] },
  dropCategories: ['Wine'],
  monthlyTakeHomePounds: 5_000,
  cashAccounts: [{ name: 'Savings', balancePounds: 20_000 }],
  investments: [{ name: 'Stocks ISA', provider: 'Example Provider', wrapper: 'isa', valuePounds: 150_000, valuedOn: '2030-03-31' }],
  pensions: [{ kind: 'state', startYear: 2050, annualAmount: 11_000 }],
  oneOffs: [{ year: 2035, description: 'New roof', amountPounds: -15_000 }],
})

describe('profile', () => {
  it('rejects fields it does not know', () => {
    expect(() => profileSchema.parse({ ...profile, salary: 1 })).toThrow()
  })

  const tables = () => Object.fromEntries(profileTables(profile, '2030-04-10T00:00:00.000Z'))
  const labels = (type: string) => tables().categories!.filter((c) => c.type_code === type).map((c) => c.label)

  it('has two kinds of day-to-day spending and a capital kind, with budgets', () => {
    expect(tables().category_types!.map((t) => [t.code, t.monthly_budget_pence])).toEqual([
      ['essential', 180_000], ['discretionary', 120_050], ['capital', 0],
    ])
  })

  it('gives each kind an Uncategorised category, and an Income category left out of totals', () => {
    const roles = tables().categories!.filter((c) => c.role).map((c) => `${c.type_code}:${c.role}:${c.exclude_from_totals}`)
    expect(roles).toEqual(['essential:uncategorised:0', 'essential:income:1', 'discretionary:uncategorised:0', 'discretionary:income:1'])
  })

  it('makes child categories from names, and one general set for a child with no name', () => {
    expect(labels('essential')).toEqual(expect.arrayContaining(['Robin Clubs & Tuition', 'Children Clubs & Tuition', "Kids' Birthdays"]))
    expect(labels('discretionary')).toContain('Robin Going Out & Trips')
    expect(labels('capital')).toContain('Robin Education Fees')
  })

  it('makes tax categories for each adult for this and next tax year, and drops what is asked', () => {
    const tax = tables().categories!.filter((c) => c.tax_year).map((c) => [c.label, c.tax_year])
    expect(tax).toEqual([['Tax - Alex 30-31', '2030/31'], ['Tax - Alex 31-32', '2031/32'], ['Tax - Sam 30-31', '2030/31'], ['Tax - Sam 31-32', '2031/32']])
    expect(labels('discretionary')).not.toContain('Wine')
    expect(labels('essential')).toContain('Mortgage')
  })

  it('starts a tax year on 6 April', () => {
    const early = profileTables(profile, '2030-04-05T00:00:00.000Z').find(([t]) => t === 'categories')![1]
    expect(early.find((c) => c.tax_year)!.tax_year).toBe('2029/30')
  })

  it('scales allowances by adult', () => {
    const settings = Object.fromEntries(profileTables(profile, 'x').find(([t]) => t === 'settings')![1].map((s) => [s.key, JSON.parse(String(s.value))]))
    expect(settings.household.rules.isaTransferAnnual).toBe(40_000)
    expect(settings.forecast_assumptions.cgtAllowance).toBe(6_000)
  })
})

describe('a household with no bank', () => {
  const call = async (path: string) =>
    createApp({ isDevBuild: true, today: () => '2030-04-10' }).request(
      `http://localhost/api${path}`, {}, { ...env, DEV_AUTH_BYPASS: 'true' },
    )

  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
    for (const statement of statements(profileTables(profile, '2030-01-05T00:00:00.000Z'))) await env.DB.prepare(statement).run()
  })

  it('shows budgets, and runs the forecast on them', async () => {
    const body = (await (await call('/dashboard')).json()) as DashboardResponse
    expect(body.spend).toMatchObject({ source: 'budget', plannedMonthlyPence: 300_050, monthlyIncomePence: 500_000 })
    expect(body.spend.projectedExCapitalPence).toBe(3_600_600)
    expect(body.forecast.status).toBe('ready')
    if (body.forecast.status === 'ready') {
      expect(body.forecast.annualExpenditure).toBe(36_006)
      expect(body.forecast.balances.cash).toBe(20_000)
    }
  })
})
