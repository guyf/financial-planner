// Reads and writes for the expenditure page and categorisation.
import type { SplitInput, TransactionView } from '../../shared/api.ts'
import type { CategoryOption, Decision, Example, MerchantMemory, PendingTransaction, Rule, Shipment } from '../core/categorise/types.ts'
import type { ImportedShipment } from '../core/categorise/amazonCsv.ts'

const now = () => new Date().toISOString()
async function all<T>(statement: D1PreparedStatement): Promise<T[]> {
  return (await statement.all<T>()).results
}

export async function accounts(db: D1Database) {
  return all<{ label: string; name: string; openingBalancePence: number | null }>(
    db.prepare('select label, display_name as name, opening_balance_pence as openingBalancePence from bank_accounts order by created_at, label'),
  )
}

export async function categories(db: D1Database) {
  const rows = await all<CategoryOption & { excludeFromTotals: number }>(
    db.prepare(
      `select c.id, c.type_code as typeCode, t.label as typeLabel, c.label, c.role, c.exclude_from_totals as excludeFromTotals
       from categories c join category_types t on t.code = c.type_code order by t.sort_order, c.sort_order, c.label`,
    ),
  )
  return rows.map((r) => ({ ...r, excludeFromTotals: r.excludeFromTotals === 1 }))
}

// ── Transactions ───────────────────────────────────────────────────────────────

export const MAX_ROWS = 2_000

export interface Filter {
  month?: string
  account?: string
  category?: string
  search?: string
  review?: boolean
}

type Stored = Omit<TransactionView, 'balancePence' | 'suggestions' | 'categoryConfirmed' | 'needsReview' | 'isInternalTransfer' | 'isSplitParent'> & {
  suggestions: string | null
  categoryConfirmed: number
  needsReview: number
  isInternalTransfer: number
  isSplitParent: number
}

export async function listTransactions(db: D1Database, filter: Filter) {
  const where: string[] = []
  const values: string[] = []
  if (filter.month) {
    where.push('t.booking_date between ? and ?')
    values.push(`${filter.month}-01`, `${filter.month}-31`)
  }
  if (filter.account) {
    where.push('a.label = ?')
    values.push(filter.account)
  }
  if (filter.category) {
    where.push('t.category_id = ?')
    values.push(filter.category)
  }
  if (filter.search) {
    // The wildcard characters in what was typed are matched as themselves.
    where.push("(t.merchant_name like ? escape '\\' or t.remittance_info like ? escape '\\')")
    const pattern = `%${filter.search.replace(/[\\%_]/g, '\\$&')}%`
    values.push(pattern, pattern)
  }
  if (filter.review) where.push('t.needs_review = 1')
  const rows = await all<Stored>(
    db
      .prepare(
        `select t.id, a.label as accountLabel, t.booking_date as bookingDate, t.amount_pence as amountPence,
                t.merchant_name as merchantName, t.remittance_info as remittanceInfo, t.category_id as categoryId,
                t.category_confirmed as categoryConfirmed, t.needs_review as needsReview,
                t.llm_suggestions as suggestions, t.is_internal_transfer as isInternalTransfer,
                t.is_split_parent as isSplitParent, t.split_from_id as splitFromId
         from transactions t join bank_accounts a on a.id = t.account_id
         ${where.length ? `where ${where.join(' and ')}` : ''}
         order by t.booking_date desc, t.booking_datetime desc nulls last, t.id desc
         limit ${MAX_ROWS + 1}`,
      )
      .bind(...values),
  )
  return rows.map((r) => ({
    ...r,
    categoryConfirmed: r.categoryConfirmed === 1,
    needsReview: r.needsReview === 1,
    isInternalTransfer: r.isInternalTransfer === 1,
    isSplitParent: r.isSplitParent === 1,
    // Suggestions saved by the old app use different field names.
    suggestions: (JSON.parse(r.suggestions ?? '[]') as Record<string, string>[]).map((s) => ({
      categoryId: s.categoryId ?? s.category_id ?? '',
      label: s.label ?? '',
      typeCode: s.typeCode ?? s.account_type ?? '',
    })),
  }))
}

const CONFIRM = `update transactions set category_id = ?1, category_confirmed = 1, needs_review = 0,
  llm_suggestions = null, updated_at = ?2`

/**
 * Records a person's choice of category. Changing an earlier choice also moves
 * other unconfirmed transactions from the same merchant, and either way the
 * merchant is remembered and the choice kept as an example. All or nothing.
 */
