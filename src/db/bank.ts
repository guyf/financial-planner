import type { NewTransaction, TransferCandidate } from '../core/sync/transactions.ts'

const now = () => new Date().toISOString()
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
async function all<T>(statement: D1PreparedStatement): Promise<T[]> {
  return (await statement.all<T>()).results
}

// ── Sign-in ────────────────────────────────────────────────────────────────────

export async function createState(db: D1Database, minutes = 10): Promise<string> {
  const state = crypto.randomUUID()
  await db.batch([
    db.prepare('delete from oauth_states where expires_at < ?').bind(now()),
    db.prepare('insert into oauth_states (state, expires_at) values (?, ?)').bind(state, minutesAgo(-minutes)),
  ])
  return state
}

/** True once only, and only before it expires. */
export async function useStateOnce(db: D1Database, state: string): Promise<boolean> {
  const result = await db.prepare('delete from oauth_states where state = ? and expires_at >= ?').bind(state, now()).run()
  return result.meta.changes > 0
}

export async function addConnection(db: D1Database, id: string, tokens: string) {
  const at = now()
  await db
    .prepare('insert into bank_connections (id, tokens, consented_at, created_at, updated_at) values (?1, ?2, ?3, ?3, ?3)')
    .bind(id, tokens, at)
    .run()
}

export const connectionTokens = (db: D1Database, id: string) =>
  db.prepare('select tokens from bank_connections where id = ?').bind(id).first<string>('tokens')

export async function saveTokens(db: D1Database, id: string, tokens: string) {
  await db.prepare('update bank_connections set tokens = ?, updated_at = ? where id = ?').bind(tokens, now(), id).run()
}

// ── Accounts ───────────────────────────────────────────────────────────────────

export interface LinkedAccount {
  id: string
  label: string
  name: string
  providerAccountId: string | null
  iban: string | null
  connectionId: string | null
  lastSyncedAt: string | null
  consentedAt: string | null
}

export const bankAccounts = (db: D1Database) =>
  all<LinkedAccount>(
    db.prepare(
      `select a.id, a.label, a.display_name as name, a.provider_account_id as providerAccountId, a.iban,
              a.connection_id as connectionId, a.last_synced_at as lastSyncedAt, c.consented_at as consentedAt
       from bank_accounts a left join bank_connections c on c.id = a.connection_id order by a.created_at, a.label`,
    ),
  )

export interface Assignment {
  providerAccountId: string
  iban: string | null
  currency: string
  target: { label: string } | { name: string; typeCode: string | null }
}

