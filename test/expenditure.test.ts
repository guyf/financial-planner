// The expenditure and categorisation API over a real D1. Everything is invented,
// and a stand-in takes the place of the model.
import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ExpenditureResponse, TransactionsResponse } from '../shared/api'
import type { ModelAnswer } from '../src/core/categorise/types'
import { createApp } from '../src/worker/app'
import { claudeClassifier } from '../src/worker/integrations/anthropic'
import { statements } from '../tools/migrate-from-supabase/sql'
import { transform } from '../tools/migrate-from-supabase/transform'
import { at, config, source } from './fixtures/export'

let answer: ModelAnswer | null = { category: 'LIVE: Food', confidence: 0.99, alternatives: [] }
const asked: string[] = []
const options = { isDevBuild: true, today: () => '2030-02-15' }
const app = createApp({
  ...options,
  classifiers: () => () => async (_system, message) => {
    asked.push(message)
    return answer
  },
})
const unconfigured = createApp(options)
const bindings = () => ({ ...env, DEV_AUTH_BYPASS: 'true' })

function call(method: string, path: string, body?: unknown, target = app) {
  const form = body instanceof FormData
  const headers: Record<string, string> = { Origin: 'http://localhost' }
  if (!form) headers['Content-Type'] = 'application/json'
  const init: RequestInit = { method, headers }
  if (body !== undefined) init.body = form ? body : JSON.stringify(body)
  return target.request(`http://localhost/api${path}`, init, bindings())
}
const get = async <T>(path: string) => (await (await call('GET', path)).json()) as T
const list = (query = 'month=2030-01') => get<TransactionsResponse>(`/transactions?${query}`)
const find = async (id: string) => (await list()).transactions.find((t) => t.id === id)!

async function insert(id: string, merchant: string, amountPence: number, category: string | null = null) {
  await env.DB.prepare(
    `insert into transactions (id, account_id, provider_tx_id, booking_date, amount_pence, merchant_name, category_id, raw_payload, created_at, updated_at)
     values (?1, 'acc', ?1, '2030-01-12', ?2, ?3, ?4, '{}', ?5, ?5)`,
  ).bind(id, amountPence, merchant, category, at).run()
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
  for (const statement of statements(transform(source, config, at).tables)) await env.DB.prepare(statement).run()
  // The invented data is dated in the future, which would make its example look new for ever.
  await env.DB.prepare("update category_examples set created_at = '2020-01-01T00:00:00.000Z'").run()
})

describe('listing', () => {
  it('describes accounts, months and categories', async () => {
    const body = await get<ExpenditureResponse>('/expenditure')
    expect(body.accounts).toEqual([{ label: 'everyday', name: 'Everyday', openingBalancePence: 25_025 }])
    expect(body.months).toEqual([{ month: '2030-01', byAccount: { everyday: 6_010 } }])
    expect(body.breakdown.map((b) => b.categoryId).sort()).toEqual(['food', 'tax'])
    expect(body.categorisation.configured).toBe(true)
  })

  it('totals a month from the parts of a split, not its original', async () => {
    const body = await list()
    expect(body.totals).toMatchObject({ count: 2, debitsPence: 6_010 })
    expect(body.transactions.find((t) => t.id === 'whole')?.suggestions).toEqual([{ categoryId: '', label: 'Food', typeCode: '' }])
  })

  it('runs the balance over the bank’s own rows, even when searching', async () => {
    const body = await list('account=everyday&search=Shop')
    const balances = Object.fromEntries(body.transactions.map((t) => [t.id, t.balancePence]))
    expect(balances.part).toBeNull()
    // Same day, so in ID order: the 5.05 refund, then the original payment of 100.30.
    expect([balances.refund, balances.whole]).toEqual([25_530, 15_500])
  })

  it('filters by category', async () => {
    const rows = (await list('category=tax')).transactions
    expect(rows.map((t) => t.id)).toEqual(['part'])
  })

  it('treats wildcard characters in a search as ordinary text', async () => {
    expect((await list('search=%25')).transactions).toEqual([])
    expect((await call('GET', '/transactions?month=2030-13')).status).toBe(400)
  })
})