export async function confirmCategory(db: D1Database, id: string, categoryId: string): Promise<{ alsoChanged: number } | null> {
  const tx = await db
    .prepare('select merchant_name as merchant, category_id as previous from transactions where id = ?')
    .bind(id)
    .first<{ merchant: string | null; previous: string | null }>()
  if (!tx || !(await db.prepare('select 1 from categories where id = ?').bind(categoryId).first())) return null

  const changed = Boolean(tx.previous && tx.previous !== categoryId)
  const at = now()
  const statements = [db.prepare(`${CONFIRM} where id = ?3`).bind(categoryId, at, id)]
  if (changed && tx.merchant) {
    statements.push(
      db
        .prepare(`${CONFIRM} where merchant_name = ?3 and category_id = ?4 and category_confirmed = 0 and id <> ?5`)
        .bind(categoryId, at, tx.merchant, tx.previous, id),
    )
  }
  if (tx.merchant) statements.push(rememberMerchant(db, tx.merchant, categoryId, 1, 'user'))
  statements.push(
    db
      .prepare(
        `insert into category_examples (id, merchant_name, amount_range, category_id, source, created_at)
         select ?1, coalesce(merchant_name, '(unknown)'), case when abs(amount_pence) < 2000 then '<20' else '>=20' end,
                ?2, ?3, ?4 from transactions where id = ?5`,
      )
      .bind(crypto.randomUUID(), categoryId, changed ? 'user_override' : 'user_confirm', at, id),
  )
  const results = await db.batch(statements)
  return { alsoChanged: changed && tx.merchant ? results[1]!.meta.changes : 0 }
}

/** What a person decided always wins over what the model worked out. */
function rememberMerchant(db: D1Database, merchant: string, categoryId: string, confidence: number, source: 'user' | 'llm') {
  return db
    .prepare(
      `insert into merchant_mappings (id, merchant_name, category_id, confidence, source, use_count, created_at, updated_at)
       values (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)
       on conflict (merchant_name) do update set
         category_id = case when ?5 = 'llm' and source = 'user' then category_id else ?3 end,
         confidence = case when ?5 = 'user' then 1.0 when source = 'user' then confidence else max(?4, coalesce(confidence, 0)) end,
         source = case when ?5 = 'user' then 'user' else source end,
         use_count = use_count + 1,
         updated_at = ?6`,
    )
    .bind(crypto.randomUUID(), merchant, categoryId, confidence, source, now())
}

/** Splits a transaction into parts. Returns false if it does not exist or is already split. */
export async function split(db: D1Database, id: string, parts: SplitInput['parts']): Promise<boolean> {
  const at = now()
  const inserts = parts.map((part) => {
    const partId = crypto.randomUUID()
    // Inserts nothing once the original is marked as split, so two requests cannot both succeed.
    return db
      .prepare(
        `insert into transactions
           (id, account_id, provider_tx_id, booking_date, booking_datetime, amount_pence, currency, merchant_name,
            category_id, category_confirmed, needs_review, split_from_id, raw_payload, created_at, updated_at)
         select ?1, account_id, ?2, booking_date, booking_datetime, ?3, currency, ?4, ?5, ?6, 0, id, '{}', ?7, ?7
         from transactions where id = ?8 and is_split_parent = 0`,
      )
      .bind(partId, `split_${partId}`, part.amountPence, part.description, part.categoryId, part.categoryId ? 1 : 0, at, id)
  })
  // The parts carry the review state from here on.
  const mark = db
    .prepare('update transactions set is_split_parent = 1, needs_review = 0, updated_at = ?1 where id = ?2 and is_split_parent = 0')
    .bind(at, id)
  const results = await db.batch([...inserts, mark])
  return results.at(-1)!.meta.changes > 0
}

/**
 * Deletes the parts of a split, and any parts split from those, so the original
 * counts as spending again. Returns false if it does not exist or is not split.
 * What was learned from categorising a part is kept: it is about the
 * description, not the row.
 */
export async function unsplit(db: D1Database, id: string): Promise<boolean> {
  const remove = db
    .prepare(
      `with recursive parts (id) as (
         select c.id from transactions c join transactions p on p.id = c.split_from_id
         where p.id = ?1 and p.is_split_parent = 1
         union
         select t.id from transactions t join parts on t.split_from_id = parts.id
       )
       delete from transactions where id in (select id from parts) and id <> ?1`,
    )
    .bind(id)
  // Splitting cleared the review flag. Suggestions that were never acted on show it had been set.
  const restore = db
    .prepare(
      `update transactions set is_split_parent = 0, updated_at = ?1,
         needs_review = category_confirmed = 0 and llm_suggestions is not null
       where id = ?2 and is_split_parent = 1`,
    )
    .bind(now(), id)
  const results = await db.batch([remove, restore])
  return results[1]!.meta.changes > 0
}

