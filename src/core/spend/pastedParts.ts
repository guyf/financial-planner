// Reads a pasted list of split parts: a description and an amount on each line,
// separated by a tab (from a spreadsheet) or a comma (typed or CSV).

export interface PastedPart { description: string; amountPence: number }

// An amount at the end of a comma-separated line, which may itself have thousands commas.
const TRAILING_AMOUNT = /^(.*?),\s*("?-?\s*£?\s*-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"?)$/

const unquote = (field: string) => {
  const text = field.trim()
  return text.length > 1 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1).replaceAll('""', '"').trim() : text
}

function fields(line: string): [string, string] | null {
  if (line.includes('\t')) {
    const cells = line.split('\t').map(unquote).filter(Boolean)
    const amount = cells.pop()
    return amount ? [cells.join(' '), amount] : null
  }
  const match = TRAILING_AMOUNT.exec(line.replace(/[,\s]+$/, ''))
  return match ? [unquote(match[1]!), unquote(match[2]!)] : null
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
