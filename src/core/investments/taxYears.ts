/** The UK tax year (6 April to 5 April) containing a YYYY-MM-DD date, e.g. "2030/31". */
export function ukTaxYear(date: string): string {
  const year = Number(date.slice(0, 4))
  const start = date.slice(5) >= '04-06' ? year : year - 1
  return `${start}/${String(start + 1).slice(-2)}`
}
