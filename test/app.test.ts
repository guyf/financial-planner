import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { EXPECTED_MIGRATION } from '../src/db/schema-version'
import { createApp } from '../src/worker/app'

// A dev build on localhost with the bypass on stands in for a signed-in user.
const signedIn = createApp({ isDevBuild: true })
const production = createApp({ isDevBuild: false })
const bindings = () => ({ ...env, DEV_AUTH_BYPASS: 'true' })
const url = (path: string) => `http://localhost${path}`

describe('app', () => {
  it.each(['/', '/api/health', '/assets/app.js'])('refuses %s when login is not configured', async (path) => {
    const response = await production.request(url(path), {}, bindings())
    expect(response.status).toBe(503)
    expect(response.headers.get('Content-Security-Policy')).toContain("default-src 'self'")
  })

  it('reports whether the database is migrated', async () => {
    const before = await signedIn.request(url('/api/health'), {}, bindings())
    expect(await before.json()).toEqual({ user: 'dev@localhost', database: 'migration-needed' })

    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS)

    const after = await signedIn.request(url('/api/health'), {}, bindings())
    expect(await after.json()).toEqual({ user: 'dev@localhost', database: 'ok' })
  })

  it('expects the newest migration file', () => {
    expect(env.TEST_MIGRATIONS.at(-1)?.name).toBe(EXPECTED_MIGRATION)
  })

  it('refuses a cross-site write', async () => {
    const response = await signedIn.request(
      url('/api/health'),
      { method: 'POST', headers: { Origin: 'https://evil.example' } },
      bindings(),
    )
    expect(response.status).toBe(403)
  })

  it('returns JSON for an unknown API path', async () => {
    const response = await signedIn.request(url('/api/nope'), {}, bindings())
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'Not found' })
  })
})
