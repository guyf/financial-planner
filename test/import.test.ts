// The whole import into a real D1, with an invented export.
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import { balancePence } from '../src/core/spend/rules'
import * as queries from '../src/db/queries'
import { reconcile } from '../tools/migrate-from-supabase/reconcile'
import { MAX_STATEMENT_BYTES, statements } from '../tools/migrate-from-supabase/sql'
import { pence, transform } from '../tools/migrate-from-supabase/transform'
import { at, config, source } from './fixtures/export'

const read = async (sql: string) => (await env.DB.prepare(sql).all()).results

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
  const sql = statements(transform(source, config, '2030-02-01T00:00:00.000Z').tables)
  for (const statement of sql) await env.DB.prepare(statement).run()
})

describe('import', () => {
  it('reconciles with the export', async () => {
    const result = await reconcile(source, read)
    expect(result.problems).toEqual([])
    expect(result.checked).toBeGreaterThan(100)
  })

  it('notices a changed amount', async () => {
    const changed = { ...source, transactions: [{ ...source.transactions![0]!, amount: -60.11 }, ...source.transactions!.slice(1)] }
    expect((await reconcile(changed, read)).problems).toEqual(['transactions.amount_pence (1)'])
  })

  it('keeps every statement within the D1 limit, long documents included', () => {
    const sql = statements(transform(source, config, at).tables)
    expect(Math.max(...sql.map((s) => new TextEncoder().encode(s).length))).toBeLessThanOrEqual(MAX_STATEMENT_BYTES)
    expect(sql.filter((s) => s.startsWith('update documents')).length).toBeGreaterThan(10)
  })

  it('gives the calculations what they expect', async () => {
    const transactions = await queries.transactions(env.DB)
    const [reserve] = await queries.cashReserveOpeningPence(env.DB)
    expect(balancePence(reserve!.openingBalancePence, transactions)).toBe(25_025 - 10_030 + 505)
    expect(await queries.taxYearByCategory(env.DB)).toEqual(new Map([['tax', '2029/30']]))
    expect((await queries.categoryTypes(env.DB)).budgetsPence).toEqual({ LIVE: 100_050 })
    expect((await queries.snapshots(env.DB))[0]).toMatchObject({ closingValue: 1100.99, twrPct: 10.1234 })
    expect((await queries.household(env.DB))?.pensions).toHaveLength(1)
    expect((await queries.monthlyRows(env.DB))[0]).toMatchObject({ month: '2030-01', excludeFromTotals: false })
  })

  it('will not load a second time over existing data', async () => {
    const [first] = statements(transform(source, config, at).tables)
    await expect(env.DB.prepare(first!).run()).rejects.toThrow(/UNIQUE/)
  })
})

describe('transform', () => {
  it('stops at an old setting with no decision recorded', () => {
    const unknown = { ...source, system_config: [{ key: 'mystery', value: 1 }] }
    expect(() => transform(unknown, config, at)).toThrow('mystery')
  })

  it('stops at an investment account with no wrapper', () => {
    expect(() => transform(source, { ...config, investmentAccounts: {} }, at)).toThrow('wrapper')
  })

  it('refuses fractions of a penny', () => {
    expect([pence(0.1 + 0.2), pence('-12.34')]).toEqual([30, -1234])
    expect(() => pence(1.005)).toThrow('fraction')
  })
})