describe('choosing a category', () => {
  beforeAll(async () => {
    await insert('c1', 'CAFE', -500, 'food')
    await insert('c2', 'CAFE', -600, 'food')
    await insert('c3', 'CAFE', -700, 'tax')
  })

  it('moves the merchant’s other unconfirmed rows when a choice is changed', async () => {
    const response = await call('PATCH', '/transactions/c1/category', { categoryId: 'other' })
    expect(await response.json()).toEqual({ alsoChanged: 1 })
    expect(await find('c2')).toMatchObject({ categoryId: 'other', categoryConfirmed: true })
    expect((await find('c3')).categoryId).toBe('tax')
    const memory = await env.DB.prepare("select category_id, source, confidence from merchant_mappings where merchant_name = 'CAFE'").first()
    expect(memory).toEqual({ category_id: 'other', source: 'user', confidence: 1 })
    const example = await env.DB.prepare("select source, amount_range from category_examples where merchant_name = 'CAFE'").first()
    expect(example).toEqual({ source: 'user_override', amount_range: '<20' })
  })

  it('refuses a transaction or category that does not exist', async () => {
    expect((await call('PATCH', '/transactions/nope/category', { categoryId: 'food' })).status).toBe(404)
    expect((await call('PATCH', '/transactions/c1/category', { categoryId: 'nope' })).status).toBe(404)
  })
})

describe('splitting', () => {
  it('splits once only, and leaves parts without a category waiting', async () => {
    await insert('s1', 'BIG SHOP', -3_000, 'food')
    const parts = [
      { description: 'Garden', amountPence: -1_000, categoryId: 'other' },
      { description: 'Mystery', amountPence: -2_000, categoryId: null },
    ]
    const [first, second] = await Promise.all([
      call('POST', '/transactions/s1/split', { parts }),
      call('POST', '/transactions/s1/split', { parts }),
    ])
    expect([first.status, second.status].sort()).toEqual([204, 422])
    const rows = (await list()).transactions.filter((t) => t.splitFromId === 's1')
    expect(rows).toHaveLength(2)
    expect((await find('s1')).isSplitParent).toBe(true)
    expect((await get<ExpenditureResponse>('/expenditure')).categorisation.waiting).toBe(1)
  })
})

