// The category on a transaction row: a coloured tag that opens a searchable list.
import { useEffect, useRef, useState } from 'react'
import type { TransactionView } from '../../../../shared/api.ts'
import { CategoryPill } from '../CategoryPill.tsx'
import type { Category, Lookups } from './lookups.ts'

const LIST_HEIGHT = 330
const LIST_WIDTH = 260

export function CategoryPicker({ data, current, suggestions, isCredit, onSelect, label }: {
  data: Lookups
  current: Category | undefined
  suggestions: TransactionView['suggestions']
  /** Income categories are only offered for money coming in. */
  isCredit: boolean
  onSelect: (id: string) => void
  label: string
}) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const [search, setSearch] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const typeCodes = data.categoryTypes.map((t) => t.code)

  // The list is positioned on the screen, so a scrolling table cannot cut it off.
  function toggle() {
    if (at) return close()
    const box = button.current!.getBoundingClientRect()
    const below = box.bottom + LIST_HEIGHT < window.innerHeight
    setAt({
      top: below ? box.bottom + 4 : Math.max(8, box.top - LIST_HEIGHT - 4),
      left: Math.max(8, Math.min(box.left, window.innerWidth - LIST_WIDTH - 8)),
    })
  }
  function close() {
    setAt(null)
    setSearch('')
  }

  useEffect(() => {
    if (!at) return
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('scroll', outside, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', close)
    }
  }, [at])

  const offered = data.categories.filter(
    (c) => (isCredit || c.role !== 'income') && c.label.toLowerCase().includes(search.toLowerCase()),
  )
  const suggested = suggestions.flatMap((s) => data.category.get(s.categoryId) ?? [])
  const option = (c: Category, keyPrefix = '') => (
    <button key={keyPrefix + c.id} type="button" role="option" aria-selected={c.id === current?.id}
      className={`flex w-full items-center px-3 py-1.5 text-left hover:bg-indigo-50 ${c.id === current?.id ? 'bg-gray-50' : ''}`}
      onClick={() => { close(); button.current?.focus(); onSelect(c.id) }}>
      <CategoryPill label={c.label} typeCode={c.typeCode} typeCodes={typeCodes} striped={c.role === 'uncategorised'} />
    </button>
  )
  const heading = (text: string) => <p className="px-3 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400">{text}</p>

  return (
    <div ref={root} className="inline-block text-left" onKeyDown={(e) => { if (e.key === 'Escape' && at) { close(); button.current?.focus() } }}>
      <button ref={button} type="button" aria-haspopup="listbox" aria-expanded={at !== null} aria-label={label} onClick={toggle}
        className="flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs hover:border-gray-300">
        {current
          ? <CategoryPill label={current.label} typeCode={current.typeCode} typeCodes={typeCodes} striped={current.role === 'uncategorised'} />
          : <span className="italic text-gray-400">Choose a category</span>}
        <span aria-hidden="true" className="text-[10px] text-gray-400">▾</span>
      </button>
      {at && (
        <div className="fixed z-50 rounded-lg border border-gray-200 bg-white text-xs shadow-lg" style={{ top: at.top, left: at.left, width: LIST_WIDTH }}>
          <div className="border-b border-gray-100 p-2">
            <input autoFocus type="text" aria-label="Search categories" placeholder="Search categories…" value={search} onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded border border-gray-200 px-2 py-1 outline-none focus:border-indigo-400" />
          </div>
          <div role="listbox" className="max-h-72 overflow-y-auto py-1">
            {!search && suggested.length > 0 && <>{heading('Suggestions')}{suggested.map((c) => option(c, 'suggested-'))}</>}
            {data.categoryTypes.map((type) => {
              const inType = offered.filter((c) => c.typeCode === type.code)
              return inType.length > 0 && <div key={type.code}>{heading(type.label)}{inType.map((c) => option(c))}</div>
            })}
            {offered.length === 0 && <p className="px-3 py-3 text-center text-gray-400">No categories found</p>}
          </div>
        </div>
      )}
    </div>
  )
}
