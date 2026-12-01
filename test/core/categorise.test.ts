// Everything here is invented.
import { describe, expect, it, vi } from 'vitest'
import { isAmazon, itemsForCharge, matchShipments } from '../../src/core/categorise/amazon'
import { parseAmazonCsv, parseCsv } from '../../src/core/categorise/amazonCsv'
import { decide, type DecisionContext } from '../../src/core/categorise/decide'
import { systemPrompt } from '../../src/core/categorise/prompt'
import type { CategoryOption, ModelAnswer, PendingTransaction } from '../../src/core/categorise/types'

const category = (id: string, label: string, role: CategoryOption['role'] = null): CategoryOption => ({
  id, label, role, typeCode: 'LIVE', typeLabel: 'Living',
})
const categories = [category('food', 'Food'), category('home', 'Home'), category('fun', 'Fun'), category('none', 'Uncategorised', 'uncategorised')]

const tx = (changes: Partial<PendingTransaction> = {}): PendingTransaction => ({
  id: 't', accountLabel: 'main', accountName: 'Main', accountTypeCode: 'LIVE', bookingDate: '2030-01-10',
  amountPence: -1_000, merchantName: 'CORNER SHOP', remittanceInfo: null, ...changes,
})

function context(answer: ModelAnswer | null, changes: Partial<DecisionContext> = {}) {
  const askModel = vi.fn<DecisionContext['askModel']>(async () => answer)
  const base: DecisionContext = { categories, rules: [], memoryFor: () => undefined, shipments: [], askModel, ...changes }
  return { ...base, askModel }
}
const sure: ModelAnswer = { category: 'LIVE: Food', confidence: 0.95, alternatives: ['LIVE: Home'] }

describe('decide', () => {
  it('applies a fixed rule first, whatever the case, without asking the model', async () => {
    const c = context(sure, { rules: [{ matchText: 'savings bank', categoryId: 'fun' }] })
    expect(await decide(tx({ remittanceInfo: 'To SAVINGS BANK' }), c)).toMatchObject({ categoryId: 'fun', needsReview: false })
    expect(c.askModel).not.toHaveBeenCalled()
  })

  it.each([
    ['user', 0.1, true],
    ['llm', 0.9, true],
    ['llm', 0.89, false],
  ] as const)('reuses a %s merchant mapping with confidence %s: %s', async (source, confidence, reused) => {
    const c = context(sure, { memoryFor: () => ({ categoryId: 'home', source, confidence }) })
    expect((await decide(tx(), c)).categoryId).toBe(reused ? 'home' : 'food')
  })

  it('accepts a confident answer and remembers the merchant', async () => {
    expect(await decide(tx(), context(sure))).toEqual({
      categoryId: 'food', confidence: 0.95, needsReview: false, suggestions: null,
      learn: { merchantName: 'CORNER SHOP', confidence: 0.95 },
    })
  })

  it('flags an unsure answer with up to three other suggestions', async () => {
    const answer = { category: 'LIVE: Food', confidence: 0.84, alternatives: ['LIVE: Food', 'LIVE: Home', 'LIVE: Home', 'Nonsense', 'LIVE: Fun'] }
    const result = await decide(tx(), context(answer))
    expect(result).toMatchObject({ needsReview: true, learn: null })
    expect(result.suggestions?.map((s) => s.categoryId)).toEqual(['home', 'fun'])
  })

  it.each([null, { category: 'LIVE: Invented', confidence: 1, alternatives: [] }])(
    'falls back to the account’s uncategorised category when the answer is %s',
    async (answer) => {
      expect(await decide(tx(), context(answer))).toMatchObject({ categoryId: 'none', needsReview: true })
      expect((await decide(tx({ accountTypeCode: null }), context(answer))).categoryId).toBeNull()
    },
  )

  it('tells the model what an Amazon charge bought, and learns nothing about the merchant', async () => {
    const c = context(sure, {
      memoryFor: () => ({ categoryId: 'fun', source: 'user', confidence: 1 }),
      shipments: [{ shipDate: '2030-01-08', amountPence: 1_000, items: ['Kettle'] }],
    })
    expect(await decide(tx({ merchantName: 'AMZN Mktp' }), c)).toMatchObject({ categoryId: 'food', learn: null })
    expect(c.askModel.mock.calls[0]![0]).toContain('Amazon items in this charge: Kettle')
  })
})

describe('Amazon matching', () => {
  const shipment = (amountPence: number, shipDate = '2030-01-08') => ({ shipDate, amountPence, items: [`${amountPence}`] })

  it('prefers the fewest shipments, allows a penny, and stops at three', () => {
    const all = [shipment(600), shipment(400), shipment(1_001)]
    expect(matchShipments(all, 1_000)?.map((s) => s.amountPence)).toEqual([1_001])
    expect(matchShipments(all.slice(0, 2), 1_000)).toHaveLength(2)
    expect(matchShipments(Array(4).fill(shipment(250)), 1_000)).toBeNull()
  })

  it('only looks at the eight days up to the charge', () => {
    expect(itemsForCharge([shipment(500, '2030-01-01'), shipment(500, '2030-01-11')], '2030-01-10', -500)).toBeNull()
    expect(itemsForCharge([shipment(500, '2030-01-02')], '2030-01-10', -500)).toEqual(['500'])
  })

  it('recognises Amazon from either field', () => {
    expect([isAmazon('Amazon.co.uk'), isAmazon(null, 'AMZN 123'), isAmazon('Shop')]).toEqual([true, true, false])
  })
})

describe('Amazon order files', () => {
  it('reads quoted fields holding commas, quotes and new lines', () => {
    expect(parseCsv('\uFEFFa,b\r\n"1,2","say ""hi""\nthere"\r\n')).toEqual([{ a: '1,2', b: 'say "hi"\nthere' }])
  })

  it('groups a retail shipment and counts its shipping once', () => {
    const csv = [
      'Order ID,Ship Date,Order Date,Total Amount,Shipping Charge,Original Quantity,Product Name',
      "A,2030-01-02T10:00:00Z,2030-01-01,10.00,'2.50',1,Tea",
      'A,2030-01-02T10:00:00Z,2030-01-01,5.00,2.50,3,Cups',
      'B,Not Available,2030-01-03,0,0,1,Free',
    ].join('\n')
    expect(parseAmazonCsv(csv)).toEqual([
      { orderId: 'A', shipDate: '2030-01-02', amountPence: 1_750, items: ['Tea', 'x3 Cups'], source: 'retail' },
    ])
  })

  it('reads digital orders and refuses other files', () => {
    const csv = 'Digital Order Item ID,Order Date,Price,Product Name\nD1,2030-02-01,3.99,Film\nD2,2030-02-01,0,Free'
    expect(parseAmazonCsv(csv)).toMatchObject([{ orderId: 'D1', amountPence: 399, items: ['[digital] Film'] }])
    expect(() => parseAmazonCsv('Name,Value\nx,1')).toThrow('not an Amazon')
  })
})

describe('systemPrompt', () => {
  it('lists the household’s categories, notes and past decisions', () => {
    const prompt = systemPrompt(categories, 'Bakery is Food.', [{ merchantName: 'DELI', categoryId: 'food', corrected: true }])
    expect(prompt).toContain('- LIVE: Home')
    expect(prompt).toContain('Bakery is Food.')
    expect(prompt).toContain('[corrected] "DELI" is LIVE: Food')
  })
})
