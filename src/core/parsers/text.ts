import { StatementError } from './types.ts'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** Reads 1,234.56 or (1,234.56) for a negative. */
export function amount(text: string): number {
  const cleaned = text.trim().replaceAll(',', '').replaceAll('£', '')
  const bracketed = cleaned.startsWith('(') && cleaned.endsWith(')')
  const value = Number(bracketed ? cleaned.slice(1, -1) : cleaned)
  if (cleaned === '' || !Number.isFinite(value)) throw new StatementError('A figure could not be read')
  return bracketed ? -value : value
}

export function isoDate(year: string, month: string, day: string): string {
  const number = /^\d+$/.test(month) ? Number(month) : MONTHS.indexOf(month) + 1
  if (number < 1 || number > 12) throw new StatementError('The statement date could not be read')
  return `${year}-${String(number).padStart(2, '0')}-${day.padStart(2, '0')}`
}

export const pounds = (value: number) => Math.round(value * 100) / 100

export function findPage(pages: string[], ...phrases: string[]): string | undefined {
  return pages.find((page) => phrases.every((phrase) => page.includes(phrase)))
}
