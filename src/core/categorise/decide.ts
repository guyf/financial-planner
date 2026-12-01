// How one transaction gets its category: a fixed rule, then the contents of an
// Amazon order or what was learned about the merchant, then the model.
import { isAmazon, itemsForCharge } from './amazon.ts'
import { categoryKey, userPrompt } from './prompt.ts'
import type { CategoryOption, Decision, MerchantMemory, ModelAnswer, PendingTransaction, Rule, Shipment, Suggestion } from './types.ts'

/** Below this, the category is a best guess to be checked. */
export const CONFIDENCE_THRESHOLD = 0.85
/** A mapping the model made is only reused when it was this sure. */
const MEMORY_THRESHOLD = 0.9

export interface DecisionContext {
  categories: CategoryOption[]
  rules: Rule[]
  memoryFor: (merchantName: string) => MerchantMemory | undefined
  shipments: Shipment[]
  /** Null when the model gives no usable answer. Errors that would affect every transaction are thrown. */
  askModel: (message: string) => Promise<ModelAnswer | null>
}

const decided = (categoryId: string, confidence: number | null): Decision => ({
  categoryId, confidence, needsReview: false, suggestions: null, learn: null,
})

/** The account's own uncategorised category, so that the row is not tried again and again. */
function fallback(tx: PendingTransaction, categories: CategoryOption[]): Decision {
  const category = categories.find((c) => c.role === 'uncategorised' && c.typeCode === tx.accountTypeCode)
  return { categoryId: category?.id ?? null, confidence: null, needsReview: true, suggestions: null, learn: null }
}

export async function decide(tx: PendingTransaction, context: DecisionContext): Promise<Decision> {
  const text = `${tx.merchantName ?? ''}\n${tx.remittanceInfo ?? ''}`.toUpperCase()
  const rule = context.rules.find((r) => text.includes(r.matchText.toUpperCase()))
  if (rule) return decided(rule.categoryId, 1)

  // Every Amazon charge is a different basket, so nothing is remembered about the merchant.
  const amazon = isAmazon(tx.merchantName, tx.remittanceInfo)
  if (!amazon && tx.merchantName) {
    const memory = context.memoryFor(tx.merchantName)
    if (memory && (memory.source === 'user' || (memory.confidence ?? 0) >= MEMORY_THRESHOLD)) {
      return decided(memory.categoryId, memory.confidence)
    }
  }

  const items = amazon ? itemsForCharge(context.shipments, tx.bookingDate, tx.amountPence) : null
  const answer = await context.askModel(userPrompt(tx, items))
  const byKey = new Map(context.categories.map((c) => [categoryKey(c), c]))
  const chosen = answer && byKey.get(answer.category)
  if (!answer || !chosen) return fallback(tx, context.categories)

  const confidence = Math.min(1, Math.max(0, answer.confidence))
  const needsReview = confidence < CONFIDENCE_THRESHOLD
  const suggestions: Suggestion[] = [...new Set(answer.alternatives)]
    .flatMap((key) => {
      const c = byKey.get(key)
      return c && c.id !== chosen.id ? [{ categoryId: c.id, label: c.label, typeCode: c.typeCode }] : []
    })
    .slice(0, 3)
  return {
    categoryId: chosen.id,
    confidence,
    needsReview,
    suggestions: needsReview ? suggestions : null,
    learn: !needsReview && !amazon && tx.merchantName ? { merchantName: tx.merchantName, confidence } : null,
  }
}
