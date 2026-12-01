// Reads rows from D1 in the shapes the core calculations take.
import { forecastAssumptionsSchema, householdSchema, incomeSchema, managerNamesSchema, statementAliasesSchema } from '../../shared/settings.ts'
import type { InvestmentWrapper } from '../core/forecast/portfolio.ts'
import type { Snapshot } from '../core/investments/snapshot.ts'
import type { CategoryType, MonthlyRow, Transaction } from '../core/spend/types.ts'

async function all<T>(db: D1Database, sql: string): Promise<T[]> {
  return (await db.prepare(sql).all<T>()).results
}

export async function monthlyRows(db: D1Database): Promise<MonthlyRow[]> {
  const rows = await all<Omit<MonthlyRow, 'excludeFromTotals'> & { excludeFromTotals: number }>(
    db,
    `select month, account_label as accountLabel, category_id as categoryId, category_label as categoryLabel,
            category_type as categoryType, exclude_from_totals as excludeFromTotals,
            debits_pence as debitsPence, credits_pence as creditsPence
     from transactions_monthly order by month, account_label, category_id`,
  )
  return rows.map((row) => ({ ...row, excludeFromTotals: row.excludeFromTotals === 1 }))
}

type FlagKeys = 'isInternalTransfer' | 'isSplitParent'

/** Every transaction. Fine at household scale; narrow it if a page only needs some. */
export async function transactions(db: D1Database): Promise<Transaction[]> {
  const rows = await all<Omit<Transaction, FlagKeys> & Record<FlagKeys, number>>(
    db,
    `select t.id, a.label as accountLabel, t.category_id as categoryId, t.booking_date as bookingDate,
            t.amount_pence as amountPence, t.is_internal_transfer as isInternalTransfer,
            t.is_split_parent as isSplitParent, t.split_from_id as splitFromId
     from transactions t join bank_accounts a on a.id = t.account_id order by t.id`,
  )
  return rows.map((row) => ({
    ...row,
    isInternalTransfer: row.isInternalTransfer === 1,
    isSplitParent: row.isSplitParent === 1,
  }))
}

export async function categoryTypes(db: D1Database) {
  const rows = await all<{ code: string; label: string; isCapital: number; budgeted: number; monthlyBudgetPence: number }>(
    db,
    `select code, label, is_capital as isCapital, budgeted, monthly_budget_pence as monthlyBudgetPence
     from category_types order by sort_order, code`,
  )
  const types: (CategoryType & { label: string })[] = rows.map((r) => ({
    code: r.code, label: r.label, isCapital: r.isCapital === 1, budgeted: r.budgeted === 1,
  }))
  const budgetsPence = Object.fromEntries(rows.map((r) => [r.code, r.monthlyBudgetPence]))
  return { types, budgetsPence }
}

export async function taxYearByCategory(db: D1Database): Promise<Map<string, string>> {
  const rows = await all<{ id: string; taxYear: string }>(
    db, 'select id, tax_year as taxYear from categories where tax_year is not null',
  )
  return new Map(rows.map((r) => [r.id, r.taxYear]))
}

export async function cashReserveOpeningPence(db: D1Database) {
  return all<{ label: string; openingBalancePence: number }>(
    db,
    `select label, coalesce(opening_balance_pence, 0) as openingBalancePence
     from bank_accounts where is_cash_reserve = 1 order by label`,
  )
}

/** Investment statements in pounds, which is what the investment and forecast calculations use. */
export async function snapshots(db: D1Database): Promise<Snapshot[]> {
  return all<Snapshot>(
    db,
    `select s.account_id as accountId, a.name as accountName, a.manager, s.quarter_end as quarterEnd,
            s.opening_value_pence / 100.0 as openingValue, s.closing_value_pence / 100.0 as closingValue,
            s.net_contributions_pence / 100.0 as netContributions,
            s.realised_gains_pence / 100.0 as realisedGains, s.unrealised_gains_pence / 100.0 as unrealisedGains,
            s.income_received_pence / 100.0 as incomeReceived, s.twr_pct as twrPct
     from investment_snapshots s join investment_accounts a on a.id = s.account_id
     order by s.account_id, s.quarter_end`,
  )
}

export async function investmentAccounts(db: D1Database) {
  const rows = await all<{ id: string; wrapper: InvestmentWrapper | null }>(
    db, 'select id, wrapper from investment_accounts order by sort_order, manager, id',
  )
  return {
    order: rows.map((r) => r.id),
    wrapperOf: new Map(rows.flatMap((r) => (r.wrapper ? [[r.id, r.wrapper] as const] : []))),
  }
}

export async function planningEvents(db: D1Database) {
  return all<{ id: string; year: number; description: string; amountPence: number; categoryId: string | null }>(
    db,
    `select id, year, description, amount_pence as amountPence, category_id as categoryId
     from planning_events order by year, description`,
  )
}

/** A setting's value, or null if it has not been set. */
async function setting(db: D1Database, key: string): Promise<unknown> {
  const value = await db.prepare('select value from settings where key = ?').bind(key).first<string>('value')
  return value === null ? null : JSON.parse(value)
}

export async function household(db: D1Database) {
  const value = await setting(db, 'household')
  return value === null ? null : householdSchema.parse(value)
}

export async function income(db: D1Database) {
  const value = await setting(db, 'income')
  return value === null ? null : incomeSchema.parse(value)
}

export async function forecastAssumptions(db: D1Database) {
  const value = await setting(db, 'forecast_assumptions')
  return value === null ? null : forecastAssumptionsSchema.parse(value)
}

/** Tax typed in by hand, as a household total per tax year. */
export async function enteredTax(db: D1Database) {
  return all<{ taxYear: string; amountPence: number }>(
    db,
    `select tax_year as taxYear, cgt_paid_pence + income_tax_paid_pence as amountPence
     from investment_tax_entries where person = 'Total' order by tax_year`,
  )
}

export async function statementAliases(db: D1Database) {
  const value = await setting(db, 'statement_aliases')
  return value === null ? {} : statementAliasesSchema.parse(value)
}

export async function accountNames(db: D1Database): Promise<Map<string, string>> {
  const rows = await all<{ id: string; name: string }>(db, 'select id, name from investment_accounts')
  return new Map(rows.map((r) => [r.id, r.name]))
}

export async function statementKeys(db: D1Database): Promise<Set<string>> {
  const rows = await all<{ key: string }>(db, "select account_id || '|' || quarter_end as key from investment_snapshots")
  return new Set(rows.map((r) => r.key))
}

/** The household's own categorisation rules, written for the model. */
export async function categorisationNotes(db: D1Database): Promise<string> {
  const value = await setting(db, 'categorisation_notes')
  return typeof value === 'string' ? value : ''
}

export async function modelName(db: D1Database): Promise<string | null> {
  const value = await setting(db, 'llm_model')
  return typeof value === 'string' && value ? value : null
}

export async function managerNames(db: D1Database): Promise<Record<string, string>> {
  const value = await setting(db, 'investment_managers')
  return value === null ? {} : managerNamesSchema.parse(value)
}

export async function capitalCategories(db: D1Database) {
  return all<{ id: string; label: string }>(
    db,
    `select c.id, c.label from categories c join category_types t on t.code = c.type_code
     where t.is_capital = 1 order by c.sort_order, c.label`,
  )
}
