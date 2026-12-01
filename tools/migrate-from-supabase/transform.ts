// Turns an export of the old database into rows for the new schema. No files or network.
import { z } from 'zod'
import { forecastAssumptionsSchema, householdSchema, managerNamesSchema, statementAliasesSchema } from '../../shared/settings.ts'
import type { Row } from './lib.ts'

/** What the old code held as constants. Yours is private, so keep it outside the repository. */
export const importConfigSchema = z.strictObject({
  categoryTypes: z.array(
    z.strictObject({ code: z.string(), label: z.string(), isCapital: z.boolean(), budgeted: z.boolean() }),
  ),
  bankAccounts: z.record(
    z.string(),
    z.strictObject({ displayName: z.string(), typeCode: z.string().nullable(), isCashReserve: z.boolean() }),
  ),
  /** Old system_config keys that held an account's opening balance. */
  openingBalanceKeys: z.record(z.string(), z.string()),
  /** Category labels that the app relies on. */
  categoryRoles: z.record(z.string(), z.enum(['uncategorised', 'income'])),
  /** Matches labels ending in two two-digit years, such as "Tax - 29-30". */
  taxCategoryPrefix: z.string().nullable(),
  categorisationRules: z.array(z.strictObject({ matchText: z.string(), typeCode: z.string(), categoryLabel: z.string() })),
  investmentAccounts: z.record(z.string(), z.enum(['isa', 'sipp', 'gia', 'bond', 'jisa'])),
  accountOrder: z.array(z.string()),
  managerNames: managerNamesSchema,
  statementAliases: statementAliasesSchema.optional(),
  /** Household rules in plain words, given to the model when categorising. */
  categorisationNotes: z.string().optional(),
  household: householdSchema,
  forecastAssumptions: forecastAssumptionsSchema,
})
export type ImportConfig = z.infer<typeof importConfigSchema>

export type Value = string | number | null
export type NewRow = Record<string, Value>

/** What happens to each old system_config key. A key not listed here stops the import. */
const CONFIG_KEYS: Record<string, string> = {
  budgets: 'moved to category_types.monthly_budget_pence',
  financial_planning_params: 'replaced by the forecast_assumptions and household settings',
  external_planning_model: 'moved to documents',
  last_recategorise_at: 'kept as a setting',
  gilts_metadata: 'skipped: gilt ladder is out of scope',
  gilts_prices: 'skipped: gilt ladder is out of scope',
  qualifying_bonds_metadata: 'skipped: gilt ladder is out of scope',
  qualifying_prices: 'skipped: gilt ladder is out of scope',
}

export function pence(pounds: unknown): number {
  const value = typeof pounds === 'string' ? Number(pounds) : pounds
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('An amount is not a number')
  const result = Math.round(value * 100)
  if (Math.abs(value * 100 - result) > 1e-6) throw new Error('An amount has a fraction of a penny')
  return result
}

/** One format for every point in time: 2030-01-31T09:00:00.000Z */
export function timestamp(value: unknown): string {
  const date = new Date(String(value))
  if (typeof value !== 'string' || Number.isNaN(date.getTime())) throw new Error('A timestamp cannot be read')
  return date.toISOString()
}

const optional = <T>(value: unknown, convert: (v: unknown) => T): T | null =>
  value === null || value === undefined ? null : convert(value)
const text = (value: unknown) => optional(value, String)
const real = (value: unknown) => optional(value, Number)
const flag = (value: unknown) => (value ? 1 : 0)
const json = (value: unknown) => optional(value, (v) => JSON.stringify(v))
function required(value: unknown): string {
  if (typeof value !== 'string' || value === '') throw new Error('A required value is missing')
  return value
}

export type ExportTables = Record<string, Row[]>