describe('unsplitting', () => {
  const unsplit = (id: string) => call('DELETE', `/transactions/${id}/split`)
  const splitInto = (id: string, parts: [string, number, string | null][]) =>
    call('POST', `/transactions/${id}/split`, {
      parts: parts.map(([description, amountPence, categoryId]) => ({ description, amountPence, categoryId })),
    })
  const figures = async () => {
    const { totals, transactions } = await list('month=2030-01&account=everyday')
    const { months, breakdown } = await get<ExpenditureResponse>('/expenditure')
    const balances = Object.fromEntries(transactions.filter((t) => t.balancePence !== null).map((t) => [t.id, t.balancePence]))
    return { totals, months, breakdown, balances }
  }
  const partsOf = async (id: string) => (await list()).transactions.filter((t) => t.splitFromId === id)

  it('counts the original again, leaving balances and other splits as they were', async () => {
    await insert('x1', 'HARDWARE', -4_000, 'food')
    const before = await figures()
    // The parts deliberately do not add up, so that the totals show which rows were counted.
    await splitInto('x1', [['Paint', -1_000, 'tax'], ['Brushes', -500, 'other']])
    const during = await figures()
    expect(during.totals.debitsPence).toBe(before.totals.debitsPence - 2_500)
    expect(during.balances).toEqual(before.balances)

    expect((await unsplit('x1')).status).toBe(204)
    expect(await figures()).toEqual(before)
    expect(await find('x1')).toMatchObject({ isSplitParent: false, categoryId: 'food', needsReview: false })
    expect(await partsOf('x1')).toEqual([])
    expect(await partsOf('whole')).toHaveLength(1)
  })

  it('deletes parts of parts, and keeps what was learned from them', async () => {
    await insert('x2', 'DEPARTMENT STORE', -5_000, 'food')
    await splitInto('x2', [['Gift bundle', -5_000, null]])
    const [bundle] = await partsOf('x2')
    await splitInto(bundle!.id, [['Candle', -2_000, null]])
    const [candle] = await partsOf(bundle!.id)
    await call('PATCH', `/transactions/${candle!.id}/category`, { categoryId: 'other' })

    expect((await unsplit('x2')).status).toBe(204)
    const ids = (await list()).transactions.map((t) => t.id)
    expect(ids).not.toContain(bundle!.id)
    expect(ids).not.toContain(candle!.id)
    const learned = await env.DB.prepare("select category_id from category_examples where merchant_name = 'Candle'").first()
    expect(learned).toEqual({ category_id: 'other' })
  })

  it('puts an original that was waiting for review back in the queue for it', async () => {
    await insert('x3', 'MARKET', -900, 'food')
    await env.DB.prepare(`update transactions set needs_review = 1, llm_suggestions = '[]' where id = 'x3'`).run()
    await splitInto('x3', [['Fruit', -900, 'food']])
    expect((await find('x3')).needsReview).toBe(false)
    await unsplit('x3')
    expect((await find('x3')).needsReview).toBe(true)
  })

  it('refuses a transaction that is not split, or does not exist', async () => {
    expect((await unsplit('nope')).status).toBe(422)
    await insert('x4', 'KIOSK', -300, 'food')
    expect((await unsplit('x4')).status).toBe(422)
    await splitInto('x4', [['Paper', -300, null]])
    const [paper] = await partsOf('x4')
    // A part cannot be removed on its own this way.
    expect((await unsplit(paper!.id)).status).toBe(422)
    const [first, second] = await Promise.all([unsplit('x4'), unsplit('x4')])
    expect([first.status, second.status].sort()).toEqual([204, 422])
  })
})

describe('categorising', () => {
  it('works through waiting rows, using what it learns', async () => {
    await insert('n1', 'NEW BAKER', -100)
    await insert('n2', 'NEW BAKER', -200)
    asked.length = 0
    const response = await call('POST', '/categorise/run')
    expect(await response.json()).toEqual({ processed: 3, remaining: 0 })
    // The second baker payment reuses the first answer.
    expect(asked).toHaveLength(2)
    expect(await find('n2')).toMatchObject({ categoryId: 'food', needsReview: false })
    expect(await (await call('POST', '/categorise/run')).json()).toEqual({ processed: 0, remaining: 0 })
  })

  it('does not try again a row that needs a person', async () => {
    answer = null
    await insert('u1', 'UNKNOWN', -100)
    await call('POST', '/categorise/run')
    expect(await find('u1')).toMatchObject({ categoryId: 'other', needsReview: true })
    expect((await get<ExpenditureResponse>('/expenditure')).categorisation).toMatchObject({ waiting: 0, uncategorised: expect.any(Number) })
  })

  it('retries only after new examples, and only unconfirmed rows', async () => {
    // The only merchant with new examples has nothing but confirmed rows, so everything unconfirmed is retried.
    expect((await get<ExpenditureResponse>('/expenditure')).categorisation.canRetry).toBe(true)
    const first = (await (await call('POST', '/categorise/retry')).json()) as { requeued: number }
    expect(first.requeued).toBeGreaterThan(0)
    expect((await find('c1')).categoryConfirmed).toBe(true)
    expect((await find('c1')).categoryId).toBe('other')
    expect(await (await call('POST', '/categorise/retry')).json()).toEqual({ requeued: 0 })
  })

  it('is switched off without an API key', async () => {
    const response = await call('POST', '/categorise/run', undefined, unconfigured)
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ error: expect.stringContaining('ANTHROPIC_API_KEY') })
  })

  it('imports Amazon orders once, and queues unconfirmed Amazon payments again', async () => {
    await insert('a1', 'AMAZON.CO.UK', -1_250, 'food')
    const file = () => {
      const form = new FormData()
      form.append('file', new File(['Order ID,Ship Date,Order Date,Total Amount,Shipping Charge,Original Quantity,Product Name\nO1,2030-01-11,2030-01-10,12.50,0,1,Kettle'], 'orders.csv'))
      return form
    }
    expect(await (await call('POST', '/categorise/amazon-upload', file())).json()).toEqual({ added: 1, alreadyHeld: 0, requeued: 1 })
    expect(await (await call('POST', '/categorise/amazon-upload', file())).json()).toEqual({ added: 0, alreadyHeld: 1, requeued: 0 })
    asked.length = 0
    answer = { category: 'LIVE: Food', confidence: 0.99, alternatives: [] }
    await call('POST', '/categorise/run')
    expect(asked.join('\n')).toContain('Amazon items in this charge: Kettle')
  })
})

