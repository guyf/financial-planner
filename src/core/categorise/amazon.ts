// Amazon charges the card for each shipment, and sometimes combines several into
// one charge. A charge is matched against sums of one to three shipments sent in
// the days before it, so the model can be told what was actually bought.
import type { Shipment } from './types.ts'

export const MATCH_WINDOW_DAYS = 8
const MAX_SHIPMENTS = 3

export function isAmazon(merchantName: string | null, remittanceInfo: string | null = null): boolean {
  return /AMAZON|AMZN/i.test(`${merchantName ?? ''} ${remittanceInfo ?? ''}`)
}

function* combinations<T>(items: T[], size: number, from = 0): Generator<T[]> {
  if (size === 0) {
    yield []
    return
  }
  for (let i = from; i <= items.length - size; i++) {
    for (const rest of combinations(items, size - 1, i + 1)) yield [items[i]!, ...rest]
  }
}

/** The fewest shipments, up to three, that add up to the charge to within a penny. */
export function matchShipments(shipments: Shipment[], targetPence: number): Shipment[] | null {
  for (let size = 1; size <= MAX_SHIPMENTS; size++) {
    for (const combination of combinations(shipments, size)) {
      const total = combination.reduce((sum, s) => sum + s.amountPence, 0)
      if (Math.abs(total - targetPence) <= 1) return combination
    }
  }
  return null
}

export function shipmentWindowStart(bookingDate: string): string {
  const date = new Date(`${bookingDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - MATCH_WINDOW_DAYS)
  return date.toISOString().slice(0, 10)
}

export function itemsForCharge(shipments: Shipment[], bookingDate: string, amountPence: number): string[] | null {
  const from = shipmentWindowStart(bookingDate)
  const recent = shipments.filter((s) => s.shipDate >= from && s.shipDate <= bookingDate)
  return matchShipments(recent, Math.abs(amountPence))?.flatMap((s) => s.items) ?? null
}
