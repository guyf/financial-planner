// Builds a small, valid PDF from lines of text, so tests need no real statement.
export function makePdf(pages: string[][]): Uint8Array {
  const escape = (text: string) => text.replace(/[\\()]/g, '\\$&')
  const objects: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']
  const pageIds: number[] = []
  for (const lines of pages) {
    const content = lines
      .map((line, i) => `BT /F1 10 Tf 40 ${780 - i * 14} Td (${escape(line)}) Tj ET`)
      .join('\n')
    const contentId = objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    pageIds.push(
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`),
    )
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`

  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  // Every character used is ASCII, so character offsets are byte offsets.
  return new TextEncoder().encode(pdf)
}
