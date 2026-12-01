import type { ExpenditureResponse } from '../../../../shared/api.ts'

export type Category = ExpenditureResponse['categories'][number]

/** What the rows of a page need to know about accounts and categories. */
export function lookups(data: ExpenditureResponse) {
  return {
    ...data,
    category: new Map(data.categories.map((c) => [c.id, c])),
    accountName: new Map(data.accounts.map((a) => [a.label, a.name])),
  }
}
export type Lookups = ReturnType<typeof lookups>

const PALETTE = [
  'bg-blue-100 text-blue-800', 'bg-amber-100 text-amber-800', 'bg-green-100 text-green-800',
  'bg-purple-100 text-purple-800', 'bg-pink-100 text-pink-800', 'bg-cyan-100 text-cyan-800',
]
/** A colour for each category type, in the household's own order. */
export const typeColour = (data: Lookups, code: string) =>
  PALETTE[Math.max(0, data.categoryTypes.findIndex((t) => t.code === code)) % PALETTE.length]!

export const dateLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' })
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

const exact = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
export const money = (pence: number) => exact.format(pence / 100)
