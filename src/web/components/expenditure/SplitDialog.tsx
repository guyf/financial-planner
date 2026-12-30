import { useEffect, useRef, useState } from 'react'
import type { TransactionView } from '../../../../shared/api.ts'
import { pastedParts } from '../../../core/spend/pastedParts.ts'
import { useSplit } from '../../lib/api.ts'
import { CategorySelect } from './CategorySelect.tsx'
import { money, type Lookups } from './lookups.ts'

interface Part { key: number; description: string; amount: string; categoryId: string }
let nextKey = 0
const part = (description = '', amount = ''): Part => ({ key: nextKey++, description, amount, categoryId: '' })

function pasted(text: string): Part[] {
  return pastedParts(text).map((p) => part(p.description, (p.amountPence / 100).toFixed(2)))
}

export function SplitDialog({ data, tx, onClose }: { data: Lookups; tx: TransactionView; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [parts, setParts] = useState([part(), part()])
  const [paste, setPaste] = useState('')
  const [skipped, setSkipped] = useState(0)
  const split = useSplit()
  useEffect(() => dialog.current?.showModal(), [])

  // Parts are typed as positive amounts and take the direction of the original.
  const sign = tx.amountPence < 0 ? -1 : 1
  const ready = parts.filter((p) => p.description.trim() && Math.round(Number(p.amount) * 100) > 0)
  const total = ready.reduce((sum, p) => sum + Math.round(Number(p.amount) * 100), 0)
  const original = Math.abs(tx.amountPence)
  const change = (key: number, changes: Partial<Part>) => setParts((all) => all.map((p) => (p.key === key ? { ...p, ...changes } : p)))

  function useList() {
    const found = pasted(paste)
    const lines = paste.split('\n').filter((line) => line.trim()).length
    setSkipped(lines - found.length)
    // Keep the text when nothing could be read, so it can be corrected.
    if (!found.length) return
    setParts(found)
    setPaste('')
  }

  function save() {
    split.mutate(
      { id: tx.id, parts: ready.map((p) => ({ description: p.description.trim(), amountPence: sign * Math.round(Number(p.amount) * 100), categoryId: p.categoryId || null })) },
      { onSuccess: onClose },
    )
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Split transaction" className="m-auto w-full max-w-2xl rounded-xl p-5 shadow-xl backdrop:bg-black/30">
      <h2 className="text-sm font-semibold text-gray-800">Split {tx.merchantName ?? 'transaction'}, {money(original)}</h2>
      <p className="mb-3 text-xs text-gray-500">Spending will count the parts. Account balances keep the original. Parts without a category are categorised later.</p>
      <div className="max-h-72 space-y-2 overflow-y-auto">
        {parts.map((p, i) => (
          <div key={p.key} className="flex flex-wrap gap-2">
            <input aria-label={`Part ${i + 1} description`} placeholder="Description" maxLength={200} value={p.description} onChange={(e) => change(p.key, { description: e.target.value })} className="min-w-40 flex-1 rounded border border-gray-200 px-2 py-1 text-xs" />
            <input aria-label={`Part ${i + 1} amount`} placeholder="0.00" type="number" min="0" step="0.01" value={p.amount} onChange={(e) => change(p.key, { amount: e.target.value })} className="w-24 rounded border border-gray-200 px-2 py-1 text-right text-xs" />
            <CategorySelect data={data} value={p.categoryId} empty="Categorise later" label={`Part ${i + 1} category`} onChange={(categoryId) => change(p.key, { categoryId })} />
            <button type="button" aria-label={`Remove part ${i + 1}`} className="text-gray-300 hover:text-red-500" onClick={() => setParts((all) => all.filter((x) => x.key !== p.key))}>✕</button>
          </div>
        ))}
      </div>
      <button type="button" className="mt-2 text-xs font-medium text-indigo-600" onClick={() => setParts((all) => [...all, part()])}>Add a part</button>
      <details className="mt-2 text-xs text-gray-500">
        <summary className="cursor-pointer">Paste a list</summary>
        <textarea aria-label="Paste description and amount on each line" rows={3} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Garden gloves, 8.99 (comma or tab between them)" className="mt-1 w-full rounded border border-gray-200 p-2" />
        <button type="button" className="font-medium text-indigo-600" onClick={useList}>Use this list</button>
        {skipped > 0 && <p role="alert" className="mt-1 text-amber-700">{skipped === 1 ? '1 line was' : `${skipped} lines were`} not read. Each line needs a description and then an amount.</p>}
      </details>
      <p className={`mt-3 text-xs ${total === original ? 'text-gray-500' : 'text-amber-700'}`}>
        Parts total {money(total)}{total !== original && `, which differs from the original by ${money(Math.abs(original - total))}`}.
      </p>
      {split.error && <p role="alert" className="text-xs text-red-600">{split.error.message}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-500">Cancel</button>
        <button type="button" onClick={save} disabled={!ready.length || ready.length !== parts.length || split.isPending} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Split</button>
      </div>
    </dialog>
  )
}
