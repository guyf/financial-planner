// Cazenove Capital quarterly asset statement: one account per file, with the
// account number at the start of the filename, before the first underscore.
import { amount, findPage, isoDate, pounds } from './text.ts'
import { StatementError, type StatementParser } from './types.ts'

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The first figure on the line that starts with this label, or zero. */
function lineFigure(text: string, label: string, pattern: string): number {
  const match = new RegExp(String.raw`^${escape(label)}\s+${pattern}`, 'm').exec(text)
  return match ? amount(match[1]!) : 0
}

export const cazenove: StatementParser = {
  id: 'cazenove',
  manager: 'Cazenove',
  matches: ({ pages }) => findPage(pages, 'Overall Performance', 'Closing Assets') !== undefined,
  parse({ filename, pages }) {
    const accountId = filename.split('_')[0]!
    const performance = findPage(pages, 'Overall Performance', 'Closing Assets')
    if (!performance) throw new StatementError('The overall performance page was not found')
    const date = /Report as at (\d{2})\.(\d{2})\.(\d{4})/.exec(pages[0] ?? '')
    if (!date) throw new StatementError('The report date was not found on the cover page')

    const openingValue = lineFigure(performance, 'Opening Assets', '([-\\d,]+)')
    const closingValue = lineFigure(performance, 'Closing Assets', '([-\\d,]+)')
    const totalReturn = lineFigure(performance, 'Return', '([-\\d,]+)')
    return [
      {
        accountId,
        quarterEnd: isoDate(date[3]!, date[2]!, date[1]!),
        openingValue,
        closingValue,
        // Worked out from the other three, as the net flows table does not read reliably.
        netContributions: pounds(closingValue - openingValue - totalReturn),
        realisedGains: 0,
        unrealisedGains: totalReturn,
        incomeReceived: 0,
        fees: 0,
        twrPct: lineFigure(performance, 'Return %', '([-\\d.]+)%'),
      },
    ]
  },
}
