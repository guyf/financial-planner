// All money here is whole pence, so totals are exact.

export interface Transaction {
  id: string
  accountLabel: string
  categoryId: string | null
  /** YYYY-MM-DD */
  bookingDate: string
  /** Negative is money out. */
  amountPence: number
  isInternalTransfer: boolean
  /** A split keeps the original bank row and adds one row per part. */
  isSplitParent: boolean
  splitFromId: string | null
}

/** One month's transactions for one account and category, without internal transfers or split originals. */
export interface MonthlyRow {
  /** YYYY-MM */
  month: string
  accountLabel: string
  categoryId: string | null
  categoryLabel: string | null
  categoryType: string | null
  excludeFromTotals: boolean
  debitsPence: number
  creditsPence: number
}

/** A kind of spending, such as everyday or capital spending. The household defines these. */
export interface CategoryType {
  code: string
  /** Capital spending is shown apart and left out of day-to-day totals. */
  isCapital: boolean
  /** Whether a monthly budget applies. */
  budgeted: boolean
}
