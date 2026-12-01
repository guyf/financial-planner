// A statement parser reads one provider's PDF layout. It works on the text of each
// page, in reading order, so it needs no PDF library and can be tested with plain strings.
//
// Parsers never contain account numbers or names. Those are data in your database.

export interface StatementDocument {
  filename: string
  pages: string[]
}

/** One account's quarter. Money is in pounds. */
export interface ParsedStatement {
  accountId: string
  quarterEnd: string
  openingValue: number
  closingValue: number
  netContributions: number
  realisedGains: number
  unrealisedGains: number
  incomeReceived: number
  fees: number
  twrPct: number
}

export interface ParserSettings {
  /** For layouts that name a portfolio but give no number: the name printed, to the account ID. */
  aliases: Readonly<Record<string, string>>
}

export interface StatementParser {
  id: string
  /** The manager key stored on accounts created from this parser. */
  manager: string
  matches(document: StatementDocument): boolean
  parse(document: StatementDocument, settings: ParserSettings): ParsedStatement[]
}

/** A problem with a statement, in words fit to show the person who uploaded it. */
export class StatementError extends Error {}
