import { Hono } from 'hono'
import { deleteCategorySchema, newCategorySchema, openingBalanceSchema, setCategorySchema, splitSchema } from '../../../shared/api.ts'
import { parseAmazonCsv, UnrecognisedCsv } from '../../core/categorise/amazonCsv.ts'
import * as db_ from '../../db/expenditure.ts'
import type { HonoEnv } from '../app.ts'
import { BadRequest, readBody, uploadedFile } from '../body.ts'
import type { AppEnv } from '../env.ts'
import { categoriseBatch, type ClassifierFor } from '../services/categorise.ts'
import { expenditure, transactionList } from '../services/expenditure.ts'
import Anthropic from '@anthropic-ai/sdk'

const MAX_CSV_BYTES = 20 * 1024 * 1024
const notFound = { error: 'Not found' }
const NOT_SET_UP = 'Categorisation is not set up. Add the ANTHROPIC_API_KEY secret.'

export function expenditureRoutes(today: () => string, classifiers: (env: AppEnv) => ClassifierFor | null) {
  return new Hono<HonoEnv>()
    .get('/expenditure', async (c) => c.json(await expenditure(c.env.DB, today(), classifiers(c.env) !== null)))
    .get('/transactions', async (c) => {
      const { month, account, category, search, review } = c.req.query()
      if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequest()
      if ((search?.length ?? 0) > 100) throw new BadRequest()
      return c.json(await transactionList(c.env.DB, { month, account, category, search, review: review === '1' }))
    })
    .patch('/transactions/:id/category', async (c) => {
      const { categoryId } = await readBody(c.req, setCategorySchema)
      const result = await db_.confirmCategory(c.env.DB, c.req.param('id'), categoryId)
      return result ? c.json(result) : c.json(notFound, 404)
    })
    .post('/transactions/:id/split', async (c) => {
      const { parts } = await readBody(c.req, splitSchema)
      const known = new Set((await db_.categories(c.env.DB)).map((category) => category.id))
      if (parts.some((p) => p.categoryId && !known.has(p.categoryId))) throw new BadRequest()
      const done = await db_.split(c.env.DB, c.req.param('id'), parts)
      return done ? c.body(null, 204) : c.json({ error: 'This transaction does not exist or is already split' }, 422)
    })
    .delete('/transactions/:id/split', async (c) => {
      const done = await db_.unsplit(c.env.DB, c.req.param('id'))
      return done ? c.body(null, 204) : c.json({ error: 'This transaction does not exist or is not split' }, 422)
    })
    .post('/categories', async (c) => {
      const { typeCode, label } = await readBody(c.req, newCategorySchema)
      const result = await db_.addCategory(c.env.DB, typeCode, label)
      if (result === 'no-type') throw new BadRequest()
      return result === 'added' ? c.body(null, 201) : c.json({ error: 'That category already exists' }, 422)
    })
    .delete('/categories/:id', async (c) => {
      const { moveToId } = await readBody(c.req, deleteCategorySchema)
      const categories = await db_.categories(c.env.DB)
      const category = categories.find((x) => x.id === c.req.param('id'))
      if (!category) return c.json(notFound, 404)
      if (category.role) return c.json({ error: 'The app relies on this category, so it cannot be removed' }, 422)
      const target = moveToId
        ? categories.find((x) => x.id === moveToId)
        : categories.find((x) => x.role === 'uncategorised' && x.typeCode === category.typeCode)
      if (!target || target.id === category.id) {
        return c.json({ error: 'Choose another category to move its transactions to' }, 422)
      }
      await db_.deleteCategory(c.env.DB, category.id, target.id)
      return c.body(null, 204)
    })
    .put('/accounts/:label/opening-balance', async (c) => {
      const { pence } = await readBody(c.req, openingBalanceSchema)
      const found = await db_.setOpeningBalance(c.env.DB, c.req.param('label'), pence)
      return found ? c.body(null, 204) : c.json(notFound, 404)
    })
    .post('/categorise/run', async (c) => {
      const classifierFor = classifiers(c.env)
      if (!classifierFor) return c.json({ error: NOT_SET_UP }, 422)
      try {
        return c.json(await categoriseBatch(c.env.DB, classifierFor))
      } catch (error) {
        if (!(error instanceof Anthropic.APIError)) throw error
        console.error('Categorisation stopped:', error.status, error.name)
        // Rows not yet categorised stay waiting for another run.
        return c.json({ error: `Categorisation stopped: the Claude API returned an error (${error.status ?? 'no response'})` }, 422)
      }
    })
    .post('/categorise/retry', async (c) => {
      if (!classifiers(c.env)) return c.json({ error: NOT_SET_UP }, 422)
      if (!(await db_.canRetry(c.env.DB))) return c.json({ requeued: 0 })
      return c.json({ requeued: await db_.requeueUncategorised(c.env.DB) })
    })
    .post('/categorise/amazon-upload', async (c) => {
      const file = await uploadedFile(c.req.raw, MAX_CSV_BYTES)
      try {
        const shipments = parseAmazonCsv(await file.text())
        const added = await db_.addShipments(c.env.DB, shipments)
        // Only worth re-queuing if something can categorise them again.
        const requeued = added && classifiers(c.env) ? await db_.requeueAmazon(c.env.DB) : 0
        return c.json({ added, alreadyHeld: shipments.length - added, requeued })
      } catch (error) {
        if (error instanceof UnrecognisedCsv) return c.json({ error: error.message }, 422)
        throw error
      }
    })
}
