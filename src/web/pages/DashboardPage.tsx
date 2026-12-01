import { NetPerformanceChart } from '../components/dashboard/NetPerformanceChart.tsx'
import { NetWorthTable } from '../components/dashboard/NetWorthTable.tsx'
import { SpendTable } from '../components/dashboard/SpendTable.tsx'
import { TopCategories } from '../components/dashboard/TopCategories.tsx'
import { ForecastChart } from '../components/forecast/ForecastChart.tsx'
import { NotSetUp } from '../components/NotSetUp.tsx'
import { Message } from '../components/ui.tsx'
import { useDashboard } from '../lib/api.ts'
import { gbpFromPence } from '../lib/format.ts'

function Headline({ title, pence, note, highlight }: { title: string; pence: number; note: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-6 ${highlight ? 'border-indigo-200 bg-indigo-50' : 'border-gray-200 bg-white'}`}>
      <p className="mb-1 text-sm font-medium text-gray-500">{title}</p>
      <p className={`text-3xl font-bold ${highlight ? 'text-indigo-700' : 'text-gray-900'}`}>{gbpFromPence(pence)}</p>
      <p className="mt-1 text-xs text-gray-400">{note}</p>
    </div>
  )
}

export default function DashboardPage() {
  const { data, error } = useDashboard()
  if (!data) return error ? <Message tone="error">{error.message}</Message> : <Message>Loading…</Message>

  const { spend, forecast } = data
  const budgetOnly = spend.source === 'budget'
  const income = spend.monthlyIncomePence
  const capital = spend.ytdCapitalPence > 0 ? `, leaving out ${gbpFromPence(spend.ytdCapitalPence)} of capital spending` : ''
  return (
    <div className="space-y-8">
      <h1 className="text-lg font-semibold text-gray-800">Budget</h1>
      {budgetOnly ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {income !== null && <Headline title="Monthly take-home" pence={income} note="What you told us you take home" />}
            <Headline title="Monthly budget" pence={spend.plannedMonthlyPence} note="Day-to-day spending, from your setup answers" />
            {income !== null && (
              <Headline highlight title="Left over each month" pence={income - spend.plannedMonthlyPence} note="Take-home less budget" />
            )}
          </div>
          <p className="text-sm text-gray-500">
            No transactions yet, so the forecast uses this budget ({gbpFromPence(spend.projectedExCapitalPence)} a year).
            Connect a bank (see docs/setup.md) to compare it with what you actually spend.
          </p>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Headline title={`${data.year} year to date`} pence={spend.ytdExCapitalPence} note={`${data.monthsElapsed} complete months${capital}`} />
            <Headline highlight title={`${data.year} projected`} pence={spend.projectedExCapitalPence} note={`Full-year estimate${capital}`} />
          </div>
          <SpendTable year={data.year} subtotals={spend.subtotals} />
          <TopCategories year={data.year} categories={spend.topCategories} typeCodes={data.categoryTypeCodes} />
        </>
      )}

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
