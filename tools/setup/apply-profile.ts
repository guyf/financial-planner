// Turns a household profile into SQL for an empty database. It changes nothing by itself.
//   node tools/setup/apply-profile.ts --profile .planner/profile.json --out .planner/profile.sql
// Then load it: npx wrangler d1 execute DB --local --file .planner/profile.sql   (or --remote, once the tables exist)
// Loading into a database that already holds these rows fails at the first duplicate, rather than mixing the two.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { statements } from '../migrate-from-supabase/sql.ts'
import { profileSchema, profileTables } from './profile.ts'

const { values } = parseArgs({ options: { profile: { type: 'string' }, out: { type: 'string' } } })
if (!values.profile || !values.out) throw new Error('Usage: apply-profile.ts --profile <file.json> --out <file.sql>')

const out = resolve(values.out)
// The SQL holds personal figures. It may only be written where git ignores it.
try {
  execFileSync('git', ['check-ignore', '--quiet', out], { cwd: dirname(resolve(values.profile)) })
} catch {
  throw new Error('--out must be a file that git ignores, such as .planner/profile.sql')
}

const profile = profileSchema.parse(JSON.parse(readFileSync(values.profile, 'utf8')))
const tables = profileTables(profile, new Date().toISOString())
const sql = statements(tables)
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${sql.join('\n')}\n`, { mode: 0o600 })

for (const [table, rows] of tables) console.log(`${table}: ${rows.length}`)
console.log(`\n${sql.length} statements written to ${values.out}`)
