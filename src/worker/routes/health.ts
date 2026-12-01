import { Hono } from 'hono'
import type { Health } from '../../../shared/health'
import { appliedMigration, EXPECTED_MIGRATION } from '../../db/schema-version'
import type { HonoEnv } from '../app'

export const health = new Hono<HonoEnv>().get('/', async (c) => {
  const applied = await appliedMigration(c.env.DB)
  return c.json<Health>({
    user: c.var.email,
    // A newer database than the code expects is fine: migrations are backward compatible.
    database: applied && applied >= EXPECTED_MIGRATION ? 'ok' : 'migration-needed',
  })
})
