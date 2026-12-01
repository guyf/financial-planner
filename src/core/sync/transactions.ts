// Turns what the bank sends into transactions, and spots money moving between your own accounts.

/** The fields used from a TrueLayer transaction. */
export interface ProviderTransaction {
  transaction_id?: string
  timestamp?: string
  amount?: number
  currency?: string
  description?: string
  merchant_name?: string
}

export interface NewTransaction {
  providerTxId: string
  bookingDate: string
  bookingDatetime: string
  amountPence: number
  currency: string
  creditorName: string | null
  remittanceInfo: string | null
  merchantName: string
  isInternalTransfer: boolean
  raw: ProviderTransaction
}

const PREFIXES =
  /^(CARD PAYMENT TO |FASTER PAYMENTS? TO |DIRECT DEBIT PAYMENT TO |DD |SO |STANDING ORDER TO |BILL PAYMENT TO |PAYMENT TO )/i
const SUFFIXES = /\s+(ON \d{2} \w{3}|REF \S+|\d{6,})\s*$/i
const TRANSFER_WORDS = /TRANSFER|INTERNAL|OWN ACCOUNT/i

/** The bank's merchant name, or the description with the banking wording removed. */
export function merchantName(tx: ProviderTransaction): string {
  const name = tx.merchant_name || (tx.description ?? '').replace(PREFIXES, '').replace(SUFFIXES, '')
  return name.trim().toUpperCase().slice(0, 100)
}

/** Null for a record without the ID, time and amount needed to keep it. */
export function fromProvider(tx: ProviderTransaction): NewTransaction | null {
  const bookingDate = tx.timestamp?.slice(0, 10) ?? ''
  if (!tx.transaction_id || !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) || !Number.isFinite(tx.amount)) return null
  return {
    providerTxId: tx.transaction_id,
    bookingDate,
    bookingDatetime: tx.timestamp!,
    // Banks give pounds, already negative for money out.
    amountPence: Math.round(tx.amount! * 100),
    currency: tx.currency ?? 'GBP',
    creditorName: tx.merchant_name ?? null,
    remittanceInfo: tx.description ?? null,
    merchantName: merchantName(tx),
    isInternalTransfer: TRANSFER_WORDS.test(tx.description ?? ''),
    raw: tx,
  }
}

export interface TransferCandidate {
  id: string
  accountId: string
  bookingDate: string
  amountPence: number
}

const days = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000

/** Rows with an equal and opposite row in another account within a day. */
export function matchedTransfers(rows: TransferCandidate[]): string[] {
  const byAmount = Map.groupBy(rows, (r) => Math.abs(r.amountPence))
  const matched = new Set<string>()
  for (const group of byAmount.values()) {
    for (const a of group) {
      for (const b of group) {
        if (
          a.accountId !== b.accountId && a.amountPence !== 0 && a.amountPence === -b.amountPence &&
          Math.abs(days(a.bookingDate) - days(b.bookingDate)) <= 1
        ) {
          matched.add(a.id)
          matched.add(b.id)
        }
      }
    }
  }
  return [...matched]
}
