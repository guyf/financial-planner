const whole = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 })

export const gbp = (pounds: number) => whole.format(pounds)
export const gbpFromPence = (pence: number) => whole.format(pence / 100)

/** £1.25m, £40k, £900 */
export function shortGbp(pounds: number): string {
  const size = Math.abs(pounds)
  if (size >= 1_000_000) return `£${(pounds / 1_000_000).toFixed(2)}m`
  if (size >= 1_000) return `£${(pounds / 1_000).toFixed(0)}k`
  return gbp(pounds)
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Mar 30" from 2030-03-31 */
export const monthAndYear = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(2, 4)}`

export const SERIES_COLOURS = [
  '#6366f1', '#22c55e', '#f97316', '#14b8a6', '#a855f7', '#eab308',
  '#ec4899', '#3b82f6', '#84cc16', '#f43f5e', '#06b6d4', '#8b5cf6',
]
