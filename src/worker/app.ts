import { Hono } from 'hono'
import { authenticate } from './auth/access'
import { BadRequest } from './body'
import { todayInLondon } from './clock'
import type { AppEnv } from './env'
import { health } from './routes/health'
import { plannerRoutes } from './routes/planner'
import { statementRoutes } from './routes/statements'
import { isCrossSiteWrite, withSecurityHeaders } from './security'

export type HonoEnv = { Bindings: AppEnv; Variables: { email: string } }

export function createApp({ isDevBuild, today = todayInLondon }: { isDevBuild: boolean; today?: () => string }) {
  const app = new Hono<HonoEnv>()

  app.use(async (c, next) => {
    await next()
    c.res = withSecurityHeaders(c.res, isDevBuild)
  })

  // Applies to everything, static assets included.
  app.use(async (c, next) => {
    const auth = await authenticate(c.req.raw, c.env, { isDevBuild })
    if (!auth.ok) return c.text(auth.message, auth.status)
    if (isCrossSiteWrite(c.req.raw)) return c.text('Cross-site request refused.', 403)
    c.set('email', auth.email)
    await next()
  })

  app.route('/api/health', health)
  app.route('/api', plannerRoutes(today))
  app.route('/api/investments/statements', statementRoutes)
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))
  app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw))

  app.onError((error, c) => {
    if (error instanceof BadRequest) return c.json({ error: 'That request was not valid' }, 400)
    // Details go to the Worker logs, never to the browser.
    console.error(error)
    return c.json({ error: 'Something went wrong' }, 500)
  })

  return app
}
