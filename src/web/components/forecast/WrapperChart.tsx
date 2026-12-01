import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ScenarioRow } from '../../../../shared/api.ts'
import { shortGbp } from '../../lib/format.ts'
import { TooltipBox } from '../ChartTooltip.tsx'
import { Card } from '../ui.tsx'

const WRAPPERS = [
  ['valCash', 'Cash', '#60a5fa'], ['valBond', 'Bond', '#a78bfa'], ['valGia', 'GIA', '#fb923c'],
  ['valSipp', 'SIPP', '#6366f1'], ['valIsa', 'ISA', '#34d399'], ['valJisa', 'JISA', '#86efac'],
] as const

const TICK = { fontSize: 11, fill: '#6b7280' }

export function WrapperChart({ rows }: { rows: ScenarioRow[] }) {
  return (
    <Card className="p-5 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold text-gray-700">Wrapper balances</h2>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={rows} margin={{ top: 5, right: 20, left: 10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis dataKey="year" tick={TICK} interval={4} />
          <YAxis tickFormatter={shortGbp} tick={TICK} width={60} />
          <Tooltip
            content={({ active, payload, label }) => {
              const row = payload?.[0]?.payload as ScenarioRow | undefined
              if (!active || !row) return null
              return (
                <TooltipBox
                  title={String(label)}
                  lines={WRAPPERS.filter(([key]) => row[key] > 0).map(([key, name, colour]) => ({ label: name, value: row[key], colour }))}
                  totals={[{ label: 'Total', value: WRAPPERS.reduce((sum, [key]) => sum + row[key], 0) }]}
                />
              )
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
          {WRAPPERS.map(([key, name, colour]) => (
            <Bar key={key} dataKey={key} name={name} stackId="pots" fill={colour} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </Card>
  )
}
