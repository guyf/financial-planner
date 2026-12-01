import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DashboardResponse } from '../../../../shared/api.ts'
import type { NetGainRow } from '../../../core/investments/performance.ts'
import { monthAndYear, SERIES_COLOURS, shortGbp } from '../../lib/format.ts'
import { TooltipBox } from '../ChartTooltip.tsx'
import { Card } from '../ui.tsx'

const TICK = { fontSize: 11, fill: '#6b7280' }

export function NetPerformanceChart({ year, performance }: { year: number; performance: DashboardResponse['netPerformance'] }) {
  const { accounts, rows } = performance
  if (rows.length < 2) return null
  return (
    <Card className="p-5">
      <h2 className="text-sm font-semibold text-gray-700">Investment gain less spending — {year}</h2>
      <p className="mb-4 text-xs text-gray-400">
        Gain since 1 January by account, leaving out deposits and withdrawals, set against spending. The line is the difference.
      </p>
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart data={rows} margin={{ top: 5, right: 20, left: 10, bottom: 0 }} stackOffset="sign">
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="date" tickFormatter={monthAndYear} tick={TICK} />
          <YAxis tickFormatter={shortGbp} tick={TICK} width={60} />
          <Tooltip
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as NetGainRow | undefined
              if (!active || !row) return null
              return (
                <TooltipBox
                  title={monthAndYear(row.date)}
                  lines={accounts.flatMap((a, i) => (row.gains[a.accountId] ? [{ label: a.accountName, value: row.gains[a.accountId]!, colour: SERIES_COLOURS[i % SERIES_COLOURS.length] }] : []))}
                  totals={[
                    { label: 'Investment gain', value: row.total },
                    { label: 'Spending', value: row.spend, colour: '#dc2626' },
                    { label: 'Net', value: row.net },
                  ]}
                />
              )
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {accounts.map((a, i) => (
            <Area key={a.accountId} dataKey={(row: NetGainRow) => row.gains[a.accountId]} name={a.accountName} stackId="gain"
              stroke={SERIES_COLOURS[i % SERIES_COLOURS.length]} fill={SERIES_COLOURS[i % SERIES_COLOURS.length]} fillOpacity={0.55} isAnimationActive={false} />
          ))}
          <Area dataKey="spend" name="Spending" stackId="spend" stroke="#dc2626" fill="#dc2626" fillOpacity={0.25} isAnimationActive={false} />
          <Line dataKey="net" name="Net" stroke="#111827" strokeWidth={2} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </Card>
  )
}
