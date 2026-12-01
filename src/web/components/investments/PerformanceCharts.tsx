import { Area, AreaChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { InvestmentsResponse } from '../../../../shared/api.ts'
import type { GainRow, QuarterPoint } from '../../../core/investments/performance.ts'
import { gbp, monthAndYear, SERIES_COLOURS, shortGbp } from '../../lib/format.ts'
import { TooltipBox } from '../ChartTooltip.tsx'
import { Card, Percent } from '../ui.tsx'

const TICK = { fontSize: 11, fill: '#6b7280' }
const colour = (i: number) => SERIES_COLOURS[i % SERIES_COLOURS.length]!

function Returns({ stats }: { stats: InvestmentsResponse['performance']['stats'] }) {
  const items = [['Last quarter', stats.lastQuarter], ['Last year', stats.lastYear], ['All time', stats.allTime]] as const
  return (
    <dl className="flex gap-5">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-[11px] text-gray-400">{label}</dt>
          <dd className="text-sm font-semibold tabular-nums"><Percent value={value} /></dd>
        </div>
      ))}
    </dl>
  )
}

export function PerformanceCharts({ performance }: { performance: InvestmentsResponse['performance'] }) {
  const { accounts, cumulative, byAccount } = performance
  return (
    <div className="space-y-6">
      <Card className="p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-sm font-semibold text-gray-700">Cumulative performance, all accounts</h2>
          <Returns stats={performance.stats} />
        </div>
        <p className="mb-4 text-xs text-gray-400">Gain since the first statement, leaving out deposits and withdrawals. Returns are time-weighted.</p>
        <ResponsiveContainer width="100%" height={340}>
          <ComposedChart data={cumulative} margin={{ top: 5, right: 20, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="date" tickFormatter={monthAndYear} tick={TICK} />
            <YAxis tickFormatter={shortGbp} tick={TICK} width={60} />
            <Tooltip
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as GainRow | undefined
                if (!active || !row) return null
                return (
                  <TooltipBox
                    title={monthAndYear(row.date)}
                    lines={accounts.flatMap((a, i) => (row.gains[a.accountId] ? [{ label: a.accountName, value: row.gains[a.accountId]!, colour: colour(i) }] : []))}
                    totals={[{ label: 'Total', value: row.total }]}
                  />
                )
              }}
            />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {accounts.map((a, i) => (
              <Area key={a.accountId} dataKey={(row: GainRow) => row.gains[a.accountId]} name={a.accountName} stackId="gain"
                stroke={colour(i)} fill={colour(i)} fillOpacity={0.55} isAnimationActive={false} />
            ))}
            <Line dataKey="total" name="Total" stroke="#111827" strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {accounts.map((a, i) => {
          const points = byAccount[a.accountId] ?? []
          return (
            <Card key={a.accountId} className="p-4">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-700">{a.accountName}</h3>
                <span className="text-xs tabular-nums text-gray-500">{gbp(points.at(-1)?.cumulativeGain ?? 0)} gain</span>
              </div>
              <div className="mb-3"><Returns stats={performance.accountStats[a.accountId]!} /></div>
              <ResponsiveContainer width="100%" height={180}>
                <AreaChart data={points} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="date" tickFormatter={monthAndYear} tick={TICK} />
                  <YAxis tickFormatter={shortGbp} tick={TICK} width={60} />
                  <Tooltip
                    content={({ active, payload }) => {
                      const point = payload?.[0]?.payload as QuarterPoint | undefined
                      if (!active || !point) return null
                      return <TooltipBox title={monthAndYear(point.date)} lines={[{ label: 'Cumulative gain', value: point.cumulativeGain }, { label: 'Value', value: point.value }]} />
                    }}
                  />
                  <Area dataKey="cumulativeGain" stroke={colour(i)} fill={colour(i)} fillOpacity={0.3} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
