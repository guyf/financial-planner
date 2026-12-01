import { useMemo, useState } from 'react'
import { BankBar } from '../components/expenditure/BankBar.tsx'
import { Breakdown } from '../components/expenditure/Breakdown.tsx'
import { lookups } from '../components/expenditure/lookups.ts'
import { Months } from '../components/expenditure/Months.tsx'
import { RunningBalance } from '../components/expenditure/RunningBalance.tsx'
import { SearchResults } from '../components/expenditure/Search.tsx'
import { Tools } from '../components/expenditure/Tools.tsx'
import { Tabs } from '../components/Tabs.tsx'
import { Message } from '../components/ui.tsx'
import { useExpenditure } from '../lib/api.ts'
import { useDebounced } from '../lib/useDebounced.ts'

export default function ExpenditurePage() {
  const { data: raw, error } = useExpenditure()
  const data = useMemo(() => raw && lookups(raw), [raw])
  const [tab, setTab] = useState('all')
  const [typed, setTyped] = useState('')
  const [review, setReview] = useState(false)
  const search = useDebounced(typed.trim(), 300)
  if (!data) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>

  // Accounts with an opening balance get a tab showing their balance; the rest are listed by month.
  const monthly = data.accounts.filter((a) => a.openingBalancePence === null)
  const balances = data.accounts.filter((a) => a.openingBalancePence !== null)
  const tabs = [
    { value: 'all', label: 'All' },
    ...monthly.map((a) => ({ value: `month:${a.label}`, label: a.name })),
    { value: 'breakdown', label: 'Category breakdown' },
    ...balances.map((a) => ({ value: `balance:${a.label}`, label: a.name })),
  ]
  const [kind, label] = tab.split(':')
  const balanceAccount = kind === 'balance' ? balances.find((a) => a.label === label) : undefined
  const searchable = kind === 'all' || kind === 'month'
  const searching = searchable && (search !== '' || review)

  return (
    <div className="space-y-5">
      <h1 className="text-lg font-semibold text-gray-800">Expenditure</h1>
      <BankBar />
      <Tools data={data} />
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-200">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {searchable && (
          <div className="flex items-center gap-3 pb-2">
            <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />Only to check</label>
            <input type="search" aria-label="Search transactions" placeholder="Search" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs" />
          </div>
        )}
      </div>
      {searching && <SearchResults data={data} search={search} review={review} account={label} />}
      {searchable && !searching && <Months key={tab} data={data} account={label} />}
      {kind === 'breakdown' && <Breakdown data={data} />}
      {balanceAccount && <RunningBalance data={data} account={balanceAccount} />}
    </div>
  )
}
