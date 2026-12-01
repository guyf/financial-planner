// Stops secrets and personal data reaching this public repo.
//   node scripts/scan.mjs            staged changes (pre-commit hook)
//   node scripts/scan.mjs --history  every file version and commit in the history
// Strings that are private to you go in a denylist OUTSIDE the repo, one per line:
//   ~/.config/financial-planner/denylist.txt  (or set PLANNER_DENYLIST)
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 })

const PATTERNS = {
  'JSON web token': /eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/,
  'API key': /\b(sk-ant-|sk-proj-|sb_secret_|ghp_|github_pat_|AKIA)[\w-]{12,}/,
  'private key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'assigned secret': /(SECRET|TOKEN|API_KEY|PASSWORD|SERVICE_ROLE_KEY)\s*[=:]\s*["']?[A-Za-z0-9+/_-]{24,}/,
  IBAN: /\bGB\d{2}[A-Z]{4}\d{14}\b/,
}
const FORBIDDEN_FILES = /(^|\/)(\.env|\.dev\.vars)(\.(?!example$)[^/]*)?$|\.(pdf|csv|xlsx|sqlite|db|pem|key)$/i

// Whole words only, so a short first name does not flag a longer word containing it.
function wholeWord(term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`)
}

const denylistPath = process.env.PLANNER_DENYLIST ?? join(homedir(), '.config/financial-planner/denylist.txt')
const denylist = existsSync(denylistPath)
  ? readFileSync(denylistPath, 'utf8')
      .split('\n')
      .map((line) => line.trim().toLowerCase())
      .filter((line) => line && !line.startsWith('#'))
      .map(wholeWord)
  : []
if (denylist.length === 0) console.warn(`scan: no private denylist at ${denylistPath}; checking generic patterns only`)

const problems = new Set()
// Findings name the file and the rule, never the matching text.
function check(where, text, { path = true } = {}) {
  if (path && FORBIDDEN_FILES.test(where)) problems.add(`${where}: this kind of file must not be committed`)
  if (where !== 'package-lock.json') {
    for (const [name, pattern] of Object.entries(PATTERNS)) {
      if (pattern.test(text)) problems.add(`${where}: looks like it contains a ${name}`)
    }
  }
  const haystack = `${where}\n${text}`.toLowerCase()
  denylist.forEach((term, i) => {
    if (term.test(haystack)) problems.add(`${where}: matches denylist entry ${i + 1}`)
  })
}

if (process.argv.includes('--history')) {
  const seen = new Set()
  for (const line of git('rev-list', '--objects', '--all').split('\n')) {
    const [id, ...rest] = line.split(' ')
    const path = rest.join(' ')
    if (!path || seen.has(`${id} ${path}`) || git('cat-file', '-t', id).trim() !== 'blob') continue
    seen.add(`${id} ${path}`)
    check(path, git('cat-file', '-p', id))
  }
  // Commit messages and authors are public too.
  check('commit metadata', git('log', '--all', '--format=%ae %ce%n%B'), { path: false })
} else {
  for (const path of git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean)) {
    check(path, git('show', `:${path}`))
  }
}

if (problems.size > 0) {
  console.error([...problems].join('\n'))
  process.exit(1)
}
console.log('scan: clean')
