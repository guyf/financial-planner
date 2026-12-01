import { cazenove } from './cazenove.ts'
import { quilterCheviot } from './quilterCheviot.ts'
import { StatementError, type ParserSettings, type StatementDocument, type StatementParser } from './types.ts'
import { w1mFormal } from './w1mFormal.ts'
import { w1mQuarterly } from './w1mQuarterly.ts'

/**
 * To add a provider, write a parser and list it here. The order matters: the
 * first that matches a document reads it.
 */
export const PARSERS: StatementParser[] = [w1mQuarterly, quilterCheviot, w1mFormal, cazenove]

export function parseStatement(document: StatementDocument, aliases: Record<string, ParserSettings['aliases']> = {}) {
  const parser = PARSERS.find((candidate) => candidate.matches(document))
  if (!parser) throw new StatementError('This statement layout is not recognised')
  const statements = parser.parse(document, { aliases: aliases[parser.id] ?? {} })
  return { parser: parser.id, manager: parser.manager, statements }
}
