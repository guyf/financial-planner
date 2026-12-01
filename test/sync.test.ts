// Bank sign-in and sync over a real D1, with a stand-in bank. Everything is invented.
import { applyD1Migrations, introspectWorkflowInstance } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll, describe, expect, it } from 'vitest'
import type { BankSignIn, BankStatus } from '../shared/api'
import { fromProvider, matchedTransfers, merchantName } from '../src/core/sync/transactions'
import * as bank from '../src/db/bank'
import { createApp } from '../src/worker/app'
import type { AppEnv } from '../src/worker/env'
import { tokenCipher } from '../src/worker/integrations/tokenCipher'
import { trueLayer, type Tokens } from '../src/worker/integrations/truelayer'
import { londonHour, scheduledSync } from '../src/worker/schedule'
import { runSync, type Steps } from '../src/worker/services/sync'
import { statements } from '../tools/migrate-from-supabase/sql'
import { transform } from '../tools/migrate-from-supabase/transform'
import { at, config, source } from './fixtures/export'

const KEY = btoa('k'.repeat(32))
const today = new Date().toISOString().slice(0, 10)

/** A stand-in for TrueLayer, which records what it is asked. */
const requests: { url: string; body: string }[] = []
const provider = { expiresIn: 3600, failing: new Set<string>(), feed: {} as Record<string, object[]> }
const fakeBank = (async (input: string, init?: RequestInit) => {
  const url = new URL(input)
  requests.push({ url: input, body: String(init?.body ?? '') })
  if (url.pathname === '/connect/token') {
    const n = requests.filter((r) => r.url.endsWith('/connect/token')).length
    return Response.json({ access_token: `secret-access-${n}`, refresh_token: `secret-refresh-${n}`, expires_in: provider.expiresIn })
  }
  if (url.pathname === '/data/v1/accounts') {
    return Response.json({ results: [
      { account_id: 'bank-a', display_name: 'Current', currency: 'GBP', account_number: { number: '00001234' } },
      { account_id: 'bank-b', display_name: 'Rainy day', currency: 'GBP', account_number: { number: '00005678' } },
    ] })
  }
  const accountId = url.pathname.split('/')[4]!
  if (provider.failing.has(accountId)) return new Response('private bank detail', { status: 500 })
  return Response.json({ results: provider.feed[accountId] ?? [] })
}) as typeof fetch

const secrets = { TL_CLIENT_ID: 'sandbox-test', TL_CLIENT_SECRET: 'client-secret', TOKEN_ENCRYPTION_KEY: KEY }
const started: string[] = []
const bindings = (extra: object = secrets) =>
  ({ ...env, DEV_AUTH_BYPASS: 'true', BANK_SYNC: { create: async ({ id }: { id: string }) => void started.push(id) }, ...extra }) as unknown as AppEnv
const app = createApp({ isDevBuild: true, bankFetch: fakeBank, classifiers: () => null })

const call = (method: string, path: string, body?: unknown, vars = bindings()) =>
  app.request(`http://localhost/api/bank${path}`, {
    method, headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, vars)
const status = async () => (await (await call('GET', '/status')).json()) as BankStatus

const immediately: Steps = { do: (_name, task) => task() }
async function sync() {
  const runId = (await bank.startRun(env.DB))!
  const deps = { db: env.DB, bank: trueLayer({ clientId: 'sandbox-test', clientSecret: 's' }, fakeBank), cipher: await tokenCipher(KEY), classifiers: null }
  await runSync(deps, runId, immediately)
  return (await bank.latestRun(env.DB))!
}

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)
  for (const statement of statements(transform(source, config, at).tables)) await env.DB.prepare(statement).run()
  await env.DB.prepare("update sync_runs set started_at = '2020-01-01T00:00:00.000Z'").run()
})

