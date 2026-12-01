import { useState } from 'react'
import { NetWorthTable } from '../components/dashboard/NetWorthTable.tsx'
import { PerformanceCharts } from '../components/investments/PerformanceCharts.tsx'
import { Statements } from '../components/investments/Statements.tsx'
import { TaxYearTables } from '../components/investments/TaxYearTables.tsx'
import { Upload } from '../components/investments/Upload.tsx'
import { Tabs } from '../components/Tabs.tsx'
import { Message } from '../components/ui.tsx'
import { useInvestments } from '../lib/api.ts'

const TABS = [
  { value: 'summary', label: 'Summary' },
  { value: 'performance', label: 'Performance' },
  { value: 'statements', label: 'Statements' },
] as const

export default function InvestmentsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('summary')
  const { data, error } = useInvestments()
  if (!data) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>

  return (
    <div className="space-y-8">
      <div className="border-b border-gray-200">
        <Tabs tabs={[...TABS]} value={tab} onChange={setTab} />
      </div>
      <div className="-mt-5 flex flex-col items-end [&>div]:w-full [&>div>div:first-child]:justify-end">
        <Upload />
      </div>
      {data.statements.length === 0 && <Message>No investment statements yet.</Message>}
      {data.statements.length > 0 && tab === 'summary' && (
        <>
          <NetWorthTable years={data.netWorth} />
          <TaxYearTables years={data.taxYears} managerNames={data.managerNames} />
        </>
      )}
      {data.statements.length > 0 && tab === 'performance' && <PerformanceCharts performance={data.performance} />}
      {tab === 'statements' && <Statements groups={data.statements} />}
    </div>
  )
}
