// W1M (London & Capital) quarterly valuation: one account per file. The filename
// gives the account number and date: "<account>~^<day> <month number> <year> ….pdf".
import { amount, findPage, isoDate } from './text.ts'
import { StatementError, type StatementParser } from './types.ts'

const NUMBER = String.raw`(-?\(?[\d,]+(?:\.\d+)?\)?)`
const columns = (count: number) => Array(count).fill(NUMBER).join(String.raw`\s+`)

/** The quarter-to-date figure, which is the second of three columns. */
function quarterFigure(text: string, label: string): number | null {
  const match = new RegExp(String.raw`${label}\s+${columns(3)}`).exec(text)
  return match ? amount(match[2]!) : null
}

function required(text: string, label: string): number {
  const value = quarterFigure(text, label)
  if (value === null) throw new StatementError(`"${label}" was not found`)
  return value
}

export const w1mQuarterly: StatementParser = {
  id: 'w1m-quarterly',
  manager: 'W1M',
  matches: ({ filename }) => filename.includes('~^'),
  parse({ filename, pages }) {
    const [accountId, rest = ''] = filename.split('~^')
    const [day, month, year] = rest.trim().split(/\s+/)
    if (!accountId || !day || !month || !year || !/^\d{4}$/.test(year)) {
      throw new StatementError('The filename does not give the account and date')
    }
    const detail = findPage(pages, 'Net Contributions/Withdrawals', 'Beginning Portfolio Value')
    if (!detail) throw new StatementError('The portfolio overview page was not found')
    const returns = new RegExp(String.raw`Time Weighted Return \(%\)\s+${columns(4)}`).exec(pages[1] ?? '')
    if (!returns) throw new StatementError('The time-weighted return was not found')

    return [
      {
        accountId,
        quarterEnd: isoDate(year, month, day),
        openingValue: required(detail, 'Beginning Portfolio Value'),
        closingValue: required(detail, 'Portfolio Ending Value'),
        netContributions: required(detail, 'Net Contributions/Withdrawals'),
        realisedGains: required(detail, 'Realised Gains'),
        unrealisedGains: required(detail, 'Unrealised Gains'),
        incomeReceived: required(detail, 'Income Received'),
        // Either line can be absent in some quarters.
        fees: (quarterFigure(detail, 'Safe Custody(?! Fee)') ?? 0) + (quarterFigure(detail, 'Safe Custody Fee') ?? 0),
        twrPct: amount(returns[2]!),
      },
    ]
  },
}
