// Every statement here is invented, laid out the way each parser expects.
import { describe, expect, it } from 'vitest'
import { parseStatement } from '../../src/core/parsers'
import { amount, isoDate } from '../../src/core/parsers/text'
import { assembleLines } from '../../src/worker/integrations/pdfText'

describe('quarterly valuation named by its filename', () => {
  const pages = [
    'Cover',
    'Household Overview\nTime Weighted Return (%) 9.99 2.50 7.00 8.00',
    [
      'Portfolio Overview', 'Beginning Portfolio Value 1.00 10,000.50 3.00', 'Net Contributions/Withdrawals 0.00 (250.00) 0.00',
      'Realised Gains 0 100.25 0', 'Unrealised Gains 0 -50.00 0', 'Income Received 0 12.00 0', 'Safe Custody Fee 0 (3.00) 0',
      'Portfolio Ending Value 0 9,800.75 0',
    ].join('\n'),
  ]

  it('takes the quarter column, and the account and date from the filename', () => {
    expect(parseStatement({ filename: 'AB1~^30 06 2030 Valuation.pdf', pages })).toMatchObject({
      parser: 'w1m-quarterly',
      statements: [{
        accountId: 'AB1', quarterEnd: '2030-06-30', openingValue: 10_000.5, closingValue: 9_800.75, netContributions: -250,
        realisedGains: 100.25, unrealisedGains: -50, incomeReceived: 12, fees: -3, twrPct: 2.5,
      }],
    })
  })

  it('says what is missing', () => {
    expect(() => parseStatement({ filename: 'AB1~^30 06 2030 Valuation.pdf', pages: ['', ''] })).toThrow('overview page')
    expect(() => parseStatement({ filename: 'AB1~^soon.pdf', pages })).toThrow('filename')
  })
})

describe('formal valuation naming its portfolios', () => {
  const pages = [
    'Formal Valuation\n1 April 2030 — 30 June 2030\nwww.w1m.com',
    'Total Portfolio\nSample Portfolio\nStart value 1 April £1,000.00\nEnd value 30 June £1,200.00\nCash in £300.00\n' +
      'Cash out (including management fees of -£10.00) -£110.00\nAppreciation/Depreciation -£5.00\nTotal Return (Net) -0.50 1 2',
  ]
  const aliases = { 'w1m-formal': { 'Sample Portfolio': 'AB2' } }

  it('finds the account by name and leaves fees out of withdrawals', () => {
    expect(parseStatement({ filename: 'q.pdf', pages }, aliases).statements).toMatchObject([
      { accountId: 'AB2', quarterEnd: '2030-06-30', netContributions: 200, fees: 10, unrealisedGains: -5, twrPct: -0.5 },
    ])
  })

  it('needs the portfolio names set up', () => {
    expect(() => parseStatement({ filename: 'q.pdf', pages })).toThrow('portfolio names')
  })
})

describe('asset statement named by account', () => {
  const pages = [
    'Quarterly\nReport as at 31.03.2030',
    'Overall Performance\nOpening Assets 10,000 1\nReturn 400 1\nReturn % 3.9% 1\nClosing Assets 11,000 1',
  ]

  it('works out contributions from the other figures', () => {
    expect(parseStatement({ filename: 'AB3-1_report.pdf', pages })).toMatchObject({
      parser: 'cazenove',
      statements: [{ accountId: 'AB3-1', quarterEnd: '2030-03-31', netContributions: 600, unrealisedGains: 400, twrPct: 3.9 }],
    })
  })
})

describe('report covering several ISAs', () => {
  const pages = [
    'Quilter Cheviot\nQuarterly report', 'Capital return 1.0%\nTotal return 2.5%', '1 April 2030 to 30 June 2030',
    'Account valuations\n(ISA 111)\nTotals £10,250', 'Account valuations\n(ISA 222)\nTotals £0',
    'Capital and income account statements\n(ISA 111)\nDividend £10.00 £900\nISA Man Chg £3.00',
    'Capital and income account statements\ncontinued\nGross interest £1.50',
  ]

  it('skips empty accounts and carries income over to the next page', () => {
    expect(parseStatement({ filename: 'report.pdf', pages }).statements).toEqual([{
      accountId: '111', quarterEnd: '2030-06-30', openingValue: 10_000, closingValue: 10_250, netContributions: 0,
      realisedGains: 0, unrealisedGains: 250, incomeReceived: 11.5, fees: 3, twrPct: 2.5,
    }])
  })
})

describe('reading figures and layouts', () => {
  it('refuses a layout it does not know', () => {
    expect(() => parseStatement({ filename: 'x.pdf', pages: ['Bank letter'] })).toThrow('not recognised')
  })

  it('reads bracketed negatives and named months, and refuses nonsense', () => {
    expect([amount('(1,234.50)'), amount('£12'), isoDate('2030', 'June', '3')]).toEqual([-1234.5, 12, '2030-06-03'])
    expect(() => amount('')).toThrow()
    expect(() => isoDate('2030', 'Juin', '1')).toThrow()
  })

  it('rebuilds lines from positioned text, adding spaces only at real gaps', () => {
    const piece = (text: string, x: number, y: number) => ({ text, x, y, width: text.length * 5 })
    expect(assembleLines([piece('value', 40, 99), piece('Second', 0, 80), piece('Start', 0, 100), piece('d', 65.5, 100)])).toBe(
      'Start valued\nSecond',
    )
  })
})
