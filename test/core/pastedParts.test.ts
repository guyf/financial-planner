import { describe, expect, it } from 'vitest'
import { pastedParts } from '../../src/core/spend/pastedParts.ts'

const part = (description: string, amountPence: number) => ({ description, amountPence })

describe('pastedParts', () => {
  it('reads comma-separated lines', () => {
    expect(pastedParts('Garden gloves, 8.99\nSeeds,£2\n')).toEqual([part('Garden gloves', 899), part('Seeds', 200)])
  })

  it('reads tab-separated lines, keeping commas in the description and amount', () => {
    expect(pastedParts('Gloves, large\t£8.99\r\nShed\t1,250.00')).toEqual([part('Gloves, large', 899), part('Shed', 125000)])
  })

  it('takes the last column as the amount', () => {
    expect(pastedParts('Seeds\t\t3.50\nPots,small,4')).toEqual([part('Seeds', 350), part('Pots,small', 400)])
  })

  it('handles thousands separators and quoted CSV fields', () => {
    expect(pastedParts('Shed, £1,250.00\n"Gloves, ""large""","1,000"')).toEqual([part('Shed', 125000), part('Gloves, "large"', 100000)])
  })

  it('skips headings, blank lines and lines without an amount', () => {
    expect(pastedParts('Description,Amount\n\nJust words\nNothing, 0')).toEqual([])
  })

  it('ignores columns after the amount', () => {
    expect(pastedParts('Gloves\t8.99\tGarden\nSeeds, £3.50, Garden\n8.99\tPots')).toEqual([part('Gloves', 899), part('Seeds', 350), part('Pots', 899)])
  })

  it('reads a price after spaces', () => {
    expect(pastedParts('Garden gloves   8.99\nShed £1,250\nSize 4')).toEqual([part('Garden gloves', 899), part('Shed', 125000)])
  })

  it('reads date, amount, description and ignores the date', () => {
    expect(pastedParts('28/12/2026, 8.99, Garden gloves, large\n2026-12-28\t£1,250.00\tShed\n28 Dec 2026 3.50 Seeds\n28-Dec,1,000,Pots\n28 Dec, 12, Size 4')).toEqual([
      part('Garden gloves, large', 899), part('Shed', 125000), part('Seeds', 350), part('Pots', 100000), part('Size 4', 1200),
    ])
  })

  it('skips a heading for the dated layout', () => {
    expect(pastedParts('Date,Amount,Description')).toEqual([])
  })
})
