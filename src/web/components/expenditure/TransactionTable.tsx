import { useState } from 'react'
import type { TransactionView } from '../../../../shared/api.ts'
import { useSetCategory } from '../../lib/api.ts'
import { CategorySelect } from './CategorySelect.tsx'
import { dateLabel, money, typeColour, type Lookups } from './lookups.ts'
import { SplitDialog } from './SplitDialog.tsx'

export function TransactionTable({ data, rows, showAccount, showBalance }: {
  data: Lookups
  rows: TransactionView[]
  showAccount: boolean
  showBalance: boolean
}) {
  const setCategory = useSetCategory()
  const [splitting, setSplitting] = useState<TransactionView | null>(null)
  return (
    <div className="overflow-x-auto">
      {setCategory.error && <p role="alert" className="px-4 py-1 text-xs text-red-600">{setCategory.error.message}</p>}
      <table className="w-full text-xs">
        <tbody>
          {rows.map((tx) => {
            const category = tx.categoryId ? data.category.get(tx.categoryId) : undefined
            const muted = tx.isInternalTransfer || tx.isSplitParent
            const name = tx.merchantName || tx.remittanceInfo || '(no description)'
            const choose = (categoryId: string) => categoryId && setCategory.mutate({ id: tx.id, categoryId })
            return (
              <tr key={tx.id} className={`border-t border-gray-100 ${tx.needsReview ? 'bg-amber-50' : ''} ${muted ? 'text-gray-400' : 'text-gray-700'}`}>
                <td className="whitespace-nowrap py-1.5 pl-4 pr-2 tabular-nums">{dateLabel(tx.bookingDate)}</td>
                <td className="max-w-sm py-1.5 pr-2">
                  <div className={`truncate font-medium ${tx.isSplitParent ? 'line-through' : ''}`} title={tx.remittanceInfo ?? undefined}>{name}</div>
                  <div className="text-[10px] text-gray-400">
                    {[showAccount && data.accountName.get(tx.accountLabel), tx.isInternalTransfer && 'Internal transfer', tx.isSplitParent && 'Split into parts', tx.splitFromId && 'Part of a split'].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className="py-1.5 pr-2">
                  {!muted && (
                    <div className="flex flex-wrap items-center gap-1">
                      <CategorySelect data={data} value={tx.categoryId ?? ''} label={`Category for ${name} on ${dateLabel(tx.bookingDate)}`} onChange={choose}
                        className={`max-w-48 ${category ? typeColour(data, category.typeCode) : 'bg-white'}`} />
                      {tx.needsReview && category && (
                        <button type="button" onClick={() => choose(category.id)} className="rounded border border-green-300 bg-white px-1.5 py-0.5 text-green-700" title={`Confirm ${category.label}`}>✓ Confirm</button>
                      )}
                      {tx.needsReview && tx.suggestions.filter((s) => data.category.has(s.categoryId)).map((s) => (
                        <button type="button" key={s.categoryId} onClick={() => choose(s.categoryId)} className="rounded border border-gray-200 bg-white px-1.5 py-0.5 text-gray-600 hover:border-indigo-300">{s.label}</button>
                      ))}
                    </div>
                  )}
                </td>
                <td className={`whitespace-nowrap py-1.5 pr-2 text-right tabular-nums ${!muted && tx.amountPence > 0 ? 'text-green-600' : ''}`}>{tx.amountPence > 0 ? '+' : ''}{money(tx.amountPence)}</td>
                {showBalance && <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums text-gray-500">{tx.balancePence === null ? '' : money(tx.balancePence)}</td>}
                <td className="py-1.5 pr-4 text-right">
                  {!muted && <button type="button" aria-label={`Split ${name} on ${dateLabel(tx.bookingDate)}`} className="text-gray-400 hover:text-indigo-600" onClick={() => setSplitting(tx)}>Split</button>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {splitting && <SplitDialog data={data} tx={splitting} onClose={() => setSplitting(null)} />}
    </div>
  )
}
