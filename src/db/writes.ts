import type { EventChanges, NewEvent } from '../../shared/api.ts'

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
