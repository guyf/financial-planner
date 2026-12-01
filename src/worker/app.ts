import { Hono } from 'hono'
import { authenticate } from './auth/access'
import { BadRequest } from './body'
import { todayInLondon } from './clock'
import type { AppEnv } from './env'
import { claudeClassifier } from './integrations/anthropic'
import { expenditureRoutes } from './routes/expenditure'
import { health } from './routes/health'
import type { ClassifierFor } from './services/categorise'
import { plannerRoutes } from './routes/planner'
import { statementRoutes } from './routes/statements'
import { isCrossSiteWrite, withSecurityHeaders } from './security'

export type HonoEnv = { Bindings: AppEnv; Variables: { email: string } }

/** Categorisation is available only once the API key has been set. */
const claudeFor = (env: AppEnv): ClassifierFor | null => {
  const key = env.ANTHROPIC_API_KEY?.trim()
  return key ? (model) => claudeClassifier(key, model) : null
}

interface AppOptions {
  isDevBuild: boolean
  today?: () => string
  classifiers?: (env: AppEnv) => ClassifierFor | null
}

export function createApp({ isDevBuild, today = todayInLondon, classifiers = claudeFor }: AppOptions) {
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
  app.route('/api', expenditureRoutes(today, classifiers))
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
