// The planner API over a real D1, with invented data.
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { DashboardResponse, EventsResponse, ForecastResponse, InvestmentsResponse, StatementPreview } from '../shared/api'
import { createApp } from '../src/worker/app'
import { todayInLondon } from '../src/worker/clock'
import { statements } from '../tools/migrate-from-supabase/sql'
import { transform } from '../tools/migrate-from-supabase/transform'
import { at, config, source } from './fixtures/export'
import { makePdf } from './fixtures/pdf'

const app = createApp({ isDevBuild: true, today: () => '2030-02-15' })
const bindings = () => ({ ...env, DEV_AUTH_BYPASS: 'true' })

function call(method: string, path: string, body?: unknown, origin = 'http://localhost') {
  const init: RequestInit = { method, headers: { Origin: origin, 'Content-Type': 'application/json' } }
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body)
  return app.request(`http://localhost/api${path}`, init, bindings())
}
const get = async <T>(path: string) => (await (await call('GET', path)).json()) as T
const runForecast = async (body: unknown = {}) => (await (await call('POST', '/forecast', body)).json()) as ForecastResponse

async function ready(body: unknown = {}) {
  const result = await runForecast(body)
  if (result.status !== 'ready') throw new Error(`Not set up: ${result.missing.join()}`)
  return result
}

describe('with an empty database', () => {
  beforeAll(() => applyD1Migrations(env.DB, env.TEST_MIGRATIONS))

  it('serves an empty dashboard and says what the forecast needs', async () => {
    const response = await call('GET', '/dashboard')
    expect(response.status).toBe(200)
    const body = (await response.json()) as DashboardResponse
    expect(body.spend.ytdExCapitalPence).toBe(0)
    expect(body.netWorth).toEqual([])
    expect(body.forecast).toEqual({
      status: 'not-set-up', missing: ['household details', 'forecast assumptions', 'investment statements'],
    })
    expect(await get('/events')).toEqual({ events: [], linkableCategories: [] })
  })
})

