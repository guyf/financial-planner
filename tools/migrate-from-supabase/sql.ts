// Writes rows as SQL that D1 will accept. D1 limits one statement to 100,000 bytes.
import type { NewRow, Value } from './transform.ts'

export const MAX_STATEMENT_BYTES = 90_000
const bytes = (text: string) => new TextEncoder().encode(text).length

export function literal(value: Value): string {
  if (value === null) return 'null'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('A number is not finite')
    return String(value)
  }
  if (value.includes('\0')) throw new Error('A value contains a null character')
  return `'${value.replaceAll("'", "''")}'`
}

function insert(table: string, row: NewRow): string {
  return `insert into ${table} (${Object.keys(row).join(', ')}) values (${Object.values(row).map(literal).join(', ')});`
}

/** A long document is inserted empty, then filled a piece at a time. */
function documentStatements(row: NewRow, pieceLength: number): string[] {
  // Splitting by code points never cuts a character in half.
  const characters = Array.from(String(row.content))
  const statements = [insert('documents', { ...row, content: '' })]
  for (let at = 0; at < characters.length; at += pieceLength) {
    const piece = characters.slice(at, at + pieceLength).join('')
    statements.push(`update documents set content = content || ${literal(piece)} where name = ${literal(row.name!)};`)
  }
  return statements
}

export function statements(tables: [string, NewRow[]][], pieceLength = 10_000): string[] {
  const result = tables.flatMap(([table, rows]) =>
    rows.flatMap((row) => (table === 'documents' ? documentStatements(row, pieceLength) : [insert(table, row)])),
  )
  for (const statement of result) {
    if (bytes(statement) > MAX_STATEMENT_BYTES) {
      throw new Error(`A row for ${statement.split(' ')[2]} is too large for one statement`)
    }
  }
  return result
}