// ── Categories and accounts ────────────────────────────────────────────────────

export async function addCategory(db: D1Database, typeCode: string, label: string): Promise<'added' | 'exists' | 'no-type'> {
  if (!(await db.prepare('select 1 from category_types where code = ?').bind(typeCode).first())) return 'no-type'
  const result = await db
    .prepare(
      `insert into categories (id, type_code, label, sort_order, created_at)
       values (?1, ?2, ?3, (select coalesce(max(sort_order), 0) + 1 from categories where type_code = ?2), ?4)
       on conflict (type_code, label) do nothing`,
    )
    .bind(crypto.randomUUID(), typeCode, label, now())
    .run()
  return result.meta.changes ? 'added' : 'exists'
}

/** Everything that points at the category is moved to another before it goes. */
export async function deleteCategory(db: D1Database, id: string, moveToId: string) {
  const move = (table: string) => db.prepare(`update ${table} set category_id = ?1 where category_id = ?2`).bind(moveToId, id)
  await db.batch([
    ...['transactions', 'merchant_mappings', 'category_examples', 'categorisation_rules', 'planning_events'].map(move),
    db.prepare('delete from categories where id = ?').bind(id),
  ])
}

export async function setOpeningBalance(db: D1Database, label: string, pence: number) {
  const result = await db
    .prepare('update bank_accounts set opening_balance_pence = ? where label = ? and opening_balance_pence is not null')
    .bind(pence, label)
    .run()
  return result.meta.changes > 0
}

// ── Categorisation ─────────────────────────────────────────────────────────────

/** Rows still to be categorised. One that has been tried and needs a person is not tried again. */
const WAITING = `t.category_id is null and t.needs_review = 0 and t.is_internal_transfer = 0 and t.is_split_parent = 0`
const UNCATEGORISED = `(t.category_id is null or t.category_id in (select id from categories where role = 'uncategorised'))
  and t.is_internal_transfer = 0 and t.is_split_parent = 0`

const count = async (db: D1Database, sql: string, ...values: string[]) =>
  (await db.prepare(sql).bind(...values).first<number>('n')) ?? 0

export const waitingCount = (db: D1Database) => count(db, `select count(*) as n from transactions t where ${WAITING}`)
export const uncategorisedCount = (db: D1Database) => count(db, `select count(*) as n from transactions t where ${UNCATEGORISED}`)

export const waiting = (db: D1Database, limit: number) =>
  all<PendingTransaction>(
    db
      .prepare(
        `select t.id, a.label as accountLabel, a.display_name as accountName, a.type_code as accountTypeCode,
                t.booking_date as bookingDate, t.amount_pence as amountPence, t.merchant_name as merchantName,
                t.remittance_info as remittanceInfo
         from transactions t join bank_accounts a on a.id = t.account_id
         where ${WAITING} order by t.booking_date desc, t.id limit ?`,
      )
      .bind(limit),
  )

export const rules = (db: D1Database) =>
  all<Rule>(db.prepare('select match_text as matchText, category_id as categoryId from categorisation_rules order by priority, id'))

/** Up to 15 past decisions, corrections first, then the most recent. */
export async function examples(db: D1Database): Promise<Example[]> {
  const rows = await all<{ merchantName: string; categoryId: string; source: string }>(
    db.prepare(
      `select merchant_name as merchantName, category_id as categoryId, source from category_examples
       where merchant_name is not null order by source desc, created_at desc limit 15`,
    ),
  )
  return rows.map((r) => ({ merchantName: r.merchantName, categoryId: r.categoryId, corrected: r.source === 'user_override' }))
}

/** What is already known about these merchants. */
export async function memories(db: D1Database, merchants: string[]) {
  const rows = await all<MerchantMemory & { merchantName: string }>(
    db
      .prepare(
        `select merchant_name as merchantName, category_id as categoryId, confidence, source from merchant_mappings
         where merchant_name in (select value from json_each(?))`,
      )
      .bind(JSON.stringify(merchants)),
  )
  return new Map(rows.map(({ merchantName, ...memory }) => [merchantName, memory]))
}