describe('categories and accounts', () => {
  it('adds a category once', async () => {
    expect((await call('POST', '/categories', { typeCode: 'LIVE', label: 'Pets' })).status).toBe(201)
    expect((await call('POST', '/categories', { typeCode: 'LIVE', label: 'Pets' })).status).toBe(422)
    expect((await call('POST', '/categories', { typeCode: 'NOPE', label: 'Pets' })).status).toBe(400)
  })

  it('moves everything to another category when one is removed', async () => {
    expect((await call('DELETE', '/categories/food', {})).status).toBe(204)
    for (const table of ['transactions', 'merchant_mappings', 'category_examples']) {
      const left = await env.DB.prepare(`select count(*) as n from ${table} where category_id = 'food'`).first('n')
      expect(left).toBe(0)
    }
    expect((await find('n1')).categoryId).toBe('other')
  })

  it('keeps categories the app relies on', async () => {
    expect((await call('DELETE', '/categories/other', {})).status).toBe(422)
  })

  it('changes an opening balance', async () => {
    expect((await call('PUT', '/accounts/everyday/opening-balance', { pence: 100 })).status).toBe(204)
    expect((await call('PUT', '/accounts/nope/opening-balance', { pence: 100 })).status).toBe(404)
  })
})

describe('claudeClassifier', () => {
  const keys = ['LIVE: Food', 'LIVE: Home']
  const reply = (text: string, stop = 'end_turn') =>
    Response.json({
      id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text }], stop_reason: stop,
      stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
    })

  it('asks for an answer limited to the categories offered', async () => {
    let sent: { output_config?: unknown; model?: string } = {}
    const classify = claudeClassifier('key', 'some-model', (async (_url: unknown, init: RequestInit) => {
      sent = JSON.parse(String(init.body))
      return reply('{"category":"LIVE: Home","confidence":0.9,"alternatives":[]}')
    }) as typeof fetch)
    expect(await classify('system', 'message', keys)).toEqual({ category: 'LIVE: Home', confidence: 0.9, alternatives: [] })
    expect(sent.model).toBe('some-model')
    expect(JSON.stringify(sent.output_config)).toContain('LIVE: Food')
  })

  it.each([
    ['an unreadable reply', () => reply('no idea')],
    ['a category not offered', () => reply('{"category":"LIVE: Cars","confidence":1,"alternatives":[]}')],
    ['a reply cut short', () => reply('{"category":', 'max_tokens')],
  ])('gives nothing for %s', async (_name, response) => {
    expect(await claudeClassifier('key', 'm', (async () => response()) as typeof fetch)('s', 'm', keys)).toBeNull()
  })

  it('lets an API error stop the run', async () => {
    const refused = (async () =>
      Response.json({ type: 'error', error: { type: 'authentication_error', message: 'bad key' } }, { status: 401 })) as typeof fetch
    await expect(claudeClassifier('key', 'm', refused)('s', 'm', keys)).rejects.toMatchObject({ status: 401 })
  })
})
