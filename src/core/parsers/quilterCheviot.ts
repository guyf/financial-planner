// Quilter Cheviot quarterly report: one file covering all ISA accounts.
import { amount, isoDate, pounds } from './text.ts'
import { StatementError, type StatementDocument, type StatementParser } from './types.ts'

const accountOnPage = (page: string) => /\(ISA (\d+)\)/.exec(page)?.[1]

/** Income and fees from the capital and income account pages, which can run over several pages. */
function incomeAndFees(pages: string[]) {
  const totals = new Map<string, { income: number; fees: number }>()
  let current: { income: number; fees: number } | undefined
  for (const page of pages) {
    if (!page.includes('Capital and income account statements')) continue
    const accountId = accountOnPage(page)
    if (accountId) {
      current = { income: 0, fees: 0 }
      totals.set(accountId, current)
    }
    if (!current) continue
    for (const line of page.split('\n')) {
      const first = /£([\d,]+(?:\.\d{2})?)/.exec(line)?.[1]
      if (!first) continue
      if (line.includes('Dividend') || line.includes('Gross interest')) current.income += amount(first)
      if (line.includes('Man Chg')) current.fees += amount(first)
    }
  }
  return totals
}

const cover = ({ pages }: StatementDocument) => (pages[0] ?? '') + (pages[2] ?? '')

export const quilterCheviot: StatementParser = {
  id: 'quilter-cheviot',
  manager: 'QuilterCheviot',
  matches: (document) => /quilter ?cheviot/i.test(cover(document)),
  parse(document) {
    const { pages } = document
    const end = /to (\d{1,2}) (\w+) (\d{4})/.exec(cover(document))
    if (!end) throw new StatementError('The quarter end date was not found')
    const quarterEnd = isoDate(end[3]!, end[2]!, end[1]!)

    // One return figure covers the whole portfolio, so every account gets it.
    const returnPage = pages.find((p) => p.includes('Total return') && p.includes('Capital return') && /Total return\s+[-\d.]+%/.test(p))
    const twrPct = Number(/Total return\s+([-\d.]+)%/.exec(returnPage ?? '')?.[1] ?? 0)

    const closing = new Map<string, number>()
    for (const page of pages) {
      if (!page.includes('Account valuations')) continue
      const accountId = accountOnPage(page)
      const total = /Totals\s+£([\d,]+)/.exec(page)?.[1]
      if (accountId && total) closing.set(accountId, amount(total))
    }
    const statements = incomeAndFees(pages)

    return [...closing]
      .filter(([, closingValue]) => closingValue !== 0)
      .map(([accountId, closingValue]) => {
        // The report gives no opening value, so it is worked back from the return.
        const growth = 1 + twrPct / 100
        const openingValue = growth !== 0 ? pounds(closingValue / growth) : 0
        return {
          accountId,
          quarterEnd,
          openingValue,
          closingValue,
          netContributions: 0,
          realisedGains: 0,
          unrealisedGains: pounds(closingValue - openingValue),
          incomeReceived: pounds(statements.get(accountId)?.income ?? 0),
          fees: pounds(statements.get(accountId)?.fees ?? 0),
          twrPct,
        }
      })
  },
}