describe('signing in to a bank', () => {
  let signIn: BankSignIn
  let state: string

  it('is off until every secret is set', async () => {
    const response = await call('POST', '/connect', {}, bindings({ TL_CLIENT_ID: 'x', TL_CLIENT_SECRET: '', TOKEN_ENCRYPTION_KEY: '' }))
    expect(response.status).toBe(422)
  })

  it('sends the person to the bank, to come back to this app', async () => {
    const { url } = (await (await call('POST', '/connect', {})).json()) as { url: string }
    const link = new URL(url)
    expect(link.origin).toBe('https://auth.truelayer-sandbox.com')
    expect(link.searchParams.get('redirect_uri')).toBe('http://localhost/callback')
    expect(url).not.toContain('client-secret')
    state = link.searchParams.get('state')!
  })

  it('completes once, and sends no token to the browser', async () => {
    const response = await call('POST', '/complete', { code: 'abc', state })
    const text = await response.text()
    expect(text).not.toContain('secret-')
    signIn = JSON.parse(text) as BankSignIn
    expect(signIn.accounts.map((a) => a.lastDigits)).toEqual(['1234', '5678'])
    expect((await call('POST', '/complete', { code: 'abc', state })).status).toBe(422)
  })

  it('refuses a state that has expired or was never issued', async () => {
    const old = await bank.createState(env.DB, -1)
    for (const bad of [old, crypto.randomUUID()]) {
      expect((await call('POST', '/complete', { code: 'abc', state: bad })).status).toBe(422)
    }
  })

  it('stores the tokens encrypted', async () => {
    const stored = (await bank.connectionTokens(env.DB, signIn.connectionId))!
    expect(stored).not.toContain('secret-')
    const cipher = await tokenCipher(KEY)
    expect((await cipher.decrypt<Tokens>(stored, signIn.connectionId)).refreshToken).toMatch(/^secret-refresh/)
    await expect(cipher.decrypt(stored, 'another-connection')).rejects.toThrow()
    await expect(tokenCipher('short')).rejects.toThrow('32 random bytes')
  })

  it('refuses accounts the bank did not list, or used twice', async () => {
    const assign = (assignments: unknown[]) => call('POST', '/assign', { connectionId: signIn.connectionId, assignments })
    expect((await assign([{ providerAccountId: 'made-up', target: { label: 'everyday' } }])).status).toBe(400)
    expect((await assign([
      { providerAccountId: 'bank-a', target: { label: 'everyday' } }, { providerAccountId: 'bank-b', target: { label: 'everyday' } },
    ])).status).toBe(400)
  })

  it('joins bank accounts to existing and new accounts', async () => {
    const response = await call('POST', '/assign', {
      connectionId: signIn.connectionId,
      assignments: [
        { providerAccountId: 'bank-a', target: { label: 'everyday' } },
        { providerAccountId: 'bank-b', target: { name: 'Rainy day', typeCode: null } },
      ],
    })
    expect(response.status).toBe(204)
    const body = await status()
    expect(body.accounts.map((a) => `${a.name} ${a.connected}`).sort()).toEqual(['Everyday true', 'Rainy day true'])
    expect(body.consentExpiresAt).not.toBeNull()
  })
})

describe('syncing', () => {
  const tx = (id: string, amount: number, description: string) => ({ transaction_id: id, timestamp: `${today}T10:00:00Z`, amount, description })

  it('adds new transactions once, and matches transfers between accounts', async () => {
    provider.feed = {
      'bank-a': [tx('x1', -12.34, 'CARD PAYMENT TO CORNER SHOP ON 02 JAN'), tx('x2', -500, 'MOVE TO POT'), { description: 'no id' }],
      'bank-b': [tx('y1', 500, 'FROM CURRENT')],
    }
    expect(await sync()).toMatchObject({ status: 'success', added: 3, error: null })
    const rows = await env.DB.prepare(
      "select provider_tx_id, merchant_name, amount_pence, is_internal_transfer, needs_review, category_id from transactions where provider_tx_id in ('x1','x2','y1') order by 1",
    ).all()
    expect(rows.results).toMatchObject([
      { merchant_name: 'CORNER SHOP', amount_pence: -1234, is_internal_transfer: 0, needs_review: 0, category_id: null },
      { is_internal_transfer: 1 }, { is_internal_transfer: 1 },
    ])
    expect(await sync()).toMatchObject({ status: 'success', added: 0 })
  })

  it('refreshes an expiring token and keeps the new one', async () => {
    provider.expiresIn = 1
    const connection = (await bank.bankAccounts(env.DB))[0]!.connectionId!
    const cipher = await tokenCipher(KEY)
    const expiring = { accessToken: 'a', refreshToken: 'old-refresh', expiresAt: new Date().toISOString() }
    await bank.saveTokens(env.DB, connection, await cipher.encrypt(expiring, connection))
    requests.length = 0
    await sync()
    expect(requests[0]!.body).toContain('refresh_token=old-refresh')
    const kept = await cipher.decrypt<Tokens>((await bank.connectionTokens(env.DB, connection))!, connection)
    expect(kept.refreshToken).not.toBe('old-refresh')
    provider.expiresIn = 3600
  })

  it('carries on when one account fails, and reveals nothing the bank said', async () => {
    provider.failing = new Set(['bank-b'])
    const run = await sync()
    expect(run).toMatchObject({ status: 'partial', error: 'Rainy day: Fetching transactions failed (500)' })
    provider.failing = new Set(['bank-a', 'bank-b'])
    expect((await sync()).status).toBe('error')
    provider.failing = new Set()
  })

  it('will not start while a run is going, but clears one that died', async () => {
    const first = await bank.startRun(env.DB)
    expect(first).not.toBeNull()
    expect(await bank.startRun(env.DB)).toBeNull()
    expect((await call('POST', '/sync', {})).status).toBe(422)
    await env.DB.prepare('update sync_runs set started_at = ? where id = ?').bind('2020-01-01T00:00:00.000Z', first).run()
    const response = await call('POST', '/sync', {})
    expect(response.status).toBe(202)
    expect(started).toHaveLength(1)
  })

  it('limits how often a person can ask', async () => {
    await env.DB.prepare("update sync_runs set status = 'success' where status = 'running'").run()
    for (let i = 0; i < bank.MAX_RUNS_PER_HOUR; i++) {
      await env.DB.prepare("insert into sync_runs (id, started_at, status) values (?, ?, 'success')").bind(`r${i}`, new Date().toISOString()).run()
    }
    expect(await (await call('POST', '/sync', {})).json()).toEqual({ error: expect.stringContaining('Too many') })
  })
})

