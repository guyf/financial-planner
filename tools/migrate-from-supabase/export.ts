// Saves a private copy of the old Supabase data. It only reads from Supabase.
//   node tools/migrate-from-supabase/export.ts --env <old .env file> --out <folder outside any git repo>
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fetchRows, parseSource, schemaDifferences, TABLES, VIEWS } from './lib.ts'

const { values } = parseArgs({ options: { env: { type: 'string' }, out: { type: 'string' } } })
if (!values.env || !values.out) throw new Error('Usage: export.ts --env <file> --out <folder>')
const out = resolve(values.out)

/** The export is real financial data, so it must never be somewhere git could pick it up. */
function insideGitRepo(path: string): boolean {
  let folder = path
  while (!existsSync(folder)) folder = dirname(folder)
  try {
    return execFileSync('git', ['-C', folder, 'rev-parse', '--is-inside-work-tree'], { stdio: 'pipe' }).toString().trim() === 'true'
  } catch {
    return false
  }
}
if (insideGitRepo(out)) throw new Error('--out must be outside any git repository')
if (existsSync(out)) throw new Error('--out already exists: each export is a new, frozen folder')

const source = parseSource(readFileSync(values.env, 'utf8'))
const differences = await schemaDifferences(source)

mkdirSync(out, { recursive: true, mode: 0o700 })
const write = (name: string, value: unknown) => {
  const text = JSON.stringify(value)
  writeFileSync(join(out, name), text, { mode: 0o600, flag: 'wx' })
  return createHash('sha256').update(text).digest('hex')
}

const files: Record<string, { rows: number; sha256: string }> = {}
for (const spec of [...TABLES, ...VIEWS]) {
  const rows = await fetchRows(source, spec)
  files[spec.name] = { rows: rows.length, sha256: write(`${spec.name}.json`, rows) }
  console.log(`${spec.name}: ${rows.length} rows`)
}
write('manifest.json', { exportedAt: new Date().toISOString(), files, schemaDifferences: differences })

console.log(differences.length ? `\nSchema differences:\n${differences.join('\n')}` : '\nSchema matches the migrations.')
