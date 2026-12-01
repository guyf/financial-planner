// W1M "Formal Valuation": one file covering several portfolios, named rather than
// numbered. The names are matched to account IDs through the aliases setting.
import { amount, isoDate, pounds } from './text.ts'
import { StatementError, type StatementParser } from './types.ts'

const MONEY = String.raw`£([\d,]+(?:\.\d{2})?)`
const find = (text: string, pattern: string) => new RegExp(pattern).exec(text)

export const w1mFormal: StatementParser = {
  id: 'w1m-formal',
  manager: 'W1M',
  matches: ({ pages }) => pages.slice(0, 3).some((page) => page.toLowerCase().includes('w1m.com')),
  parse({ pages }, { aliases }) {
    const period = /(\d{1,2})\s+(\w+)\s+(\d{4})\s*[—–-]+\s*(\d{1,2})\s+(\w+)\s+(\d{4})/.exec(pages[0] ?? '')
    if (!period) throw new StatementError('The quarter dates were not found on the cover page')
    const quarterEnd = isoDate(period[6]!, period[5]!, period[4]!)
    const performance = pages.filter(
      (page) => page.includes('Total Portfolio') && page.includes('Start value') && page.includes('End value'),
    )
    if (performance.length && !Object.keys(aliases).length) {
      throw new StatementError('No portfolio names are set up for this layout')
    }

    return performance.flatMap((page) => {
      const name = Object.keys(aliases).find((alias) => page.includes(alias))
      const opening = find(page, String.raw`Start value[^\n]*` + MONEY)
      const closing = find(page, String.raw`End value[^\n]*` + MONEY)
      if (!name || !opening || !closing) return []

      const openingValue = amount(opening[1]!)
      const closingValue = amount(closing[1]!)
      const cashIn = find(page, String.raw`Cash in\s+` + MONEY)
      // "Cash out (including management fees of -£1.00) -£1.00"
      const withFees = find(page, `management fees of -${MONEY}\\)\\s+-?${MONEY}`)
      const cashOutOnly = withFees ? null : find(page, String.raw`Cash out[^\n]*-` + MONEY)
      const fees = withFees ? amount(withFees[1]!) : 0
      const cashOut = withFees ? amount(withFees[2]!) : cashOutOnly ? amount(cashOutOnly[1]!) : 0
      // Fees leave the account but are not a withdrawal.
      const netContributions = pounds((cashIn ? amount(cashIn[1]!) : 0) - (cashOut - fees))

      const change = find(page, String.raw`Appreciation/Depreciation\*?\s+(-?)` + MONEY)
      return [
        {
          accountId: aliases[name]!,
          quarterEnd,
          openingValue,
          closingValue,
          netContributions,
          realisedGains: 0,
          unrealisedGains: change
            ? (change[1] === '-' ? -1 : 1) * amount(change[2]!)
            : pounds(closingValue - openingValue - netContributions - fees),
          incomeReceived: 0,
          fees,
          twrPct: Number(find(page, String.raw`Total Return \(Net\)\s+([-\d.]+)`)?.[1] ?? 0),
        },
      ]
    })
  },
}
