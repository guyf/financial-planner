import { useMemo, useState } from 'react'
import { BankBar } from '../components/expenditure/BankBar.tsx'
import { Breakdown } from '../components/expenditure/Breakdown.tsx'
import { lookups, monthLabel } from '../components/expenditure/lookups.ts'
import { CategorySelect } from '../components/expenditure/CategorySelect.tsx'
import { Months } from '../components/expenditure/Months.tsx'
import { RunningBalance } from '../components/expenditure/RunningBalance.tsx'
import { SearchResults } from '../components/expenditure/Search.tsx'
import { Categories, Tools } from '../components/expenditure/Tools.tsx'
import { Tabs } from '../components/Tabs.tsx'
import { Message } from '../components/ui.tsx'
import { useExpenditure } from '../lib/api.ts'
import { useDebounced } from '../lib/useDebounced.ts'

const control = 'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm text-gray-700 focus:border-indigo-400 focus:outline-none'
const toggle = (on: boolean, onStyle: string) =>
  `rounded-lg border px-3 py-1.5 text-sm transition-colors ${on ? onStyle : 'border-gray-200 text-gray-600 hover:border-gray-300'}`

export default function ExpenditurePage() {
  const { data: raw, error } = useExpenditure()
  const data = useMemo(() => raw && lookups(raw), [raw])
  const [tab, setTab] = useState('all')
  const [typed, setTyped] = useState('')
  const [review, setReview] = useState(false)
  const [showTransfers, setShowTransfers] = useState(false)
  const [month, setMonth] = useState('')
  const [category, setCategory] = useState('')
  const search = useDebounced(typed.trim(), 300)
  if (!data) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>

  // Accounts with an opening balance get a tab showing their balance; the rest are listed by month.
  const monthly = data.accounts.filter((a) => a.openingBalancePence === null)
  const balances = data.accounts.filter((a) => a.openingBalancePence !== null)
  const tabs = [
    { value: 'all', label: 'All transactions' },
    ...monthly.map((a) => ({ value: `month:${a.label}`, label: a.name })),
    { value: 'breakdown', label: 'Category breakdown' },
    ...balances.map((a) => ({ value: `balance:${a.label}`, label: a.name })),
  ]
  const [kind, label] = tab.split(':')
  const balanceAccount = kind === 'balance' ? balances.find((a) => a.label === label) : undefined
  const listing = kind === 'all' || kind === 'month'
  const searching = listing && (search !== '' || review || category !== '')

  return (
    <div className="space-y-5">
      <div className="border-b border-gray-200">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
        {listing && (
          <>
            <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} className={control}>
              <option value="">All months</option>
              {data.months.map((m) => <option key={m.month} value={m.month}>{monthLabel(m.month)}</option>)}
            </select>
            <CategorySelect data={data} value={category} onChange={setCategory} label="Category filter" empty="All categories" className={`${control} max-w-56`} />
            <button type="button" aria-pressed={review} onClick={() => setReview((v) => !v)} className={toggle(review, 'border-amber-300 bg-amber-50 font-medium text-amber-700')}>Needs review</button>
            <button type="button" aria-pressed={showTransfers} onClick={() => setShowTransfers((v) => !v)} className={toggle(showTransfers, 'border-gray-400 bg-gray-100 font-medium text-gray-700')}>Show transfers</button>
            <input type="search" aria-label="Search transactions" placeholder="Search merchant…" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} className={`${control} min-w-48 flex-1`} />
          </>
        )}
        <Tools data={data} />
        <BankBar />
      </div>
      <Categories data={data} />
      {data.months.length === 0 && (
        <p className="text-sm text-gray-500">
          No transactions yet. Without a bank connection, the dashboard and forecast use the monthly budgets from your setup.
        </p>
      )}
      {searching && <SearchResults data={data} filters={{ search, review, category, month }} account={label} showTransfers={showTransfers} />}
      {listing && !searching && <Months key={`${tab}-${month}`} data={data} account={label} only={month || undefined} showTransfers={showTransfers} />}
      {kind === 'breakdown' && <Breakdown data={data} />}
      {balanceAccount && <RunningBalance data={data} account={balanceAccount} />}
    </div>
  )
}
