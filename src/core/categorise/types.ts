export interface CategoryOption {
  id: string
  typeCode: string
  typeLabel: string
  label: string
  role: 'uncategorised' | 'income' | null
}

/** A fixed rule: if the text contains this, use that category. */
export interface Rule {
  matchText: string
  categoryId: string
}

export interface PendingTransaction {
  id: string
  accountLabel: string
  accountName: string
  /** The kind of spending the account is mainly for, if any. */
  accountTypeCode: string | null
  bookingDate: string
  amountPence: number
  merchantName: string | null
  remittanceInfo: string | null
}

export interface Shipment {
  shipDate: string
  amountPence: number
  items: string[]
}

export interface MerchantMemory {
  categoryId: string
  confidence: number | null
  source: 'user' | 'llm'
}

/** A past decision, shown to the model as an example. */
export interface Example {
  merchantName: string
  categoryId: string
  corrected: boolean
}

export interface Suggestion {
  categoryId: string
  label: string
  typeCode: string
}

/** What the model answers. Categories are the keys it was offered. */
export interface ModelAnswer {
  category: string
  confidence: number
  alternatives: string[]
}

export interface Decision {
  categoryId: string | null
  needsReview: boolean
  confidence: number | null
  suggestions: Suggestion[] | null
  /** A merchant to remember for next time, with how sure we are. */
  learn: { merchantName: string; confidence: number } | null
}
