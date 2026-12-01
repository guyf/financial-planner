// Reads the order history files from an Amazon "Request your data" export.

export interface ImportedShipment {
  orderId: string
  shipDate: string
  amountPence: number
  items: string[]
  source: 'retail' | 'digital'
}

/** Comma-separated values, with quoted fields that may hold commas, quotes and new lines. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  // Amazon's files start with a byte order mark.
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (quoted) {
      if (char !== '"') field += char
      else if (source[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += char
  }
  if (field !== '' || row.length) rows.push([...row, field])

  const [header = [], ...body] = rows
  return body
    .filter((cells) => cells.some((cell) => cell !== ''))
    .map((cells) => Object.fromEntries(header.map((name, i) => [name, cells[i] ?? ''])))
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const pence = (text: string | undefined) => {
  const value = Number((text ?? '').trim().replace(/^'+|'+$/g, ''))
  return Number.isFinite(value) ? Math.round(value * 100) : 0
}
const day = (text: string | undefined) => (text ?? '').slice(0, 10)
const product = (row: Record<string, string>) => (row['Product Name'] || '?').slice(0, 100)

/** One shipment per order and date, with the shipping charge counted once. */
function retail(rows: Record<string, string>[]): ImportedShipment[] {
  const shipments = new Map<string, ImportedShipment & { shippingPence: number }>()
  for (const row of rows) {
    const shipDate = DATE.test(day(row['Ship Date'])) ? day(row['Ship Date']) : day(row['Order Date'])
    const orderId = row['Order ID']
    if (!DATE.test(shipDate) || !orderId) continue
    const key = JSON.stringify([orderId, shipDate])
    const shipment = shipments.get(key) ?? {
      orderId, shipDate, amountPence: 0, shippingPence: 0, items: [], source: 'retail' as const,
    }
    shipments.set(key, shipment)
    shipment.amountPence += pence(row['Total Amount'])
    shipment.shippingPence = Math.max(shipment.shippingPence, pence(row['Shipping Charge']))
    const quantity = row['Original Quantity'] || '1'
    shipment.items.push((quantity === '1' ? '' : `x${quantity} `) + product(row))
  }
  return [...shipments.values()]
    .map(({ shippingPence, ...s }) => ({ ...s, amountPence: s.amountPence + shippingPence }))
    .filter((s) => s.amountPence > 0)
}

function digital(rows: Record<string, string>[]): ImportedShipment[] {
  return rows.flatMap((row) => {
    const shipDate = day(row['Order Date'])
    const amountPence = pence(row.Price)
    if (!DATE.test(shipDate) || amountPence <= 0) return []
    return [{
      orderId: row['Digital Order Item ID'] || `digital-${shipDate}-${amountPence}`,
      shipDate, amountPence, items: [`[digital] ${product(row)}`], source: 'digital' as const,
    }]
  })
}

export class UnrecognisedCsv extends Error {}

export function parseAmazonCsv(text: string): ImportedShipment[] {
  const rows = parseCsv(text)
  const columns = new Set(Object.keys(rows[0] ?? {}))
  if (columns.has('Order ID') && columns.has('Total Amount')) return retail(rows)
  if (columns.has('Digital Order Item ID') && columns.has('Price')) return digital(rows)
  throw new UnrecognisedCsv('This is not an Amazon order history file')
}
