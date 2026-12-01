// The text of each page of a PDF, rebuilt into lines in reading order.
// The statement parsers expect lines laid out this way.
import { getDocumentProxy } from 'unpdf'

/** Text whose baselines are this close, in points, is on the same line. */
const SAME_LINE = 3
/** A wider gap than this between pieces of text is a space. */
const SPACE_GAP = 1.5

interface Piece {
  text: string
  x: number
  y: number
  width: number
}

export function assembleLines(pieces: Piece[]): string {
  const lines: { y: number; pieces: Piece[] }[] = []
  for (const piece of [...pieces].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.at(-1)
    if (line && Math.abs(line.y - piece.y) <= SAME_LINE) line.pieces.push(piece)
    else lines.push({ y: piece.y, pieces: [piece] })
  }
  return lines
    .map((line) => {
      let text = ''
      let end: number | null = null
      for (const piece of line.pieces.sort((a, b) => a.x - b.x)) {
        if (end !== null && piece.x - end > SPACE_GAP) text += ' '
        text += piece.text
        end = piece.x + piece.width
      }
      return text.replace(/\s+/g, ' ').trim()
    })
    .join('\n')
}

export async function pdfPages(bytes: Uint8Array, maxPages = 200): Promise<string[]> {
  const pdf = await getDocumentProxy(bytes, { verbosity: 0 })
  if (pdf.numPages > maxPages) throw new Error('The PDF has too many pages')
  const pages: string[] = []
  for (let number = 1; number <= pdf.numPages; number++) {
    const { items } = await (await pdf.getPage(number)).getTextContent()
    pages.push(
      assembleLines(
        items.flatMap((item) =>
          'str' in item && item.str.trim()
            ? [{ text: item.str, x: item.transform[4] as number, y: item.transform[5] as number, width: item.width }]
            : [],
        ),
      ),
    )
  }
  return pages
}
