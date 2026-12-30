// Reads a pasted list of split parts. Each line is a date, an amount and a description,
// separated by tabs, commas or spaces. The date is not used: parts keep the original's date.
// Lines without a date are still read, as a description and an amount.

export interface PastedPart { description: string; amountPence: number }

// An amount at the end of a comma-separated line, which may itself have thousands commas.
// A thousands comma, as in "1,250", is never taken as the separator.
const TRAILING_AMOUNT = /^(.*?)(?!(?<=\d),\d{3}(?!\d)),\s*("?-?\s*£?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"?)$/

const unquote = (field: string) => {
  const text = field.trim()
  return text.length > 1 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1).replaceAll('""', '"').trim() : text
}

const AMOUNT = /^-?\s*£?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/
// Text copied from a web page or PDF often has only spaces, so this insists on a £ or pence.
const AFTER_SPACE = /^(.*?\S)\s+(-?£\s*[\d,]+(?:\.\d+)?|-?[\d,]*\d\.\d{2})$/

/** For lines with other columns: the last one that is an amount, described by what comes before it. */
function fromCells(cells: string[]): [string, string] | null {
  const at = cells.findLastIndex((cell) => AMOUNT.test(cell))
  if (at < 0) return null
  const others = at > 0 ? cells.slice(0, at) : cells.slice(1)
  return [others.join(' '), cells[at]!]
}

// 28/12/2026, 28-12-26, 2026-12-28, 28 Dec 2026 or 28-Dec.
const DATE = String.raw`"?(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}[ -][A-Za-z]{3,9}(?:[ -](?:\d{4}|\d{2}(?![.,\d])))?)"?`
const SEPARATOR = String.raw`(?:\s*[,\t]\s*|\s+)`
const DATE_FIRST = new RegExp(String.raw`^${DATE}${SEPARATOR}("?-?\s*£?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"?)${SEPARATOR}(.+)$`)

function fields(line: string): [string, string] | null {
  const dated = DATE_FIRST.exec(line)
  if (dated) return [unquote(dated[2]!.replace(/[,\s]+$/, '').replaceAll('\t', ' ')), unquote(dated[1]!)]
  if (line.includes('\t')) return fromCells(line.split('\t').map(unquote).filter(Boolean))
  const trimmed = line.replace(/[,\s]+$/, '')
  const match = TRAILING_AMOUNT.exec(trimmed)
  if (match) return [unquote(match[1]!), unquote(match[2]!)]
  const spaced = AFTER_SPACE.exec(trimmed)
  if (spaced) return [spaced[1]!, spaced[2]!]
  return fromCells(trimmed.split(/,(?!\d{3}(?!\d))/).map(unquote).filter(Boolean))
}

/** Lines without both a description and a non-zero amount, such as headings, are skipped. */
export function pastedParts(text: string): PastedPart[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const found = fields(line.trim())
    if (!found) return []
    const [description, amount] = found
    const amountPence = Math.round(Math.abs(Number(amount.replace(/[£,\s]/g, ''))) * 100)
    return description && amountPence ? [{ description: description.slice(0, 200), amountPence }] : []
  })
}
