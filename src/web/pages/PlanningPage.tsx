import { useEffect, useMemo, useRef, useState } from 'react'
import type { ForecastAssumptions, WhatIf } from '../../../shared/api.ts'
import { AssumptionsPanel } from '../components/forecast/AssumptionsPanel.tsx'
import { DrawdownTable } from '../components/forecast/DrawdownTable.tsx'
import { EventsPanel } from '../components/forecast/EventsPanel.tsx'
import { ForecastChart } from '../components/forecast/ForecastChart.tsx'
import { WrapperChart } from '../components/forecast/WrapperChart.tsx'
import { NotSetUp } from '../components/NotSetUp.tsx'
import { Message } from '../components/ui.tsx'
import { useForecast, useSaveAssumptions } from '../lib/api.ts'
import { useDebounced } from '../lib/useDebounced.ts'

export default function PlanningPage() {
  // Null until something is changed: until then the saved values are used.
  const [edited, setEdited] = useState<ForecastAssumptions | null>(null)
  const [whatIf, setWhatIf] = useState<WhatIf>({})
  // Memoised so that the delay only restarts when something has actually changed.
  const request = useMemo(() => ({ ...(edited && { assumptions: edited }), whatIf }), [edited, whatIf])
  const input = useDebounced(request, 300)
  const { data, error, isFetching } = useForecast(input)

  const { mutate: save, error: saveError } = useSaveAssumptions()
  const toSave = useDebounced(edited, 800)
  // Leaving the page must not lose an edit made in the last moment.
  const unsaved = useRef<ForecastAssumptions | null>(null)
  useEffect(() => {
    if (toSave) {
      save(toSave)
      if (unsaved.current === toSave) unsaved.current = null
    }
  }, [toSave, save])
  useEffect(() => () => {
    if (unsaved.current) save(unsaved.current)
  }, [save])

  if (!data) return error ? <Message tone="error">{error.message}</Message> : <Message>Working out the forecast…</Message>
  if (data.status === 'not-set-up') return <NotSetUp missing={data.missing} />
  const assumptions = edited ?? data.assumptions

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Financial planning</h1>
        <p className="mt-1 text-sm text-gray-500" aria-live="polite">
          Projected net worth over {data.rows.length} years.{isFetching && ' Updating…'}
        </p>
        {(error ?? saveError) && <p role="alert" className="text-sm text-red-600">{(error ?? saveError)!.message}</p>}
      </div>
      <AssumptionsPanel
        result={data}
        assumptions={assumptions}
        whatIf={whatIf}
        onAssumptions={(next, resetInflation) => {
          setEdited(next)
          unsaved.current = next
          // A new lookback period puts inflation, and values derived from it, back to the average.
          if (resetInflation) setWhatIf((current) => ({ ...current, inflationRate: undefined, pensionTodayValues: undefined }))
        }}
        onWhatIf={(changes) => setWhatIf((current) => ({ ...current, ...changes }))}
      />
      <EventsPanel startYear={data.startYear} years={assumptions.years} />
      <ForecastChart rows={data.rows} pensions={data.pensions} />
      <WrapperChart rows={data.rows} />
      <DrawdownTable rows={data.rows} rules={data.rules} assumptions={data.assumptions} />
    </div>
  )
}
