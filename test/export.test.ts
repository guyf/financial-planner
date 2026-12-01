import { describe, expect, it } from 'vitest'
import { fetchRows, parseSource, schemaDifferences, TABLES, VIEWS, type TableSpec } from '../tools/migrate-from-supabase/lib'

const source = { url: 'https://example.supabase.co', key: 'test-key' }
const spec: TableSpec = { name: 'things', orderBy: ['id'], columns: ['id'] }

/** A stand-in server holding `count` rows, which records what was asked of it. */
function server(count: number, options: { cap?: number; claim?: number } = {}) {
  const requests: { url: URL; method?: string }[] = []
  const fetcher = (async (input: string, init?: RequestInit) => {
    const url = new URL(input)
    requests.push({ url, method: init?.method })
    const offset = Number(url.searchParams.get('offset'))
    const limit = Math.min(Number(url.searchParams.get('limit')), options.cap ?? Infinity)
    const rows = Array.from({ length: count }, (_, id) => ({ id })).slice(offset, offset + limit)
    return Response.json(rows, { headers: { 'content-range': `0-0/${options.claim ?? count}` } })
  }) as typeof fetch
  return { fetcher, requests }
}

describe('fetchRows', () => {
  it('reads every page using only GET', async () => {
    const { fetcher, requests } = server(25)
    expect(await fetchRows(source, spec, fetcher, 10)).toHaveLength(25)
    expect(requests.map((r) => r.method)).toEqual(['GET', 'GET', 'GET'])
  })

  it('keeps going when the server caps pages below the size asked for', async () => {
    expect(await fetchRows(source, spec, server(25, { cap: 7 }).fetcher, 10)).toHaveLength(25)
  })

  it.each([
    ['sb_secret_example', null],
    ['legacy-key', 'Bearer legacy-key'],
  ])('sends %s the way that kind of key expects', async (key, authorization) => {
    let sent = new Headers()
    const { fetcher } = server(1)
    await fetchRows({ ...source, key }, spec, async (input, init) => {
      sent = new Headers(init?.headers)
      return fetcher(input, init)
    })
    expect([sent.get('apikey'), sent.get('authorization')]).toEqual([key, authorization])
  })

  it('fails if rows are missing', async () => {
    await expect(fetchRows(source, spec, server(5, { claim: 6 }).fetcher, 10)).rejects.toThrow('read 5 rows')
  })

  it('never asks for bank tokens', async () => {
    const { fetcher, requests } = server(1)
    await fetchRows(source, TABLES.find((t) => t.name === 'system_config')!, async (input, init) => {
      const response = await fetcher(input, init)
      return new Response(JSON.stringify([{ key: 'budgets' }]), response)
    })
    expect(requests[0]!.url.searchParams.get('key')).toBe('not.like.tl_*')
  })
})

describe('parseSource', () => {
  const env = (url: string) => `SUPABASE_URL="${url}"\nSUPABASE_SERVICE_ROLE_KEY=test-key\n`

  it('reads the address and key', () => {
    expect(parseSource(env('https://example.supabase.co/'))).toEqual(source)
  })

  it.each(['http://example.supabase.co', 'https://example.com', 'https://supabase.co.example.com'])(
    'refuses to send the key to %s',
    (url) => expect(() => parseSource(env(url))).toThrow('supabase.co'),
  )
})

describe('schemaDifferences', () => {
  it('reports unexpected tables and columns, and missing ones', async () => {
    const definitions: Record<string, { properties: Record<string, object> }> = Object.fromEntries(
      [...TABLES, ...VIEWS].map((t) => [t.name, { properties: Object.fromEntries(t.columns.map((c) => [c, {}])) }]),
    )
    definitions.surprise = { properties: { id: {} } }
    definitions.accounts!.properties.extra = {}
    delete definitions.accounts!.properties.iban
    const fetcher = (async () => Response.json({ definitions })) as typeof fetch
    expect(await schemaDifferences(source, fetcher)).toEqual([
      'surprise: exists in the database but would not be exported',
      'accounts.extra: unexpected column',
      'accounts.iban: missing column',
    ])
  })
})
