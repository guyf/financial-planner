import type { ForecastAssumptions, ScenarioRow } from '../../../../shared/api.ts'
import type { Rules } from '../../../core/forecast/types.ts'
import { gbp, shortGbp } from '../../lib/format.ts'
import { Card } from '../ui.tsx'

type Cell = { value: (row: ScenarioRow) => number; colour?: (row: ScenarioRow) => string }
interface Column extends Cell {
  label: string
  title?: string
}

const field = (key: keyof ScenarioRow, colour = 'text-gray-700'): Cell => ({
  value: (row) => row[key], colour: () => colour,
})
const gross = (r: ScenarioRow) => r.drawCash + r.drawBond + r.drawIsa + r.drawGia + r.drawSipp + r.drawJisa
const taxPaid = (r: ScenarioRow) => r.taxBondIt + r.taxGiaCgt + r.taxSippIt + r.taxGuaranteedIt

const GROUPS: { name: string; columns: Column[] }[] = [
  { name: 'Cash', columns: [{ label: 'Draw', ...field('drawCash', 'text-blue-600') }] },
  { name: 'Guaranteed', columns: [
    { label: 'Draw', ...field('guaranteedIncome', 'text-teal-600') },
    { label: 'IT', ...field('taxGuaranteedIt', 'text-red-500') },
  ] },
  { name: 'Bond', columns: [
    { label: 'Draw', ...field('drawBond') },
    { label: 'IT', title: 'Income tax before allowances', ...field('grossBondIt', 'text-red-500') },
  ] },
  { name: 'GIA', columns: [
    { label: 'Draw', title: 'Includes the transfers to ISAs and Junior ISAs', value: (r) => r.drawGia + r.fundIsa + r.fundJisa },
    { label: 'CGT', title: 'Capital gains tax before the allowance', ...field('grossGiaCgt', 'text-amber-600') },
  ] },
  { name: 'SIPP', columns: [
    {
      label: 'Draw', title: 'Teal while tax-free money remains, then orange', value: (r) => r.drawSipp,
      colour: (r) => (r.pclsRemaining > 0 ? 'text-teal-600' : 'text-orange-600'),
    },
    { label: 'IT', title: 'Income tax before allowances', ...field('grossSippIt', 'text-red-500') },
  ] },
  { name: 'ISA', columns: [{ label: 'Fund', ...field('fundIsa', 'text-teal-600') }, { label: 'Draw', ...field('drawIsa') }] },
  { name: 'JISA', columns: [{ label: 'Fund', ...field('fundJisa', 'text-green-600') }, { label: 'Draw', ...field('drawJisa') }] },
  { name: 'Expenditure', columns: [
    { label: 'Gross', value: (r) => gross(r) + r.guaranteedIncome },
    { label: 'Tax (net)', title: 'Tax actually paid, after allowances', value: taxPaid, colour: () => 'text-red-500' },
    { label: 'Net', value: (r) => gross(r) - taxPaid(r) + r.guaranteedIncome },
  ] },
]

function Rule({ name, children }: { name: string; children: React.ReactNode }) {
  return <li><span className="font-medium text-gray-700">{name}</span> — {children}</li>
}

export function DrawdownTable({ rows, rules, assumptions }: {
  rows: ScenarioRow[]
  rules: Rules
  assumptions: ForecastAssumptions
}) {
  return (
    <Card className="overflow-hidden shadow-sm">
      <div className="border-b border-gray-100 px-5 py-4">
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Annual drawdown</h2>
        <ul className="space-y-0.5 text-xs text-gray-500">
          <Rule name="Transfers">
            before any drawdown, up to {shortGbp(rules.isaTransferAnnual)} a year moves from the GIA into ISAs
            {rules.jisaLastFundingYears.length > 0 && <>, then {shortGbp(rules.jisaAnnualPerChild)} per eligible child into Junior ISAs</>}.
          </Rule>
          <Rule name="1. Cash">
            drawn first{rules.jisaDraw && <>. If Junior ISAs are used, they are then spread over {rules.jisaDraw.from}–{rules.jisaDraw.to}</>}.
          </Rule>
          <Rule name="2. GIA and bond">
            the GIA covers up to half of what is left and the bond the rest, then any remaining GIA. The bond is tax free up to{' '}
            {gbp(assumptions.bondAnnualAllowance)} a year; anything above is taxed as income. GIA growth above{' '}
            {gbp(assumptions.cgtAllowance)} is taxed every year, drawn or not.
          </Rule>
          <Rule name="3. SIPP">
            {rules.lumpSumFraction * 100}% (up to {gbp(rules.lumpSumCap)}) is set aside tax free when the SIPP reaches{' '}
            {shortGbp(rules.lumpSumTriggerValue)}, or when first drawn. The rest is taxed as income after any of the{' '}
            {gbp(assumptions.incomeTaxAllowance)} allowance that guaranteed income has not used.
          </Rule>
          <Rule name="4. ISA">last. Any surplus goes into the GIA.</Rule>
        </ul>
      </div>
      <div className="overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="text-[10px] uppercase tracking-wide text-gray-500">
            <tr>
              <th rowSpan={2} className="border-b border-gray-200 px-1.5 py-1 text-left">Year</th>
              {GROUPS.map((g) => <th key={g.name} colSpan={g.columns.length} className="border-b border-l border-gray-100 px-1.5 py-1">{g.name}</th>)}
              <th rowSpan={2} className="border-b border-l border-gray-200 px-1.5 py-1 text-right">Net worth</th>
              <th rowSpan={2} className="border-b border-l border-gray-100 px-1.5 py-1 text-right" title="All tax paid since the forecast began">Total tax</th>
            </tr>
            <tr className="border-b border-gray-200">
              {GROUPS.map((g) => g.columns.map((c, i) => (
                <th key={`${g.name}-${c.label}`} title={c.title} className={`px-1 py-0.5 text-right ${i === 0 ? 'border-l border-gray-100' : ''}`}>{c.label}</th>
              )))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.year} className="tabular-nums even:bg-gray-50">
                <td className="px-1.5 py-1 font-medium text-gray-700">{row.year}</td>
                {GROUPS.map((g) => g.columns.map((c, i) => {
                  const value = c.value(row)
                  return (
                    <td key={`${g.name}-${c.label}`} className={`whitespace-nowrap px-1 py-1 text-right ${i === 0 ? 'border-l border-gray-100' : ''} ${value > 0 ? (c.colour?.(row) ?? 'text-gray-700') : 'text-gray-300'}`}>
                      {value > 0 ? shortGbp(value) : '—'}
                    </td>
                  )
                }))}
                <td className={`border-l border-gray-200 px-1.5 py-1 text-right ${row.netWorth < 0 ? 'font-semibold text-red-600' : 'text-gray-800'}`}>{shortGbp(row.netWorth)}</td>
                <td className="border-l border-gray-100 px-1.5 py-1 text-right text-red-400">{row.cumulativeTax > 0 ? shortGbp(row.cumulativeTax) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
