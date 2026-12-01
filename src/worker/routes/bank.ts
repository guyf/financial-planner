// Connecting a bank and syncing it. Tokens never leave the Worker.
import { Hono } from 'hono'
import { assignAccountsSchema, completeSignInSchema, type BankSignIn, type BankStatus } from '../../../shared/api.ts'
import * as bank from '../../db/bank.ts'
import * as queries from '../../db/queries.ts'
import type { HonoEnv } from '../app.ts'
import { BadRequest, readBody } from '../body.ts'
import { BankError, type ProviderAccount, type Tokens } from '../integrations/truelayer.ts'
import { bankConfigured, bankTools } from '../services/bankDeps.ts'
import { startSync } from '../services/startSync.ts'
import { connectedAccounts } from '../services/sync.ts'

/** How long a bank lets the app read before the person has to agree again. */
const CONSENT_DAYS = 90
const NOT_SET_UP = { error: 'Bank sync is not set up. See docs/setup.md.' }

/** Always this app's own address: the browser does not get to choose where the bank sends people back. */
const redirectUri = (request: Request) => `${new URL(request.url).origin}/callback`

const lastDigits = (account: ProviderAccount) => (account.account_number?.number ?? account.account_number?.iban ?? '').slice(-4)

export function bankRoutes(fetcher?: typeof fetch) {
  return new Hono<HonoEnv>()
    .get('/status', async (c) => {
      const accounts = await bank.bankAccounts(c.env.DB)
      const consents = accounts.flatMap((a) => (a.consentedAt ? [Date.parse(a.consentedAt)] : []))
      return c.json<BankStatus>({
        configured: bankConfigured(c.env),
        accounts: accounts.map((a) => ({ label: a.label, name: a.name, connected: a.connectionId !== null, lastSyncedAt: a.lastSyncedAt })),
        consentExpiresAt: consents.length ? new Date(Math.min(...consents) + CONSENT_DAYS * 86_400_000).toISOString() : null,
        lastRun: await bank.latestRun(c.env.DB),
      })
    })
    .post('/connect', async (c) => {
      if (!bankConfigured(c.env)) return c.json(NOT_SET_UP, 422)
      const { bank: provider } = await bankTools(c.env, fetcher)
      return c.json({ url: provider.consentUrl(redirectUri(c.req.raw), await bank.createState(c.env.DB)) })
    })
    .post('/complete', async (c) => {
      if (!bankConfigured(c.env)) return c.json(NOT_SET_UP, 422)
      const { code, state } = await readBody(c.req, completeSignInSchema)
      if (!(await bank.useStateOnce(c.env.DB, state))) {
        return c.json({ error: 'This bank sign-in has expired or was already used. Start again.' }, 422)
      }
      const { bank: provider, cipher } = await bankTools(c.env, fetcher)
      try {
        const tokens = await provider.exchangeCode(code, redirectUri(c.req.raw))
        const found = await provider.accounts(tokens.accessToken)
        if (!found.length) return c.json({ error: 'The bank returned no accounts' }, 422)
        const connectionId = crypto.randomUUID()
        await bank.addConnection(c.env.DB, connectionId, await cipher.encrypt(tokens, connectionId))

        const accounts = await bank.bankAccounts(c.env.DB)
        const { types } = await queries.categoryTypes(c.env.DB)
        return c.json<BankSignIn>({
          connectionId,
          accounts: found.map((a) => ({
            providerAccountId: a.account_id,
            name: a.display_name ?? 'Account',
            lastDigits: lastDigits(a),
            suggestedLabel:
              accounts.find((x) => x.providerAccountId === a.account_id || (x.iban && x.iban === a.account_number?.iban))?.label ?? null,
          })),
          existing: accounts.map((a) => ({ label: a.label, name: a.name })),
          categoryTypes: types.map(({ code, label }) => ({ code, label })),
        })
      } catch (error) {
        if (error instanceof BankError) return c.json({ error: error.message }, 422)
        throw error
      }
    })
    .post('/assign', async (c) => {
      if (!bankConfigured(c.env)) return c.json(NOT_SET_UP, 422)
      const { connectionId, assignments } = await readBody(c.req, assignAccountsSchema)
      const stored = await bank.connectionTokens(c.env.DB, connectionId)
      if (!stored) throw new BadRequest()
      const { bank: provider, cipher } = await bankTools(c.env, fetcher)
      const tokens = await cipher.decrypt<Tokens>(stored, connectionId)
      // The bank's own list is what counts, not details sent back by the browser.
      const found = new Map((await provider.accounts(tokens.accessToken)).map((a) => [a.account_id, a]))
      const labels = new Set((await bank.bankAccounts(c.env.DB)).map((a) => a.label))
      const types = new Set((await queries.categoryTypes(c.env.DB)).types.map((t) => t.code))
      const targets = assignments.flatMap((a) => ('label' in a.target ? [a.target.label] : []))
      if (
        new Set(targets).size !== targets.length ||
        new Set(assignments.map((a) => a.providerAccountId)).size !== assignments.length ||
        assignments.some(
          (a) => !found.has(a.providerAccountId) ||
            ('label' in a.target ? !labels.has(a.target.label) : a.target.typeCode !== null && !types.has(a.target.typeCode)),
        )
      ) {
        throw new BadRequest()
      }
      await bank.assignAccounts(
        c.env.DB,
        connectionId,
        assignments.map((a) => {
          const account = found.get(a.providerAccountId)!
          return { ...a, iban: account.account_number?.iban ?? null, currency: account.currency ?? 'GBP' }
        }),
      )
      return c.body(null, 204)
    })
    .post('/sync', async (c) => {
      if (!bankConfigured(c.env)) return c.json(NOT_SET_UP, 422)
      if (!(await connectedAccounts(c.env.DB)).length) return c.json({ error: 'No bank is connected yet' }, 422)
      if ((await bank.recentRunCount(c.env.DB)) >= bank.MAX_RUNS_PER_HOUR) {
        return c.json({ error: 'Too many syncs in the last hour. Try again later.' }, 422)
      }
      const runId = await startSync(c.env)
      return runId ? c.json({ runId }, 202) : c.json({ error: 'A sync is already running' }, 422)
    })
}
