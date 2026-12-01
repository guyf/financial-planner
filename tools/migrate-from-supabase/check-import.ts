// Reconciles a local copy of the imported database with the export it came from.
//   node tools/migrate-from-supabase/check-import.ts --export <folder> --db <file.sqlite>
import { DatabaseSync } from 'node:sqlite'
import { parseArgs } from 'node:util'
import { loadExport } from './files.ts'
import { reconcile } from './reconcile.ts'

const { values } = parseArgs({ options: { export: { type: 'string' }, db: { type: 'string' } } })
if (!values.export || !values.db) throw new Error('Usage: check-import.ts --export <folder> --db <file>')

const db = new DatabaseSync(values.db, { readOnly: true })
const result = await reconcile(loadExport(values.export).tables, async (sql) => db.prepare(sql).all())
console.log(`${result.checked} checks, ${result.problems.length ? 'with problems:' : 'no differences'}`)
for (const problem of result.problems) console.log(`  ${problem}`)
process.exit(result.problems.length ? 1 : 0)