describe('with data', () => {
  beforeAll(async () => {
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
    for (const statement of statements(transform(source, config, at).tables)) await env.DB.prepare(statement).run()
  })

  it('builds the dashboard', async () => {
    const body = await get<DashboardResponse>('/dashboard')
    expect(body).toMatchObject({ year: 2030, monthsElapsed: 1 })
    // January: 60.10 out and 5.05 back in. The split original is not counted.
    expect(body.spend.ytdExCapitalPence).toBe(5_505)
    expect(body.spend.subtotals.byType).toMatchObject([{ code: 'LIVE', label: 'Living', monthlyBudgetPence: 100_050 }])
    expect(body.netWorth.map((y) => y.taxYear)).toEqual(['2029/30'])
    expect(body.forecast.status).toBe('ready')
  })

  it('groups investments for the three tabs', async () => {
    const body = await get<InvestmentsResponse>('/investments')
    expect(body.taxYears.map((y) => y.taxYear)).toEqual(['2029/30'])
    expect(body.statements).toMatchObject([{ manager: 'Example', name: 'Example Wealth', showsIncome: true }])
    expect(body.statements[0]!.accounts[0]!.rows[0]!.gain).toBeCloseTo(100.98)
    expect(body.performance.stats.lastYear).toBeNull()
    expect(body.performance.accountStats['inv-1']!.lastQuarter).toBe(10.1234)
  })

  it('starts the forecast from the database', async () => {
    const result = await ready()
    expect(result.startYear).toBe(2030)
    // Opening 250.25, less the original 100.30, plus 5.05. The split parts are ignored.
    expect(result.balances).toMatchObject({ cash: 155, isa: 1100.99, gia: 0 })
    expect(result.annualExpenditure).toBe(660.6)
    expect(result.rows).toHaveLength(30)
    expect(result.rows[0]!.netWorthLow).toBeGreaterThanOrEqual(result.rows[0]!.netWorth)
  })

  it('applies what-ifs without saving them', async () => {
    const changed = await ready({ whatIf: { giaAddition: 50_000, annualExpenditure: 10, inflationRate: 7 } })
    expect(changed).toMatchObject({ giaAddition: 50_000, annualExpenditure: 10, inflation: { workingRate: 7 } })
    expect(changed.balances.gia).toBe(0)
    expect(await ready()).toMatchObject({ giaAddition: 0, annualExpenditure: 660.6 })
  })

  it('saves assumptions only when asked to', async () => {
    const { assumptions } = await ready()
    const edited = { ...assumptions, years: 5 }
    expect((await ready({ assumptions: edited })).rows).toHaveLength(5)
    expect((await ready()).rows).toHaveLength(30)
    expect((await call('PUT', '/forecast/assumptions', edited)).status).toBe(204)
    expect((await ready()).rows).toHaveLength(5)
  })

  it('adds, changes and removes events, and the forecast follows', async () => {
    const created = await call('POST', '/events', { year: 2030, description: ' Windfall ', amountPence: 1_000_000, categoryId: 'no-such' })
    expect(created.status).toBe(201)
    const { id } = (await created.json()) as { id: string }
    expect((await ready()).rows[0]!.eventInflow).toBe(10_000)

    expect((await call('PATCH', `/events/${id}`, { categoryId: 'tax' })).status).toBe(204)
    const event = (await get<EventsResponse>('/events')).events.find((e) => e.id === id)
    expect(event).toMatchObject({ description: 'Windfall', categoryId: 'tax', actualPence: -6_010 })

    expect((await call('DELETE', `/events/${id}`)).status).toBe(204)
    expect((await call('DELETE', `/events/${id}`)).status).toBe(404)
    expect((await ready()).rows[0]!.eventInflow).toBe(0)
  })

  it('saves budgets and entered tax', async () => {
    expect((await call('PUT', '/budgets/LIVE', { monthlyBudgetPence: 7_000 })).status).toBe(204)
    expect((await call('PUT', '/budgets/NOPE', { monthlyBudgetPence: 7_000 })).status).toBe(404)
    for (const amountPence of [100, 200]) {
      expect((await call('PUT', '/investment-tax', { taxYear: '2031/32', amountPence })).status).toBe(204)
    }
    const body = await get<DashboardResponse>('/dashboard')
    expect(body.spend.subtotals.total.monthlyBudgetPence).toBe(7_000)
    const saved = await env.DB.prepare("select cgt_paid_pence from investment_tax_entries where tax_year = '2031/32'").all()
    expect(saved.results).toEqual([{ cgt_paid_pence: 200 }])
  })

  async function upload(name: string, bytes: Uint8Array) {
    const form = new FormData()
    form.append('file', new File([bytes], name, { type: 'application/pdf' }))
    return app.request(
      'http://localhost/api/investments/statements/preview',
      { method: 'POST', headers: { Origin: 'http://localhost' }, body: form },
      bindings(),
    )
  }

  it('reads a PDF in the Worker, shows the figures, and saves only when asked', async () => {
    const pdf = makePdf([
      ['Report as at 30.06.2030'],
      ['Overall Performance', 'Opening Assets 10,000', 'Return 400', 'Return % 3.9%', 'Closing Assets 11,000'],
    ])
    const response = await upload('NEW1_report.pdf', pdf)
    expect(response.status).toBe(200)
    const preview = (await response.json()) as StatementPreview
    expect(preview.statements).toMatchObject([
      { accountId: 'NEW1', quarterEnd: '2030-06-30', closingValue: 11_000, accountName: null, alreadyHeld: false },
    ])
    expect((await get<InvestmentsResponse>('/investments')).statements.flatMap((g) => g.accounts)).toHaveLength(1)

    // Only the figures go back: not what the preview added to them.
    const statements = preview.statements.map((s) => ({ ...s, accountName: undefined, alreadyHeld: undefined }))
    // An account that does not exist yet needs its name and wrapper.
    expect((await call('POST', '/investments/statements', { accounts: [], statements })).status).toBe(400)
    const accounts = [{ id: 'NEW1', name: 'New GIA', manager: preview.manager, wrapper: 'gia' }]
    const saved = await call('POST', '/investments/statements', { accounts, statements })
    expect(await saved.json()).toEqual({ inserted: 1, alreadyHeld: 0 })
    const again = await call('POST', '/investments/statements', { accounts, statements })
    expect(await again.json()).toEqual({ inserted: 0, alreadyHeld: 1 })
    expect((await ready()).balances.gia).toBe(11_000)
    const repeat = (await (await upload('NEW1_report.pdf', pdf)).json()) as StatementPreview
    expect(repeat.statements[0]).toMatchObject({ accountName: 'New GIA', alreadyHeld: true })
  })

  it('explains why a file cannot be used', async () => {
    const unknown = await upload('letter.pdf', makePdf([['Dear customer']]))
    expect([unknown.status, await unknown.json()]).toEqual([422, { error: 'This statement layout is not recognised' }])
    const broken = await upload('broken.pdf', new TextEncoder().encode('not a pdf'))
    expect([broken.status, await broken.json()]).toEqual([422, { error: 'The file could not be read as a PDF' }])
    expect((await call('POST', '/investments/statements/preview', {})).status).toBe(400)
  })

  it.each([
    ['POST', '/events', { year: 2030, description: '', amountPence: 1, categoryId: null }],
    ['POST', '/events', { year: 2030, description: 'x', amountPence: 1.5, categoryId: null }],
    ['POST', '/events', { year: 2030, description: 'x', amountPence: 0, categoryId: null }],
    ['POST', '/forecast', { whatIf: { surprise: 1 } }],
    ['POST', '/forecast', 'not json'],
    ['PUT', '/forecast/assumptions', { years: 10_000 }],
    ['PUT', '/budgets/LIVE', { monthlyBudgetPence: -1 }],
    ['PUT', '/investment-tax', { taxYear: '2031', amountPence: 1 }],
  ])('refuses a bad %s %s', async (method, path, body) => {
    expect((await call(method, path, body)).status).toBe(400)
  })

  it('refuses a write from another site', async () => {
    expect((await call('DELETE', '/events/ev', undefined, 'https://evil.example')).status).toBe(403)
  })
})

describe('todayInLondon', () => {
  it('uses the UK date, which is ahead of UTC in summer', () => {
    expect(todayInLondon(new Date('2030-06-30T23:30:00Z'))).toBe('2030-07-01')
    expect(todayInLondon(new Date('2030-12-31T23:30:00Z'))).toBe('2030-12-31')
  })
})
