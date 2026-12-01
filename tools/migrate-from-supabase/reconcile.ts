// Compares the old export with the new database, working from the old figures
// directly instead of reusing the transform.
import type { ExportTables } from './transform.ts'

/** New table to the old table it came from, with each money column's old and new names. */
const COPIED: [string, string, Record<string, string>][] = [
  ['categories', 'categories', {}],
  ['bank_accounts', 'accounts', {}],
  ['transactions', 'transactions', { amount: 'amount_pence' }],
  ['merchant_mappings', 'merchant_mappings', {}],
  ['category_examples', 'category_examples', {}],
  ['amazon_shipments', 'amazon_shipments', { amount: 'amount_pence' }],
  ['sync_runs', 'sync_log', {}],
  [
    'investment_snapshots',
    'investment_snapshots',
    Object.fromEntries(
      ['opening_value', 'closing_value', 'net_contributions', 'realised_gains', 'unrealised_gains', 'income_received', 'fees']
        .map((c) => [c, `${c}_pence`]),
    ),
  ],
  ['investment_tax_entries', 'investment_tax_entries', { cgt_paid: 'cgt_paid_pence', income_tax_paid: 'income_tax_paid_pence' }],
  ['planning_events', 'financial_planning_events', { amount: 'amount_pence' }],
]

const RENAMED: Record<string, Record<string, string>> = {
  categories: { account_type: 'type_code' },
  bank_accounts: { tl_account_id: 'provider_account_id' },
  transactions: { tl_transaction_id: 'provider_tx_id' },
}

const isTime = (column: string) => column.endsWith('_at') || column === 'booking_datetime'

/** Puts an old value and its new form into the same shape, so they can be compared. */
function comparable(column: string, value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (isTime(column)) return String(Date.parse(String(value)))
  if (typeof value === 'object') return canonical(value)
  return String(value)
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  )
}

const asJson = new Set(['raw_payload', 'llm_suggestions', 'items'])

export async function reconcile(
  source: ExportTables,
  read: (sql: string) => Promise<Record<string, unknown>[]>,
): Promise<{ checked: number; problems: string[] }> {
  let checked = 0
  const problems = new Map<string, number>()
  const check = (label: string, same: boolean) => {
    checked++
    if (!same) problems.set(label, (problems.get(label) ?? 0) + 1)
  }

  for (const [newName, oldName, money] of COPIED) {
    const oldRows = source[oldName] ?? []
    const newRows = new Map((await read(`select * from ${newName}`)).map((r) => [String(r.id), r]))
    check(`${newName}: row count`, newRows.size === oldRows.length)
    for (const old of oldRows) {
      const row = newRows.get(String(old.id))
      check(`${newName}: row present`, row !== undefined)
      if (!row) continue
      for (const [column, value] of Object.entries(old)) {
        if (money[column]) {
          check(`${newName}.${money[column]}`, Number(row[money[column]]) === Math.round(Number(value) * 100))
          continue
        }
        const target = RENAMED[newName]?.[column] ?? column
        if (!(target in row)) continue // columns that moved elsewhere, such as an account name on a snapshot
        const stored = asJson.has(column) && row[target] !== null ? JSON.parse(String(row[target])) : row[target]
        check(`${newName}.${target}`, comparable(column, stored) === comparable(column, value))
      }
    }
  }

  // The monthly totals, group by group, against the old database's own view.
  const key = (r: Record<string, unknown>) => JSON.stringify([r.month, r.account_label, r.category_id])
  const monthly = new Map((await read('select * from transactions_monthly')).map((r) => [key(r), r]))
  const oldMonthly = source.transactions_monthly_agg ?? []
  check('monthly totals: group count', monthly.size === oldMonthly.length)
  for (const old of oldMonthly) {
    const row = monthly.get(key(old))
    check(
      'monthly totals: group',
      row !== undefined &&
        Number(row.tx_count) === Number(old.tx_count) &&
        Number(row.debits_pence) === Math.round(Number(old.debits ?? 0) * 100) &&
        Number(row.credits_pence) === Math.round(Number(old.credits ?? 0) * 100),
    )
  }

  const document = source.system_config?.find((r) => r.key === 'external_planning_model')?.value
  if (typeof document === 'string') {
    const [stored] = await read("select content from documents where name = 'planning_report'")
    check('planning report text', stored?.content === document)
  }

  check('foreign keys', (await read('pragma foreign_key_check')).length === 0)
  return { checked, problems: [...problems].map(([label, count]) => `${label} (${count})`) }
}

