// A made-up household, loaded the way a new user's answers are.
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DashboardResponse } from '../shared/api.ts'
import { createApp } from '../src/worker/app.ts'
import { statements } from '../tools/migrate-from-supabase/sql'
import { profileSchema, profileTables, type Profile } from '../tools/setup/profile'

const profile: Profile = profileSchema.parse({
  adults: 2,
  children: 1,
  spending: [
    { label: 'Housing and bills', monthlyPounds: 1_800, categories: ['Mortgage', 'Energy'] },
    { label: 'Everyday', monthlyPounds: 1_200.5, categories: ['Food'] },
  ],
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

  it('gives every kind of spending an Uncategorised category and one Income category', () => {
    const tables = Object.fromEntries(profileTables(profile, '2030-01-05T00:00:00.000Z'))
    const roles = tables.categories!.filter((c) => c.role).map((c) => `${c.type_code}:${c.role}`)
    expect(roles).toEqual(['housing-and-bills:uncategorised', 'housing-and-bills:income', 'everyday:uncategorised'])
    expect(tables.category_types!.map((t) => t.monthly_budget_pence)).toEqual([180_000, 120_050, 0])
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
