// Writes the SQL that loads an export into an empty D1 database.
//   node tools/migrate-from-supabase/build-import.ts --export <folder> --config <file> --out <file.sql>
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { loadExport } from './files.ts'
import { insideGitRepo } from './paths.ts'
import { statements } from './sql.ts'
import { importConfigSchema, transform } from './transform.ts'

const { values } = parseArgs({ options: { export: { type: 'string' }, config: { type: 'string' }, out: { type: 'string' } } })
if (!values.export || !values.config || !values.out) throw new Error('Usage: build-import.ts --export <folder> --config <file> --out <file>')
const out = resolve(values.out)
if (insideGitRepo(dirname(out))) throw new Error('--out must be outside any git repository')

const { tables: source, exportedAt } = loadExport(values.export)
const config = importConfigSchema.parse(JSON.parse(readFileSync(values.config, 'utf8')))
const { tables, keyReport } = transform(source, config, exportedAt)
const sql = statements(tables)

// Loading into a database that already holds data fails, rather than mixing the two.
writeFileSync(out, `${sql.join('\n')}\n`, { mode: 0o600, flag: 'wx' })

for (const [name, rows] of tables) console.log(`${name}: ${rows.length}`)
console.log('\nOld settings:')
for (const [key, fate] of Object.entries(keyReport)) console.log(`  ${key}: ${fate}`)
console.log(`\n${sql.length} statements written`)
