// Dashboard, forecast and planning events.
import { Hono } from 'hono'
import {
  budgetSchema, enteredTaxSchema, eventChangesSchema, forecastRequestSchema, newEventSchema, type EventsResponse,
} from '../../../shared/api.ts'
import { forecastAssumptionsSchema } from '../../../shared/settings.ts'
import { eventActualPence } from '../../core/spend/rules.ts'
import * as queries from '../../db/queries.ts'
import * as writes from '../../db/writes.ts'
import type { HonoEnv } from '../app.ts'
import { readBody } from '../body.ts'
import { dashboard } from '../services/dashboard.ts'
import { forecast } from '../services/forecast.ts'
import { investments } from '../services/investments.ts'

const notFound = { error: 'Not found' }

export function plannerRoutes(today: () => string) {
  return new Hono<HonoEnv>()
    .get('/dashboard', async (c) => c.json(await dashboard(c.env.DB, today())))
    .get('/investments', async (c) => c.json(await investments(c.env.DB)))
    .put('/budgets/:code', async (c) => {
      const { monthlyBudgetPence } = await readBody(c.req, budgetSchema)
      const found = await writes.setBudget(c.env.DB, c.req.param('code'), monthlyBudgetPence)
      return found ? c.body(null, 204) : c.json(notFound, 404)
    })
    .put('/investment-tax', async (c) => {
      const { taxYear, amountPence } = await readBody(c.req, enteredTaxSchema)
      await writes.setEnteredTax(c.env.DB, taxYear, amountPence)
      return c.body(null, 204)
    })
    .post('/forecast', async (c) =>
      c.json(await forecast(c.env.DB, today(), await readBody(c.req, forecastRequestSchema))),
    )
    .put('/forecast/assumptions', async (c) => {
      await writes.setSetting(c.env.DB, 'forecast_assumptions', await readBody(c.req, forecastAssumptionsSchema))
      return c.body(null, 204)
    })
    .get('/events', async (c) => {
      const [events, transactions, linkableCategories] = await Promise.all([
        queries.planningEvents(c.env.DB),
        queries.transactions(c.env.DB),
        queries.capitalCategories(c.env.DB),
      ])
      return c.json<EventsResponse>({
        events: events.map((e) => ({ ...e, actualPence: eventActualPence(e, transactions) })),
        linkableCategories,
      })
    })
    .post('/events', async (c) => {
      const id = await writes.addEvent(c.env.DB, await readBody(c.req, newEventSchema))
      return c.json({ id }, 201)
    })
    .patch('/events/:id', async (c) => {
      const changes = await readBody(c.req, eventChangesSchema)
      const found = await writes.changeEvent(c.env.DB, c.req.param('id'), changes)
      return found ? c.body(null, 204) : c.json(notFound, 404)
    })
    .delete('/events/:id', async (c) => {
      const found = await writes.deleteEvent(c.env.DB, c.req.param('id'))
      return found ? c.body(null, 204) : c.json(notFound, 404)
    })
}
