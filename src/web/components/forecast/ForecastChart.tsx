import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { PensionView, ScenarioRow } from '../../../../shared/api.ts'
import { shortGbp } from '../../lib/format.ts'
import { TooltipBox } from '../ChartTooltip.tsx'
import { Card } from '../ui.tsx'

const FLOWS = [
  ['investmentReturn', 'Investment return', '#22c55e', 'in'],
  ['guaranteedIncome', 'Guaranteed income', '#14b8a6', 'in'],
  ['eventInflow', 'Event inflow', '#8b5cf6', 'in'],
  ['taxAmount', 'Tax', '#ef4444', 'out'],
  ['expenditureAmount', 'Expenditure', '#f97316', 'out'],
  ['eventOutflow', 'Event outflow', '#6b7280', 'out'],
] as const

const BANDS = [
  ['netWorthInflationLow', '#fca5a5'], ['netWorthInflationHigh', '#fca5a5'],
  ['netWorthReturnLow', '#86efac'], ['netWorthReturnHigh', '#86efac'],
  ['netWorthLow', '#a5b4fc'], ['netWorthHigh', '#c7d2fe'],
] as const

const TICK = { fontSize: 11, fill: '#6b7280' }

export function ForecastChart({ rows, pensions }: { rows: ScenarioRow[]; pensions: PensionView[] }) {
  const last = rows.at(-1)
  if (!last) return null
  const pensionYears = [...new Set(pensions.map((p) => p.startYear))].filter((y) => y >= rows[0]!.year && y <= last.year)
  return (
    <Card className="p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-700">Net worth forecast</h2>
        <span className={`text-sm font-semibold ${last.netWorth >= 0 ? 'text-green-600' : 'text-red-600'}`}>
          Final: {shortGbp(last.netWorth)} in {last.year}
        </span>
      </div>
      <p className="mb-3 text-xs text-gray-400">
        Dashed lines show net worth with spending 20% higher or lower, and returns or inflation half a point either way.
      </p>
      <ResponsiveContainer width="100%" height={460}>
        <ComposedChart data={rows} margin={{ top: 10, right: 20, left: 10, bottom: 0 }} stackOffset="sign">
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="year" tick={TICK} interval={4} />
          <YAxis yAxisId="flows" tickFormatter={shortGbp} tick={TICK} width={60} />
          <YAxis yAxisId="wealth" orientation="right" tickFormatter={shortGbp} tick={{ fontSize: 11, fill: '#6366f1' }} width={60} />
          <ReferenceLine yAxisId="flows" y={0} stroke="#9ca3af" />
          {pensionYears.map((year) => (
            <ReferenceLine key={year} yAxisId="flows" x={year} stroke="#9ca3af" strokeDasharray="4 4" />
          ))}
          <Tooltip
            content={({ active, payload, label }) => {
              const row = payload?.[0]?.payload as ScenarioRow | undefined
              if (!active || !row) return null
              const starting = pensions.filter((p) => p.startYear === row.year).map((p) => p.name)
              return (
                <TooltipBox
                  title={starting.length ? `${label} · ${starting.join(', ')} starts` : String(label)}
                  lines={FLOWS.filter(([key]) => row[key] !== 0).map(([key, name, colour]) => ({
                    label: name, value: Math.abs(row[key]), colour,
                  }))}
                  totals={[{ label: 'Net worth', value: row.netWorth, colour: '#6366f1' }]}
                />
              )
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
          {FLOWS.map(([key, name, colour, stack]) => (
            <Bar key={key} yAxisId="flows" dataKey={key} name={name} stackId={stack} fill={colour} opacity={0.8} isAnimationActive={false} />
          ))}
          {BANDS.map(([key, colour]) => (
            <Line key={key} yAxisId="wealth" dataKey={key} stroke={colour} strokeDasharray="4 2" dot={false} activeDot={false} legendType="none" isAnimationActive={false} />
          ))}
          <Line yAxisId="wealth" dataKey="netWorth" name="Net worth" stroke="#6366f1" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </Card>
  )
}
