import { useState } from 'react'
import { useAddEvent, useChangeEvent, useDeleteEvent, useEvents } from '../../lib/api.ts'
import { gbp, gbpFromPence } from '../../lib/format.ts'
import { Card, EditableMoney } from '../ui.tsx'

const inputClass = 'rounded border border-gray-200 bg-white px-2 py-0.5 text-xs text-gray-800 outline-none focus:ring-1 focus:ring-indigo-500'

export function EventsPanel({ startYear, years }: { startYear: number; years: number }) {
  const { data, error } = useEvents()
  const add = useAddEvent()
  const change = useChangeEvent()
  const remove = useDeleteEvent()
  const [draft, setDraft] = useState({ year: startYear, description: '', amount: '', categoryId: '' })

  const categorySelect = (value: string, onChange: (id: string) => void, label: string) => (
    <select aria-label={label} className={`${inputClass} w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— none —</option>
      {data?.linkableCategories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
    </select>
  )

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const amountPence = Math.round(Number(draft.amount) * 100)
    if (!draft.description.trim() || !amountPence) return
    add.mutate(
      { year: draft.year, description: draft.description, amountPence, categoryId: draft.categoryId || null },
      { onSuccess: () => setDraft((d) => ({ ...d, description: '', amount: '' })) },
    )
  }

  const failed = error ?? add.error ?? change.error ?? remove.error

  return (
    <Card className="overflow-x-auto shadow-sm">
      <div className="px-4 py-2.5">
        <h2 className="text-sm font-semibold text-gray-700">Financial events</h2>
        <p className="text-xs text-gray-400">One-off amounts. Positive is money in, negative is money out.</p>
        {failed && <p role="alert" className="text-xs text-red-600">{failed.message}</p>}
      </div>
      <form onSubmit={submit}>
        <table className="w-full text-xs">
          <thead className="text-left text-[10px] uppercase tracking-wide text-gray-400">
            <tr className="border-b border-gray-100">
              <th className="w-20 py-1 pl-4">Year</th>
              <th>Description</th>
              <th className="w-48">Category</th>
              <th className="w-28 text-right">Amount</th>
              <th className="w-28 text-right">Actual</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {data?.events.map((e) => (
              <tr key={e.id} className="border-b border-gray-50 hover:bg-gray-50">
                <td className="py-1 pl-4 tabular-nums text-gray-500">{e.year}</td>
                <td className="pr-3 text-gray-700">{e.description}</td>
                <td className="pr-3">{categorySelect(e.categoryId ?? '', (id) => change.mutate({ id: e.id, categoryId: id || null }), `Category for ${e.description}`)}</td>
                <td className={`text-right font-medium ${e.amountPence > 0 ? 'text-green-600' : 'text-red-600'}`}>
                  <EditableMoney
                    allowNegative
                    pounds={e.amountPence / 100}
                    empty="—"
                    label={`amount for ${e.description}`}
                    onSave={(pounds) => pounds && change.mutate({ id: e.id, amountPence: Math.round(pounds * 100) })}
                  />
                </td>
                <td className="text-right tabular-nums text-gray-400">{e.actualPence === null ? '—' : gbpFromPence(e.actualPence)}</td>
                <td className="pr-3 text-right">
                  <button type="button" aria-label={`Remove ${e.description}`} className="text-gray-300 hover:text-red-500" onClick={() => remove.mutate(e.id)}>✕</button>
                </td>
              </tr>
            ))}
            <tr className="bg-gray-50">
              <td className="py-1.5 pl-4">
                <input aria-label="Year" type="number" className={`${inputClass} w-16`} min={startYear} max={startYear + years - 1} value={draft.year} onChange={(e) => setDraft({ ...draft, year: Number(e.target.value) })} />
              </td>
              <td className="pr-3"><input aria-label="Description" className={`${inputClass} w-full`} placeholder="Description" maxLength={200} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></td>
              <td className="pr-3">{categorySelect(draft.categoryId, (categoryId) => setDraft({ ...draft, categoryId }), 'Category')}</td>
              <td><input aria-label="Amount" type="number" step="0.01" className={`${inputClass} w-full text-right`} placeholder={gbp(0)} value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} /></td>
              <td />
              <td className="pr-3 text-right"><button type="submit" className="font-medium text-indigo-600 hover:text-indigo-800" disabled={add.isPending}>Add</button></td>
            </tr>
          </tbody>
        </table>
      </form>
    </Card>
  )
}
