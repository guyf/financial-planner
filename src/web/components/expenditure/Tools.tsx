// Categorising, Amazon order files and the list of categories.
import { useRef, useState } from 'react'
import {
  categoriseRetry, categoriseRun, uploadAmazonOrders, useAddCategory, useDeleteCategory, useRefreshSpending,
} from '../../lib/api.ts'
import { CategorySelect } from './CategorySelect.tsx'
import type { Lookups } from './lookups.ts'

const button = 'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50'

export function Tools({ data }: { data: Lookups }) {
  const picker = useRef<HTMLInputElement>(null)
  const refresh = useRefreshSpending()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null)
  const { configured, waiting, uncategorised, canRetry } = data.categorisation

  async function run(task: () => Promise<string>) {
    setBusy(true)
    try {
      setStatus({ text: await task() })
    } catch (error) {
      setStatus({ text: (error as Error).message, error: true })
    } finally {
      setBusy(false)
      await refresh()
    }
  }

  /** Asks for a batch at a time until none are waiting. */
  async function categoriseAll(): Promise<string> {
    let done = 0
    for (;;) {
      const { processed, remaining } = await categoriseRun()
      done += processed
      setStatus({ text: `Categorised ${done}, ${remaining} to go…` })
      if (!processed || !remaining) return `Categorised ${done}.`
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {configured && waiting > 0 && <button type="button" className={button} disabled={busy} onClick={() => run(categoriseAll)}>Categorise {waiting} waiting</button>}
        {configured && canRetry && (
          <button type="button" className={button} disabled={busy} title="Tries again using what has been learned since last time"
            onClick={() => run(async () => ((await categoriseRetry()).requeued ? categoriseAll() : 'Nothing to retry.'))}>
            Retry {uncategorised} uncategorised
          </button>
        )}
        <input ref={picker} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) void run(async () => {
            let added = 0
            let requeued = 0
            for (const file of files) {
              const result = await uploadAmazonOrders(file)
              added += result.added
              requeued += result.requeued
            }
            if (requeued) await categoriseAll()
            return `Added ${added} Amazon shipments${requeued ? ` and recategorised ${requeued} payments` : ''}.`
          })
        }} />
        <button type="button" className={button} disabled={busy} onClick={() => picker.current?.click()}>Upload Amazon orders</button>
        {!configured && <span className="text-xs text-amber-700">Categorisation is off until the ANTHROPIC_API_KEY secret is added.</span>}
        {status && <span role="status" className={`text-xs ${status.error ? 'text-red-600' : 'text-gray-500'}`}>{status.text}</span>}
      </div>
      <Categories data={data} />
    </div>
  )
}

function Categories({ data }: { data: Lookups }) {
  const add = useAddCategory()
  const remove = useDeleteCategory()
  const [draft, setDraft] = useState({ typeCode: data.categoryTypes[0]?.code ?? '', label: '' })
  const [removing, setRemoving] = useState({ id: '', moveToId: '' })
  const failed = add.error ?? remove.error
  return (
    <details className="text-xs text-gray-600">
      <summary className="cursor-pointer text-gray-500">Manage categories</summary>
      <div className="mt-2 space-y-2 rounded-lg border border-gray-200 bg-white p-3">
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.label.trim()) add.mutate(draft, { onSuccess: () => setDraft({ ...draft, label: '' }) }) }}>
          <select aria-label="Type for the new category" className="rounded border border-gray-200 bg-white px-1.5 py-1" value={draft.typeCode} onChange={(e) => setDraft({ ...draft, typeCode: e.target.value })}>
            {data.categoryTypes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
          </select>
          <input aria-label="Name of the new category" placeholder="New category" maxLength={80} className="rounded border border-gray-200 px-2 py-1" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          <button type="submit" className={button}>Add</button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <CategorySelect data={{ ...data, categories: data.categories.filter((c) => !c.role) }} value={removing.id} empty="Category to remove" label="Category to remove" onChange={(id) => setRemoving({ id, moveToId: '' })} />
          <CategorySelect data={{ ...data, categories: data.categories.filter((c) => c.id !== removing.id) }} value={removing.moveToId} empty="Move to Uncategorised" label="Move its transactions to" onChange={(moveToId) => setRemoving({ ...removing, moveToId })} />
          <button type="button" className={button} disabled={!removing.id || remove.isPending}
            onClick={() => {
              const name = data.category.get(removing.id)?.label
              if (window.confirm(`Remove "${name}" and move its transactions? This cannot be undone.`)) {
                remove.mutate({ id: removing.id, moveToId: removing.moveToId || undefined }, { onSuccess: () => setRemoving({ id: '', moveToId: '' }) })
              }
            }}>Remove</button>
        </div>
        {failed && <p role="alert" className="text-red-600">{failed.message}</p>}
      </div>
    </details>
  )
}
