import type { ForecastAssumptions, ForecastResponse, WhatIf } from '../../../../shared/api.ts'
import { gbp, shortGbp } from '../../lib/format.ts'
import { Card, Fact, NumberField, SelectField } from '../ui.tsx'

type Ready = Extract<ForecastResponse, { status: 'ready' }>

const WRAPPER_NAMES = { bond: 'Bond', isa: 'ISA', gia: 'GIA', sipp: 'SIPP', jisa: 'Junior ISAs' } as const

function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className={title ? 'border-t border-gray-100 pt-4' : '!mt-3'}>
      {title && <p className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">{title}</p>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6">{children}</div>
    </div>
  )
}

export function AssumptionsPanel({ result, assumptions, whatIf, onAssumptions, onWhatIf }: {
  result: Ready
  /** The values being edited, which may be ahead of the result on screen. */
  assumptions: ForecastAssumptions
  whatIf: WhatIf
  onAssumptions: (next: ForecastAssumptions, resetInflation?: boolean) => void
  onWhatIf: (changes: WhatIf) => void
}) {
  const set = (key: keyof ForecastAssumptions) => (value: number) => onAssumptions({ ...assumptions, [key]: value })
  const { inflation } = result
  return (
    <Card className="space-y-5 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-700">Portfolio</h2>
        <span className="text-xs text-gray-400">
          Total: <span className="font-medium text-gray-600">{shortGbp(result.totalPortfolio)}</span>
          <span className="mx-3 text-gray-300">·</span>
          Drawdown order: Cash → GIA and bond → remaining GIA → SIPP → ISA
        </span>
      </div>
      <Section>
        <Fact label="Cash reserves" value={gbp(result.balances.cash)} />
        {(Object.keys(WRAPPER_NAMES) as (keyof typeof WRAPPER_NAMES)[]).map((key) => (
          <Fact
            key={key}
            label={WRAPPER_NAMES[key]}
            value={gbp(result.balances[key])}
            sub={result.wrappers[key].accounts.map((a) => `${a.name} ${shortGbp(a.value)}`).join(' · ')}
          />
        ))}
        <NumberField label="GIA addition" prefix="£" step={10_000} min={0} value={whatIf.giaAddition ?? 0} onChange={(giaAddition) => onWhatIf({ giaAddition })}
          hint="What if: new money added to the GIA at the start. Not saved, and does not affect the dashboard." />
        <label className="flex items-center gap-2 self-center text-xs text-gray-600">
          <input type="checkbox" checked={whatIf.useJisas ?? false} onChange={(e) => onWhatIf({ useJisas: e.target.checked })} />
          Use Junior ISAs
        </label>
      </Section>

      {result.unassignedAccounts.length > 0 && (
        <p role="alert" className="text-xs text-amber-700">
          Left out of the forecast because no wrapper is set: {result.unassignedAccounts.join(', ')}.
        </p>
      )}

      {result.pensions.length > 0 && (
        <Section title="Guaranteed income">
          {result.pensions.map((pension, i) =>
            pension.base ? (
              <NumberField key={i} label={`${pension.name} today`} prefix="£" step={100} min={0}
                value={whatIf.pensionTodayValues?.[i] ?? pension.todayValue}
                onChange={(value) => onWhatIf({ pensionTodayValues: { ...whatIf.pensionTodayValues, [i]: value } })}
                hint={`${gbp(pension.base.amount)} a year in ${pension.base.year}, raised by average inflation. Change it to match a statement. Not saved. Starts ${pension.startYear}, then worth about ${gbp(pension.valueAtStart)}.`} />
            ) : (
              <Fact key={i} label={pension.name} value={gbp(pension.todayValue)} sub={`From ${pension.startYear}, then about ${gbp(pension.valueAtStart)}`} hint="In today's money" />
            ),
          )}
          <SelectField label="State uprating" value={assumptions.statePensionUprating} onChange={set('statePensionUprating')}
            options={[{ value: 1, label: 'With inflation' }, { value: 0.5, label: 'Half of inflation' }, { value: 0, label: 'No increase' }]}
            hint="How state pensions grow. Defined benefit pensions always rise with inflation." />
        </Section>
      )}

      <Section title="Returns and assumptions">
        <NumberField label="Annual return" suffix="%" step={0.5} min={-20} max={30} value={assumptions.returnRate} onChange={set('returnRate')} />
        <NumberField label="Tax rate" suffix="%" step={1} min={0} max={99} value={assumptions.taxRate} onChange={set('taxRate')}
          hint="One rate, used for both capital gains tax and income tax." />
        <NumberField label="CGT allowance" prefix="£" step={500} min={0} value={assumptions.cgtAllowance} onChange={set('cgtAllowance')} hint="Household total each year." />
        <NumberField label="Income allowance" prefix="£" step={500} min={0} value={assumptions.incomeTaxAllowance} onChange={set('incomeTaxAllowance')} hint="Household total each year." />
        <NumberField label="Bond allowance" prefix="£" step={5_000} min={0} value={assumptions.bondAnnualAllowance} onChange={set('bondAnnualAllowance')} hint="Tax-free bond withdrawals each year." />
        <NumberField label="Years" min={1} max={80} value={assumptions.years} onChange={(v) => Number.isInteger(v) && set('years')(v)} />
        <NumberField label="Expenditure" prefix="£" step={1_000} min={0} value={whatIf.annualExpenditure ?? Math.round(result.projectedExpenditure)}
          onChange={(annualExpenditure) => onWhatIf({ annualExpenditure })}
          hint={`Starts as this year's projected spending, ${gbp(result.projectedExpenditure)}. Changes are not saved.`} />
        <NumberField label="Inflation lookback" suffix="yrs" min={5} max={25} value={assumptions.inflationLookbackYears}
          onChange={(v) => Number.isInteger(v) && onAssumptions({ ...assumptions, inflationLookbackYears: v }, true)} />
        <Fact label="Historic average" value={`${inflation.historicAverage.toFixed(1)}%`} sub={`UK CPI ${inflation.fromYear}–${inflation.toYear}`} />
        <NumberField label="Working inflation" suffix="%" step={0.1} min={-10} max={30} value={whatIf.inflationRate ?? inflation.historicAverage}
          onChange={(inflationRate) => onWhatIf({ inflationRate })} hint="Starts at the historic average. Changes are not saved." />
      </Section>
    </Card>
  )
}
