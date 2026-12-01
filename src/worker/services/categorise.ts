import { shipmentWindowStart } from '../../core/categorise/amazon.ts'
import { decide } from '../../core/categorise/decide.ts'
import { categoryKey, systemPrompt } from '../../core/categorise/prompt.ts'
import * as db_ from '../../db/expenditure.ts'
import * as queries from '../../db/queries.ts'
import { DEFAULT_MODEL, type Classifier } from '../integrations/anthropic.ts'

/** Small enough that one request finishes comfortably. The UI asks again until none are left. */
export const BATCH_SIZE = 15

export type ClassifierFor = (model: string) => Classifier | null

export async function categoriseBatch(db: D1Database, classifierFor: ClassifierFor) {
  const classify = classifierFor((await queries.modelName(db)) ?? DEFAULT_MODEL)
  if (!classify) return null
  const pending = await db_.waiting(db, BATCH_SIZE)
  if (!pending.length) return { processed: 0, remaining: 0 }

  const dates = pending.map((t) => t.bookingDate).sort()
  const [categories, rules, examples, notes, memories, shipments] = await Promise.all([
    db_.categories(db), db_.rules(db), db_.examples(db), queries.categorisationNotes(db),
    db_.memories(db, pending.flatMap((t) => (t.merchantName ? [t.merchantName] : []))),
    db_.shipmentsBetween(db, shipmentWindowStart(dates[0]!), dates.at(-1)!),
  ])
  const system = systemPrompt(categories, notes, examples)
  const keys = categories.map(categoryKey)

  let processed = 0
  for (const tx of pending) {
    const decision = await decide(tx, {
      categories, rules, shipments,
      memoryFor: (merchant) => memories.get(merchant),
      askModel: (message) => classify(system, message, keys),
    })
    await db_.applyDecision(db, tx.id, decision)
    // A later payment to the same merchant in this batch can use what was just learned.
    if (decision.learn && decision.categoryId && memories.get(decision.learn.merchantName)?.source !== 'user') {
      memories.set(decision.learn.merchantName, { categoryId: decision.categoryId, confidence: decision.learn.confidence, source: 'llm' })
    }
    processed++
  }
  return { processed, remaining: await db_.waitingCount(db) }
}

