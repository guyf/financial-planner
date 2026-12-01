// Loads a frozen export from disk and checks it has not changed since it was made.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TABLES, VIEWS } from './lib.ts'
import type { ExportTables } from './transform.ts'

export function loadExport(folder: string): { tables: ExportTables; exportedAt: string } {
  const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as {
    exportedAt: string
    files: Record<string, { rows: number; sha256: string }>
  }
  const tables: ExportTables = {}
  for (const { name } of [...TABLES, ...VIEWS]) {
    const content = readFileSync(join(folder, `${name}.json`), 'utf8')
    if (createHash('sha256').update(content).digest('hex') !== manifest.files[name]?.sha256) {
      throw new Error(`${name}.json has changed since the export`)
    }
    tables[name] = JSON.parse(content)
  }
  return { tables, exportedAt: manifest.exportedAt }
}