export function transform(source: ExportTables, config: ImportConfig, importedAt: string) {
  const rows = (name: string): Row[] => {
    const found = source[name]
    if (!found) throw new Error(`The export has no ${name} table`)
    return found
  }

  const oldSettings = new Map(rows('system_config').map((r) => [String(r.key), r.value]))
  const openingKeys = new Set(Object.values(config.openingBalanceKeys))
  const keyReport: Record<string, string> = {}
  for (const key of oldSettings.keys()) {
    const fate = openingKeys.has(key) ? 'moved to bank_accounts.opening_balance_pence' : CONFIG_KEYS[key]
    if (!fate) throw new Error(`No decision recorded for the old setting ${key}`)
    keyReport[key] = fate
  }

  const budgets = (oldSettings.get('budgets') ?? {}) as Record<string, number>
  for (const code of Object.keys(budgets)) {
    if (!config.categoryTypes.some((t) => t.code === code)) throw new Error('A budget has an unknown category type')
  }
  const categoryTypes = config.categoryTypes.map((type, index) => ({
    code: type.code, label: type.label, is_capital: flag(type.isCapital), budgeted: flag(type.budgeted),
    monthly_budget_pence: pence(budgets[type.code] ?? 0), sort_order: index,
  }))

  const bankAccounts = rows('accounts').map((a) => {
    const label = required(a.label)
    const settings = config.bankAccounts[label]
    if (!settings) throw new Error('A bank account is not described in the import config')
    const openingKey = config.openingBalanceKeys[label]
    return {
      id: required(a.id), label, display_name: settings.displayName, type_code: settings.typeCode,
      provider_account_id: text(a.tl_account_id), iban: text(a.iban), currency: required(a.currency),
      opening_balance_pence: openingKey ? optional(oldSettings.get(openingKey) ?? null, pence) : null,
      is_cash_reserve: flag(settings.isCashReserve),
      last_synced_at: optional(a.last_synced_at, timestamp), created_at: timestamp(a.created_at),
    }
  })

  const categories = rows('categories').map((c) => {
    const label = required(c.label)
    const years = config.taxCategoryPrefix && label.startsWith(config.taxCategoryPrefix)
      ? /(\d{2})-(\d{2})$/.exec(label)
      : null
    return {
      id: required(c.id), type_code: required(c.account_type), label, sort_order: Number(c.sort_order ?? 0),
      exclude_from_totals: flag(c.exclude_from_totals), role: config.categoryRoles[label] ?? null,
      tax_year: years ? `20${years[1]}/${years[2]}` : null, created_at: timestamp(c.created_at),
    }
  })

  const categorisationRules = config.categorisationRules.map((rule, index) => {
    const category = categories.find((c) => c.type_code === rule.typeCode && c.label === rule.categoryLabel)
    if (!category) throw new Error('A categorisation rule points at a category that does not exist')
    return { id: `rule-${index + 1}`, match_text: rule.matchText, category_id: category.id, priority: index }
  })

  const transactions = rows('transactions')
    .map((t) => ({
      id: required(t.id), account_id: required(t.account_id), provider_tx_id: required(t.tl_transaction_id),
      booking_date: required(t.booking_date), booking_datetime: optional(t.booking_datetime, timestamp),
      value_date: text(t.value_date), amount_pence: pence(t.amount), currency: required(t.currency),
      creditor_name: text(t.creditor_name), remittance_info: text(t.remittance_info),
      merchant_name: text(t.merchant_name), category_id: text(t.category_id),
      category_confirmed: flag(t.category_confirmed), llm_suggestions: json(t.llm_suggestions),
      llm_confidence: real(t.llm_confidence), needs_review: flag(t.needs_review),
      is_internal_transfer: flag(t.is_internal_transfer), is_split_parent: flag(t.is_split_parent),
      split_from_id: text(t.split_from_id), raw_payload: required(json(t.raw_payload)),
      created_at: timestamp(t.created_at), updated_at: timestamp(t.updated_at),
    }))

  // A split part can only be inserted after the row it came from.
  const byId = new Map(transactions.map((t) => [t.id, t]))
  const depth = (t: (typeof transactions)[number]): number => {
    let count = 0
    for (let parent = t.split_from_id; parent; parent = byId.get(parent)?.split_from_id ?? null) {
      if (++count > transactions.length) throw new Error('Split transactions refer to each other in a loop')
    }
    return count
  }
  const orderedTransactions = transactions
    .map((t) => ({ t, depth: depth(t) }))
    .sort((a, b) => a.depth - b.depth)
    .map(({ t }) => t)

  const merchantMappings = rows('merchant_mappings').map((m) => ({
    id: required(m.id), merchant_name: required(m.merchant_name), category_id: required(m.category_id),
    confidence: real(m.confidence), source: required(m.source), use_count: Number(m.use_count ?? 0),
    created_at: timestamp(m.created_at), updated_at: timestamp(m.updated_at),
  }))

  const categoryExamples = rows('category_examples').map((e) => ({
    id: required(e.id), merchant_name: text(e.merchant_name), remittance_info: text(e.remittance_info),
    amount_range: text(e.amount_range), category_id: required(e.category_id), source: required(e.source),
    created_at: timestamp(e.created_at),
  }))

  const amazonShipments = rows('amazon_shipments').map((s) => ({
    id: required(s.id), order_id: required(s.order_id), ship_date: required(s.ship_date),
    amount_pence: pence(s.amount), items: required(json(s.items)), source: text(s.source),
    created_at: timestamp(s.created_at),
  }))

  const syncRuns = rows('sync_log').map((r) => ({
    id: required(r.id), account_id: text(r.account_id), started_at: timestamp(r.started_at),
    finished_at: optional(r.finished_at, timestamp), status: required(r.status),
    transactions_fetched: real(r.transactions_fetched), transactions_new: real(r.transactions_new),
    error_message: text(r.error_message),
  }))

  // Each investment account takes its name and manager from its latest statement.
  const latest = new Map<string, Row>()
  for (const s of rows('investment_snapshots')) {
    const current = latest.get(String(s.account_id))
    if (!current || String(s.quarter_end) > String(current.quarter_end)) latest.set(String(s.account_id), s)
  }
  const investmentAccounts = [...latest].map(([id, s]) => {
    const wrapper = config.investmentAccounts[id]
    if (!wrapper) throw new Error('An investment account has no wrapper in the import config')
    const position = config.accountOrder.indexOf(id)
    return {
      id, name: required(s.account_name), manager: required(s.manager), wrapper,
      sort_order: position === -1 ? config.accountOrder.length : position,
    }
  })

  const investmentSnapshots = rows('investment_snapshots').map((s) => ({
    id: required(s.id), account_id: required(s.account_id), quarter_end: required(s.quarter_end),
    opening_value_pence: pence(s.opening_value), closing_value_pence: pence(s.closing_value),
    net_contributions_pence: pence(s.net_contributions), realised_gains_pence: pence(s.realised_gains),
    unrealised_gains_pence: pence(s.unrealised_gains), income_received_pence: pence(s.income_received),
    fees_pence: pence(s.fees), twr_pct: Number(s.twr_pct), created_at: timestamp(s.created_at),
  }))

  const taxEntries = rows('investment_tax_entries').map((e) => ({
    id: required(e.id), tax_year: required(e.tax_year), person: required(e.person),
    cgt_paid_pence: pence(e.cgt_paid), income_tax_paid_pence: pence(e.income_tax_paid),
    created_at: timestamp(e.created_at), updated_at: timestamp(e.updated_at),
  }))

  const planningEvents = rows('financial_planning_events').map((e) => ({
    id: required(e.id), year: Number(e.year), description: String(e.description), amount_pence: pence(e.amount),
    category_id: text(e.category_id), created_at: timestamp(e.created_at),
  }))

  const setting = (key: string, value: unknown) => ({ key, value: JSON.stringify(value), updated_at: importedAt })
  const settings = [
    setting('household', config.household),
    setting('forecast_assumptions', config.forecastAssumptions),
    setting('investment_managers', config.managerNames),
    ...(config.categorisationNotes ? [setting('categorisation_notes', config.categorisationNotes)] : []),
    ...(config.statementAliases ? [setting('statement_aliases', config.statementAliases)] : []),
    ...(oldSettings.has('last_recategorise_at')
      ? [setting('last_recategorise_at', oldSettings.get('last_recategorise_at'))]
      : []),
  ]

  const planningDocument = oldSettings.get('external_planning_model')
  const documents = typeof planningDocument === 'string'
    ? [{ name: 'planning_report', content: planningDocument, updated_at: importedAt }]
    : []

  /** In an order that satisfies every foreign key. */
  const tables: [string, NewRow[]][] = [
    ['category_types', categoryTypes],
    ['categories', categories],
    ['bank_accounts', bankAccounts],
    ['transactions', orderedTransactions],
    ['categorisation_rules', categorisationRules],
    ['merchant_mappings', merchantMappings],
    ['category_examples', categoryExamples],
    ['amazon_shipments', amazonShipments],
    ['sync_runs', syncRuns],
    ['investment_accounts', investmentAccounts],
    ['investment_snapshots', investmentSnapshots],
    ['investment_tax_entries', taxEntries],
    ['planning_events', planningEvents],
    ['settings', settings],
    ['documents', documents],
  ]
  return { tables, keyReport }
}
