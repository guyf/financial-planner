// An invented export from the old database, and the settings to import it with.
import type { ExportTables, ImportConfig } from '../../tools/migrate-from-supabase/transform'

export const at = '2030-01-05T09:30:00.123456+00:00'
const times = { created_at: at, updated_at: at }
// Long enough to need several statements, with characters that must survive quoting.
export const report = "It's a report; with 'quotes' and 🌍.\n".repeat(6_000)

const transaction = (id: string, amount: number, changes: Record<string, unknown> = {}) => ({
  id, account_id: 'acc', tl_transaction_id: `p-${id}`, booking_date: '2030-01-10', value_date: null, amount,
  currency: 'GBP', creditor_name: null, remittance_info: "O'Brien; drop table", merchant_name: 'Shop', category_id: 'food',
  category_confirmed: false, llm_suggestions: [{ label: 'Food' }], llm_confidence: 0.912, needs_review: false,
  is_internal_transfer: false, raw_payload: { b: 1, a: ['x'] }, ...times, booking_datetime: at,
  split_from_id: null, is_split_parent: false, ...changes,
})

export const source: ExportTables = {
  accounts: [{ id: 'acc', tl_account_id: 'ext-1', label: 'everyday', iban: null, currency: 'GBP', last_synced_at: at, created_at: at }],
  system_config: [
    { key: 'budgets', value: { LIVE: 1000.5 } },
    { key: 'everyday_opening', value: 250.25 },
    { key: 'external_planning_model', value: report },
    { key: 'gilts_prices', value: '{}' },
  ],
  categories: [
    { id: 'food', account_type: 'LIVE', label: 'Food', sort_order: 1, created_at: at, exclude_from_totals: false },
    { id: 'tax', account_type: 'LIVE', label: 'Tax - paid 29-30', sort_order: 2, created_at: at, exclude_from_totals: false },
    { id: 'other', account_type: 'LIVE', label: 'Other', sort_order: 3, created_at: at, exclude_from_totals: false },
  ],
  // A part is listed before the row it was split from.
  transactions: [
    transaction('part', -60.1, { split_from_id: 'whole', category_id: 'tax' }),
    transaction('whole', -100.3, { is_split_parent: true }),
    transaction('refund', 5.05),
  ],
  merchant_mappings: [{ id: 'm', merchant_name: 'Shop', category_id: 'food', confidence: 0.95, source: 'user', use_count: 2, ...times }],
  category_examples: [{ id: 'e', merchant_name: 'Shop', remittance_info: null, amount_range: 'any', category_id: 'food', source: 'user_confirm', created_at: at }],
  sync_log: [{ id: 's', account_id: null, started_at: at, finished_at: null, status: 'success', transactions_fetched: 3, transactions_new: 0, error_message: null }],
  investment_snapshots: [
    {
      id: 'q1', account_id: 'inv-1', account_name: 'Example ISA', quarter_end: '2030-03-31', opening_value: 1000.01,
      closing_value: 1100.99, net_contributions: 0, realised_gains: 40, unrealised_gains: 60.98, income_received: 0.5,
      fees: 1.25, twr_pct: 10.1234, created_at: at, manager: 'Example',
    },
  ],
  investment_tax_entries: [{ id: 'x', tax_year: '2029/30', person: 'Total', cgt_paid: 12.5, income_tax_paid: 0, ...times }],
  financial_planning_events: [{ id: 'ev', year: 2031, description: 'Roof', amount: -20000, created_at: at, category_id: null }],
  amazon_shipments: [{ id: 'z', order_id: 'o', ship_date: '2030-01-01', amount: 9.99, items: ['Book'], source: 'csv', created_at: at }],
  transactions_monthly_agg: [
    { month: '2030-01', account_label: 'everyday', category_id: 'food', tx_count: 1, debits: 0, credits: 5.05 },
    { month: '2030-01', account_label: 'everyday', category_id: 'tax', tx_count: 1, debits: 60.1, credits: 0 },
  ],
}

export const config: ImportConfig = {
  categoryTypes: [{ code: 'LIVE', label: 'Living', isCapital: false, budgeted: true }],
  bankAccounts: { everyday: { displayName: 'Everyday', typeCode: 'LIVE', isCashReserve: true } },
  openingBalanceKeys: { everyday: 'everyday_opening' },
  categoryRoles: { Other: 'uncategorised' },
  taxCategoryPrefix: 'Tax - ',
  categorisationRules: [{ matchText: 'EXAMPLE BANK', typeCode: 'LIVE', categoryLabel: 'Other' }],
  investmentAccounts: { 'inv-1': 'isa' },
  accountOrder: ['inv-1'],
  managerNames: { Example: 'Example Wealth' },
  household: {
    pensions: [{ kind: 'state', startYear: 2050, annualAmount: 10_000 }],
    rules: {
      isaTransferAnnual: 20_000, jisaAnnualPerChild: 9_000, jisaLastFundingYears: [], jisaDraw: null,
      lumpSumFraction: 0.25, lumpSumCap: 268_275, lumpSumTriggerValue: 1_000_000,
    },
  },
  forecastAssumptions: {
    years: 30, returnRate: 4, taxRate: 20, cgtAllowance: 6_000, incomeTaxAllowance: 25_000,
    bondAnnualAllowance: 50_000, inflationLookbackYears: 10, statePensionUprating: 0.5,
  },
}