describe('the daily schedule', () => {
  it('knows 06:00 in London in winter and summer', () => {
    expect([londonHour(new Date('2030-01-10T06:00:00Z')), londonHour(new Date('2030-07-10T05:00:00Z'))]).toEqual([6, 6])
    expect([londonHour(new Date('2030-01-10T05:00:00Z')), londonHour(new Date('2030-07-10T06:00:00Z'))]).toEqual([5, 7])
  })

  it('starts one sync, only at that hour', async () => {
    await env.DB.prepare("update sync_runs set status = 'success' where status = 'running'").run()
    started.length = 0
    for (const time of ['2030-07-10T05:00:00Z', '2030-07-10T06:00:00Z']) await scheduledSync(bindings(), new Date(time))
    expect(started).toHaveLength(1)
  })

  it('does nothing without a connected bank', async () => {
    await env.DB.prepare('update bank_accounts set connection_id = null').run()
    started.length = 0
    await scheduledSync(bindings(), new Date('2030-07-10T05:00:00Z'))
    expect(started).toHaveLength(0)
  })
})

describe('the Workflow', () => {
  it('runs every step and records the result', async () => {
    await env.DB.prepare("update sync_runs set status = 'success' where status = 'running'").run()
    await env.DB.prepare('update bank_accounts set connection_id = null').run()
    const runId = (await bank.startRun(env.DB))!
    await using instance = await introspectWorkflowInstance(env.BANK_SYNC, runId)
    await env.BANK_SYNC.create({ id: runId, params: { runId } })
    await expect(instance.waitForStatus('complete')).resolves.not.toThrow()
    expect(await bank.latestRun(env.DB)).toMatchObject({ id: runId, status: 'success', added: 0 })
  })
})

describe('reading the bank’s records', () => {
  it('prefers the bank’s merchant name, and otherwise tidies the description', () => {
    expect(merchantName({ merchant_name: ' Cafe ' })).toBe('CAFE')
    expect(merchantName({ description: 'Faster Payments to J Smith REF 99X' })).toBe('J SMITH')
  })

  it('drops records that cannot be kept, and marks transfers by their wording', () => {
    expect(fromProvider({ transaction_id: 'a', amount: 1 })).toBeNull()
    expect(fromProvider({ transaction_id: 'a', amount: 0.1 + 0.2, timestamp: '2030-01-01T00:00:00Z', description: 'Internal move' }))
      .toMatchObject({ amountPence: 30, isInternalTransfer: true })
  })

  it('matches equal and opposite amounts across accounts within a day', () => {
    const row = (id: string, accountId: string, amountPence: number, day: number) => ({ id, accountId, amountPence, bookingDate: `2030-01-0${day}` })
    expect(matchedTransfers([row('a', '1', -100, 1), row('b', '2', 100, 2)]).sort()).toEqual(['a', 'b'])
    expect(matchedTransfers([row('a', '1', -100, 1), row('b', '2', 100, 3)])).toEqual([])
    expect(matchedTransfers([row('a', '1', -100, 1), row('b', '1', 100, 1)])).toEqual([])
    expect(matchedTransfers([row('a', '1', 0, 1), row('b', '2', 0, 1)])).toEqual([])
  })
})
