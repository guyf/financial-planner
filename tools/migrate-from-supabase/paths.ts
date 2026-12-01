import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'

/** Real financial data must never be somewhere git could pick it up. */
export function insideGitRepo(path: string): boolean {
  let folder = path
  while (!existsSync(folder)) folder = dirname(folder)
  try {
    return execFileSync('git', ['-C', folder, 'rev-parse', '--is-inside-work-tree'], { stdio: 'pipe' }).toString().trim() === 'true'
  } catch {
    return false
  }
}
