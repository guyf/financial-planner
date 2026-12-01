import type { EventChanges, NewEvent, SaveStatements } from '../../shared/api.ts'

const now = () => new Date().toISOString()
const changed = (result: D1Result) => result.meta.changes > 0

export async function setBudget(db: D1Database, typeCode: string, pence: number) {
  return changed(
    await db
      .prepare('update category_types set monthly_budget_pence = ? where code = ? and budgeted = 1')
      .bind(pence, typeCode)
      .run(),
  )
}

/** Tax typed in for a year, held as the household total. */
export async function setEnteredTax(db: D1Database, taxYear: string, pence: number) {
  await db
    .prepare(
      `insert into investment_tax_entries
         (id, tax_year, person, cgt_paid_pence, income_tax_paid_pence, created_at, updated_at)
       values (?1, ?2, 'Total', ?3, 0, ?4, ?4)
       on conflict (tax_year, person) do update
         set cgt_paid_pence = ?3, income_tax_paid_pence = 0, updated_at = ?4`,
    )
    .bind(crypto.randomUUID(), taxYear, pence, now())
    .run()
}

export async function setSetting(db: D1Database, key: string, value: unknown) {
  await db
    .prepare(
      `insert into settings (key, value, updated_at) values (?1, ?2, ?3)
       on conflict (key) do update set value = ?2, updated_at = ?3`,
    )
    .bind(key, JSON.stringify(value), now())
    .run()
}

/** A link to a category that does not exist is dropped rather than failing the save. */
const KNOWN_CATEGORY = '(select id from categories where id = ?)'

export async function addEvent(db: D1Database, event: NewEvent): Promise<string> {
  const id = crypto.randomUUID()
  await db
    .prepare(
      `insert into planning_events (id, year, description, amount_pence, category_id, created_at)
       values (?, ?, ?, ?, ${KNOWN_CATEGORY}, ?)`,
    )
    .bind(id, event.year, event.description, event.amountPence, event.categoryId, now())
    .run()
  return id
}

export async function changeEvent(db: D1Database, id: string, changes: EventChanges) {
  const sets: string[] = []
  const values: (string | number | null)[] = []
  if (changes.amountPence !== undefined) {
    sets.push('amount_pence = ?')
    values.push(changes.amountPence)
  }
  if (changes.categoryId !== undefined) {
    sets.push(`category_id = ${KNOWN_CATEGORY}`)
    values.push(changes.categoryId)
  }
  if (!sets.length) return (await db.prepare('select 1 from planning_events where id = ?').bind(id).first()) !== null
  return changed(await db.prepare(`update planning_events set ${sets.join(', ')} where id = ?`).bind(...values, id).run())
}

export async function deleteEvent(db: D1Database, id: string) {
  return changed(await db.prepare('delete from planning_events where id = ?').bind(id).run())
}

const toPence = (pounds: number) => Math.round(pounds * 100)

/** Saves statements all together or not at all. A quarter already held is left as it is. */
export async function saveStatements(db: D1Database, { accounts, statements }: SaveStatements) {
  const created = now()
  const addAccounts = accounts.map((a) =>
    db
      .prepare(
        `insert into investment_accounts (id, name, manager, wrapper, sort_order)
         values (?, ?, ?, ?, (select coalesce(max(sort_order), 0) + 1 from investment_accounts))
         on conflict (id) do nothing`,
      )
      .bind(a.id, a.name, a.manager, a.wrapper),
  )
  const addStatements = statements.map((s) =>
    db
      .prepare(
        `insert into investment_snapshots
           (id, account_id, quarter_end, opening_value_pence, closing_value_pence, net_contributions_pence,
            realised_gains_pence, unrealised_gains_pence, income_received_pence, fees_pence, twr_pct, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (account_id, quarter_end) do nothing`,
      )
      .bind(
        crypto.randomUUID(), s.accountId, s.quarterEnd, toPence(s.openingValue), toPence(s.closingValue),
        toPence(s.netContributions), toPence(s.realisedGains), toPence(s.unrealisedGains),
        toPence(s.incomeReceived), toPence(s.fees), s.twrPct, created,
      ),
  )
  const results = await db.batch([...addAccounts, ...addStatements])
  const inserted = results.slice(addAccounts.length).filter(changed).length
  return { inserted, alreadyHeld: statements.length - inserted }
}
