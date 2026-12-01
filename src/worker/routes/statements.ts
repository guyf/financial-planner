// Investment statement uploads. A PDF is read and shown back first; nothing is
// saved until the figures are sent to be saved. The PDF itself is never stored.
import { Hono } from 'hono'
import { saveStatementsSchema, type StatementPreview } from '../../../shared/api.ts'
import { parseStatement } from '../../core/parsers/index.ts'
import { StatementError } from '../../core/parsers/types.ts'
import * as queries from '../../db/queries.ts'
import * as writes from '../../db/writes.ts'
import type { HonoEnv } from '../app.ts'
import { BadRequest, readBody, uploadedFile } from '../body.ts'

export const MAX_PDF_BYTES = 20 * 1024 * 1024

/** Loaded only when needed: the PDF reader is large. */
async function readPages(bytes: Uint8Array): Promise<string[]> {
  const { pdfPages } = await import('../integrations/pdfText.ts')
  return pdfPages(bytes).catch(() => {
    throw new StatementError('The file could not be read as a PDF')
  })
}

export const statementRoutes = new Hono<HonoEnv>()
  .post('/preview', async (c) => {
    const file = await uploadedFile(c.req.raw, MAX_PDF_BYTES)
    try {
      const pages = await readPages(new Uint8Array(await file.arrayBuffer()))
      const [aliases, names, held] = await Promise.all([
        queries.statementAliases(c.env.DB), queries.accountNames(c.env.DB), queries.statementKeys(c.env.DB),
      ])
      const { manager, statements } = parseStatement({ filename: file.name, pages }, aliases)
      return c.json<StatementPreview>({
        manager,
        statements: statements.map((s) => ({
          ...s,
          accountName: names.get(s.accountId) ?? null,
          alreadyHeld: held.has(`${s.accountId}|${s.quarterEnd}`),
        })),
      })
    } catch (error) {
      if (error instanceof StatementError) return c.json({ error: error.message }, 422)
      throw error
    }
  })
  .post('/', async (c) => {
    const input = await readBody(c.req, saveStatementsSchema)
    const known = new Set([...(await queries.accountNames(c.env.DB)).keys(), ...input.accounts.map((a) => a.id)])
    if (input.statements.some((s) => !known.has(s.accountId))) throw new BadRequest()
    return c.json(await writes.saveStatements(c.env.DB, input))
  })
