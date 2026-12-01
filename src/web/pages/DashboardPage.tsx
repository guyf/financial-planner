import { NetPerformanceChart } from '../components/dashboard/NetPerformanceChart.tsx'
import { NetWorthTable } from '../components/dashboard/NetWorthTable.tsx'
import { SpendTable } from '../components/dashboard/SpendTable.tsx'
import { TopCategories } from '../components/dashboard/TopCategories.tsx'
import { ForecastChart } from '../components/forecast/ForecastChart.tsx'
import { NotSetUp } from '../components/NotSetUp.tsx'
import { Card, Message } from '../components/ui.tsx'
import { useDashboard } from '../lib/api.ts'
import { gbpFromPence } from '../lib/format.ts'

function Headline({ title, pence, note }: { title: string; pence: number; note: string }) {
  return (
    <Card className="p-6">
      <p className="mb-1 text-sm font-medium text-gray-500">{title}</p>
      <p className="text-3xl font-bold text-gray-900">{gbpFromPence(pence)}</p>
      <p className="mt-1 text-xs text-gray-400">{note}</p>
    </Card>
  )
}

export default function DashboardPage() {
  const { data, error } = useDashboard()
  if (!data) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>

  const { spend, forecast } = data
  const capital = spend.ytdCapitalPence > 0 ? `, leaving out ${gbpFromPence(spend.ytdCapitalPence)} of capital spending` : ''
  return (
    <div className="space-y-8">
      <h1 className="text-lg font-semibold text-gray-800">Budget</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Headline title={`${data.year} to date`} pence={spend.ytdExCapitalPence} note={`${data.monthsElapsed} complete months${capital}`} />
        <Headline title={`${data.year} projected`} pence={spend.projectedExCapitalPence} note={`Full-year estimate${capital}`} />
      </div>
      <SpendTable year={data.year} subtotals={spend.subtotals} />
      <TopCategories year={data.year} categories={spend.topCategories} />

      {data.netWorth.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-gray-800">Net worth</h2>
          <NetWorthTable years={data.netWorth} />
          <NetPerformanceChart year={data.year} performance={data.netPerformance} />
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-800">Financial planning</h2>
        {forecast.status === 'ready'
          ? <ForecastChart rows={forecast.rows} pensions={forecast.pensions} />
          : <NotSetUp missing={forecast.missing} />}
      </section>
    </div>
  )
}