/** Joins the bank's accounts to the app's. Connections left with no account are removed. */
export async function assignAccounts(db: D1Database, connectionId: string, assignments: Assignment[]) {
  const statements = assignments.flatMap((a) => {
    // A bank account can feed only one of the app's accounts.
    const release = db
      .prepare('update bank_accounts set provider_account_id = null, connection_id = null where provider_account_id = ?')
      .bind(a.providerAccountId)
    if ('label' in a.target) {
      return [
        release,
        db
          .prepare('update bank_accounts set provider_account_id = ?, iban = ?, currency = ?, connection_id = ? where label = ?')
          .bind(a.providerAccountId, a.iban, a.currency, connectionId, a.target.label),
      ]
    }
    const id = crypto.randomUUID()
    return [
      release,
      db
        .prepare(
          `insert into bank_accounts (id, label, display_name, type_code, provider_account_id, iban, currency, connection_id, created_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(id, `account-${id.slice(0, 8)}`, a.target.name, a.target.typeCode, a.providerAccountId, a.iban, a.currency, connectionId, now()),
    ]
  })
  await db.batch([
    ...statements,
    db.prepare(
      'delete from bank_connections where id not in (select connection_id from bank_accounts where connection_id is not null)',
    ),
  ])
}

// ── Sync ───────────────────────────────────────────────────────────────────────

/** A run still marked as running after this long is taken to have died. */
const STALE_MINUTES = 15
export const MAX_RUNS_PER_HOUR = 10

/** Starts a run unless one is already going. Done in one statement, so two cannot both start. */
export async function startRun(db: D1Database): Promise<string | null> {
  const id = crypto.randomUUID()
  const [, result] = await db.batch([
    db
      .prepare("update sync_runs set status = 'error', error_message = 'The run did not finish', finished_at = ?1 where status = 'running' and started_at < ?2")
      .bind(now(), minutesAgo(STALE_MINUTES)),
    db
      .prepare("insert into sync_runs (id, started_at, status) select ?1, ?2, 'running' where not exists (select 1 from sync_runs where status = 'running')")
      .bind(id, now()),
  ])
  return result!.meta.changes ? id : null
}

export const recentRunCount = async (db: D1Database) =>
  (await db.prepare('select count(*) as n from sync_runs where julianday(started_at) > julianday(?)').bind(minutesAgo(60)).first<number>('n')) ?? 0

export async function finishRun(
  db: D1Database,
  id: string,
  result: { status: 'success' | 'partial' | 'error'; fetched: number; added: number; error: string | null },
) {
  await db
    .prepare("update sync_runs set status = ?, transactions_fetched = ?, transactions_new = ?, error_message = ?, finished_at = ? where id = ? and status = 'running'")
    .bind(result.status, result.fetched, result.added, result.error, now(), id)
    .run()
}

export const latestRun = (db: D1Database) =>
  db
    .prepare(
      `select id, status, started_at as startedAt, finished_at as finishedAt, transactions_new as added,
              error_message as error from sync_runs order by julianday(started_at) desc limit 1`,
    )
    .first<{ id: string; status: 'running' | 'success' | 'partial' | 'error'; startedAt: string; finishedAt: string | null; added: number | null; error: string | null }>()

/** Adds the transactions not already held and returns how many that was. */
export async function addTransactions(db: D1Database, accountId: string, rows: NewTransaction[]): Promise<number> {
  const at = now()
  const statements = []
  for (let from = 0; from < rows.length; from += 50) {
    const chunk = rows.slice(from, from + 50).map((r) => ({ ...r, id: crypto.randomUUID() }))
    statements.push(
      db
        .prepare(
          `insert into transactions
             (id, account_id, provider_tx_id, booking_date, booking_datetime, amount_pence, currency, creditor_name,
              remittance_info, merchant_name, is_internal_transfer, raw_payload, created_at, updated_at)
           select value ->> 'id', ?2, value ->> 'providerTxId', value ->> 'bookingDate', value ->> 'bookingDatetime',
                  value ->> 'amountPence', value ->> 'currency', value ->> 'creditorName', value ->> 'remittanceInfo',
                  value ->> 'merchantName', value ->> 'isInternalTransfer', json(value -> 'raw'), ?3, ?3
           from json_each(?1) where true
           on conflict (account_id, provider_tx_id) do nothing`,
        )
        .bind(JSON.stringify(chunk), accountId, at),
    )
  }
  if (!statements.length) return 0
  return (await db.batch(statements)).reduce((total, r) => total + r.meta.changes, 0)
}

export async function markSynced(db: D1Database, accountId: string) {
  await db.prepare('update bank_accounts set last_synced_at = ? where id = ?').bind(now(), accountId).run()
}

/** Splits are spending a person has itemised, so they are never treated as transfers. */
export const transferCandidates = (db: D1Database, since: string) =>
  all<TransferCandidate>(
    db
      .prepare(
        `select id, account_id as accountId, booking_date as bookingDate, amount_pence as amountPence from transactions
         where booking_date >= ? and is_internal_transfer = 0 and is_split_parent = 0 and split_from_id is null`,
      )
      .bind(since),
  )

export async function markTransfers(db: D1Database, ids: string[]) {
  if (!ids.length) return
  await db
    .prepare('update transactions set is_internal_transfer = 1, needs_review = 0, updated_at = ? where id in (select value from json_each(?))')
    .bind(now(), JSON.stringify(ids))
    .run()
}