export async function shipmentsBetween(db: D1Database, from: string, to: string): Promise<Shipment[]> {
  const rows = await all<{ shipDate: string; amountPence: number; items: string }>(
    db
      .prepare('select ship_date as shipDate, amount_pence as amountPence, items from amazon_shipments where ship_date between ? and ?')
      .bind(from, to),
  )
  return rows.map((r) => ({ ...r, items: JSON.parse(r.items) as string[] }))
}

/** Saves a decision, unless someone has categorised the row in the meantime. */
export async function applyDecision(db: D1Database, id: string, decision: Decision) {
  const statements = [
    db
      .prepare(
        `update transactions set category_id = ?, llm_confidence = ?, llm_suggestions = ?, needs_review = ?, updated_at = ?
         where id = ? and category_id is null and category_confirmed = 0`,
      )
      .bind(
        decision.categoryId, decision.confidence, decision.suggestions ? JSON.stringify(decision.suggestions) : null,
        decision.needsReview ? 1 : 0, now(), id,
      ),
  ]
  if (decision.learn && decision.categoryId) {
    statements.push(rememberMerchant(db, decision.learn.merchantName, decision.categoryId, decision.learn.confidence, 'llm'))
  }
  await db.batch(statements)
}

const lastRetry = async (db: D1Database) => {
  const value = await db.prepare("select value from settings where key = 'last_recategorise_at'").first<string>('value')
  return value ? ((JSON.parse(value) as { ts?: string }).ts ?? '') : null
}

/** Worth retrying only once there are new decisions for the model to learn from. */
export async function canRetry(db: D1Database) {
  if ((await uncategorisedCount(db)) === 0) return false
  const since = await lastRetry(db)
  // Compared as times, because older records are written in a different format.
  return (await count(db, 'select count(*) as n from category_examples where julianday(created_at) > julianday(?)', since ?? '1970-01-01')) > 0
}

/**
 * Puts uncategorised rows back in the queue: those from merchants with new
 * examples since the last retry, or all of them if none of those are waiting.
 */
export async function requeueUncategorised(db: D1Database): Promise<number> {
  const since = (await lastRetry(db)) ?? '1970-01-01'
  // A row a person has confirmed is never retried, so it must not count towards the choice either.
  const retryable = `${UNCATEGORISED} and t.category_confirmed = 0`
  const withNewExamples = (parameter: string) => `t.merchant_name in (select merchant_name from category_examples
    where julianday(created_at) > julianday(${parameter}) and merchant_name is not null)`
  const matching = await count(
    db, `select count(*) as n from transactions t where ${retryable} and ${withNewExamples('?1')}`, since,
  )
  const reset = db.prepare(
    `update transactions as t set category_id = null, needs_review = 0, llm_suggestions = null, updated_at = ?1
     where ${retryable} ${matching ? `and ${withNewExamples('?2')}` : ''}`,
  )
  const at = now()
  const [result] = await db.batch([
    matching ? reset.bind(at, since) : reset.bind(at),
    db
      .prepare(
        `insert into settings (key, value, updated_at) values ('last_recategorise_at', json_object('ts', ?1), ?1)
         on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(at),
  ])
  return result!.meta.changes
}

/** Adds shipments not already held. Sent as JSON to stay within D1's limits on values per statement. */
export async function addShipments(db: D1Database, shipments: ImportedShipment[]): Promise<number> {
  const statements = []
  for (let at = 0; at < shipments.length; at += 100) {
    const chunk = shipments.slice(at, at + 100).map((s) => ({ ...s, id: crypto.randomUUID() }))
    statements.push(
      db
        .prepare(
          `insert into amazon_shipments (id, order_id, ship_date, amount_pence, items, source, created_at)
           select value ->> 'id', value ->> 'orderId', value ->> 'shipDate', value ->> 'amountPence',
                  json(value -> 'items'), value ->> 'source', ?2
           from json_each(?1) where true
           on conflict (order_id, ship_date, amount_pence) do nothing`,
        )
        .bind(JSON.stringify(chunk), now()),
    )
  }
  if (!statements.length) return 0
  return (await db.batch(statements)).reduce((total, result) => total + result.meta.changes, 0)
}

/** Unconfirmed Amazon payments go back in the queue, so they can use the new item names. */
export async function requeueAmazon(db: D1Database): Promise<number> {
  const result = await db
    .prepare(
      `update transactions set category_id = null, needs_review = 0, llm_suggestions = null, updated_at = ?
       where (merchant_name like '%amazon%' or merchant_name like '%amzn%') and amount_pence < 0
         and category_confirmed = 0 and is_internal_transfer = 0 and is_split_parent = 0`,
    )
    .bind(now())
    .run()
  return result.meta.changes
}
