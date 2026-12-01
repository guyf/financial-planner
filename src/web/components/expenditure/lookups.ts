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

export const dateLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

const exact = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })
export const money = (pence: number) => exact.format(pence / 100)
