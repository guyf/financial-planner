// Read-only access to a Supabase project's REST API. Every request is a GET.

export interface Source {
  url: string
  key: string
}

export interface TableSpec {
  name: string
  /** Columns that give every row a fixed position, so paging cannot skip or repeat rows. */
  orderBy: string[]
  columns: string[]
  /** PostgREST filters, used to leave rows on the server. */
  filters?: string[]
}

const table = (name: string, orderBy: string, columns: string, filters?: string[]): TableSpec => ({
  name,
  orderBy: orderBy.split(' '),
  columns: columns.split(' '),
  filters,
})

export const TABLES: TableSpec[] = [
  table('accounts', 'id', 'id tl_account_id label iban currency last_synced_at created_at'),
  // Bank tokens and pending sign-ins are credentials. They are never downloaded.
  table('system_config', 'key', 'key value updated_at', ['key=not.like.tl_*']),
  table('categories', 'id', 'id account_type label sort_order created_at exclude_from_totals'),
  table(
    'transactions',
    'id',
    'id account_id tl_transaction_id booking_date value_date amount currency creditor_name remittance_info ' +
      'merchant_name category_id category_confirmed llm_suggestions llm_confidence needs_review ' +
      'is_internal_transfer raw_payload created_at updated_at booking_datetime split_from_id is_split_parent',
  ),
  table('merchant_mappings', 'id', 'id merchant_name category_id confidence source use_count created_at updated_at'),
  table('category_examples', 'id', 'id merchant_name remittance_info amount_range category_id source created_at'),
  table('sync_log', 'id', 'id account_id started_at finished_at status transactions_fetched transactions_new error_message'),
  table(
    'investment_snapshots',
    'id',
    'id account_id account_name quarter_end opening_value closing_value net_contributions realised_gains ' +
      'unrealised_gains income_received fees twr_pct created_at manager',
  ),
  table('investment_tax_entries', 'id', 'id tax_year person cgt_paid income_tax_paid created_at updated_at'),
  table('financial_planning_events', 'id', 'id year description amount created_at category_id'),
  table('amazon_shipments', 'id', 'id order_id ship_date amount items source created_at'),
]

/** A view, not data to migrate. It is saved so old dashboard totals can be reproduced. */
export const VIEWS: TableSpec[] = [
  table(
    'transactions_monthly_agg',
    'month account_label category_id',
    'month account_label category_id category_label category_account_type exclude_from_totals tx_count debits credits',
  ),
]

/** Reads the two settings needed from an env file, and refuses to send the key anywhere unexpected. */
export function parseSource(envFile: string): Source {
  const read = (name: string) => {
    const line = envFile.split('\n').find((l) => l.startsWith(`${name}=`))
    const value = line?.slice(name.length + 1).trim().replace(/^(["'])(.*)\1$/, '$2')
    if (!value) throw new Error(`${name} is missing from the env file`)
    return value
  }
  const url = new URL(read('SUPABASE_URL'))
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')) {
    throw new Error('SUPABASE_URL must be an https://….supabase.co address')
  }
  return { url: url.origin, key: read('SUPABASE_SERVICE_ROLE_KEY') }
}

type Fetch = typeof fetch

/** New secret keys go in `apikey` alone. Legacy keys are JWTs and are also sent as a bearer token. */
function authHeaders(key: string): Record<string, string> {
  return key.startsWith('sb_') ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` }
}

async function get(source: Source, path: string, fetcher: Fetch, headers: Record<string, string> = {}) {
  const response = await fetcher(`${source.url}/rest/v1/${path}`, {
    method: 'GET',
    redirect: 'error',
    headers: { ...authHeaders(source.key), ...headers },
  })
  // The response body is left out of errors: it can contain row data.
  if (!response.ok) throw new Error(`GET ${path.split('?')[0]} failed with HTTP ${response.status}`)
  return response
}

export type Row = Record<string, unknown>

/** Every row of a table, checked against the server's own row count. */
export async function fetchRows(source: Source, spec: TableSpec, fetcher: Fetch = fetch, pageSize = 1000): Promise<Row[]> {
  const rows: Row[] = []
  const order = spec.orderBy.map((column) => `${column}.asc`).join(',')
  let total: number
  do {
    const query = ['select=*', `order=${order}`, `limit=${pageSize}`, `offset=${rows.length}`, ...(spec.filters ?? [])]
    const response = await get(source, `${spec.name}?${query.join('&')}`, fetcher, { Prefer: 'count=exact' })
    const count = response.headers.get('content-range')?.split('/')[1]
    total = Number(count)
    if (!count || !Number.isInteger(total)) throw new Error(`${spec.name}: the server sent no row count`)
    const page = (await response.json()) as Row[]
    if (page.length === 0) break
    rows.push(...page)
  } while (rows.length < total)

  if (rows.length !== total) throw new Error(`${spec.name}: read ${rows.length} rows but the server has ${total}`)
  const identities = new Set(rows.map((row) => JSON.stringify(spec.orderBy.map((column) => row[column]))))
  if (identities.size !== rows.length) throw new Error(`${spec.name}: a row was read twice`)
  return rows
}

/** Differences between the live database and the schema expected from the old migrations. */
export async function schemaDifferences(source: Source, fetcher: Fetch = fetch): Promise<string[]> {
  const response = await get(source, '', fetcher)
  const { definitions } = (await response.json()) as {
    definitions: Record<string, { properties?: Record<string, unknown> }>
  }
  const expected = new Map([...TABLES, ...VIEWS].map((spec) => [spec.name, spec.columns]))
  const differences: string[] = []
  for (const name of Object.keys(definitions)) {
    if (!expected.has(name)) differences.push(`${name}: exists in the database but would not be exported`)
  }
  for (const [name, columns] of expected) {
    const live = Object.keys(definitions[name]?.properties ?? {})
    if (live.length === 0) {
      differences.push(`${name}: missing from the database`)
      continue
    }
    for (const column of live) if (!columns.includes(column)) differences.push(`${name}.${column}: unexpected column`)
    for (const column of columns) if (!live.includes(column)) differences.push(`${name}.${column}: missing column`)
  }
  return differences
}
