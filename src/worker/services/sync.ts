// A bank sync: each account's new transactions, then transfers between accounts,
// then categorisation. It is written as steps so that a Workflow can retry them.
import { fromProvider, matchedTransfers } from '../../core/sync/transactions.ts'
import * as bank from '../../db/bank.ts'
import type { TokenCipher } from '../integrations/tokenCipher.ts'
import { BankError, type Tokens, type TrueLayer } from '../integrations/truelayer.ts'
import { categoriseBatch, type ClassifierFor } from './categorise.ts'

export interface SyncDeps {
  db: D1Database
  bank: TrueLayer
  cipher: TokenCipher
  classifiers: ClassifierFor | null
}

/** What a Workflow step provides. Results are stored by the Workflow, so they never include tokens. */
export interface Steps {
  do<T extends Rpc.Serializable<T>>(name: string, task: () => Promise<T>): Promise<T>
}

const FIRST_SYNC_DAYS = 90
const TRANSFER_DAYS = 7
const MAX_CATEGORY_BATCHES = 100

const dateDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)

/** A usable access token. A refreshed pair is saved before it is used, as the old one stops working. */
async function accessToken({ db, bank: provider, cipher }: SyncDeps, connectionId: string): Promise<string> {
  const stored = await bank.connectionTokens(db, connectionId)
  if (!stored) throw new BankError(401, 'The bank sign-in')
  let tokens = await cipher.decrypt<Tokens>(stored, connectionId)
  if (Date.parse(tokens.expiresAt) - Date.now() < 5 * 60_000) {
    tokens = await provider.refresh(tokens.refreshToken)
    await bank.saveTokens(db, connectionId, await cipher.encrypt(tokens, connectionId))
  }
  return tokens.accessToken
}

async function syncAccount(deps: SyncDeps, account: bank.LinkedAccount) {
  try {
    const token = await accessToken(deps, account.connectionId!)
    const from = account.lastSyncedAt?.slice(0, 10) ?? dateDaysAgo(FIRST_SYNC_DAYS)
    const received = await deps.bank.transactions(token, account.providerAccountId!, from, dateDaysAgo(0))
    const added = await bank.addTransactions(
      deps.db, account.id, received.flatMap((tx) => fromProvider(tx) ?? []),
    )
    await bank.markSynced(deps.db, account.id)
    return { fetched: received.length, added, error: null }
  } catch (error) {
    console.error('Sync failed for an account:', error instanceof BankError ? error.message : error)
    // One account failing does not stop the others.
    const reason = error instanceof BankError ? error.message : 'Something went wrong'
    return { fetched: 0, added: 0, error: `${account.name}: ${reason}` }
  }
}

export async function connectedAccounts(db: D1Database) {
  return (await bank.bankAccounts(db)).filter((a) => a.connectionId && a.providerAccountId)
}

export async function runSync(deps: SyncDeps, runId: string, steps: Steps) {
  const accounts = await steps.do('list accounts', async () => (await connectedAccounts(deps.db)).map((a) => a.id))
  const results: Awaited<ReturnType<typeof syncAccount>>[] = []
  for (const id of accounts) {
    results.push(
      await steps.do(`sync account ${id}`, async () => {
        const account = (await connectedAccounts(deps.db)).find((a) => a.id === id)
        return account ? syncAccount(deps, account) : { fetched: 0, added: 0, error: null }
      }),
    )
  }

  await steps.do('match transfers', async () => {
    const matched = matchedTransfers(await bank.transferCandidates(deps.db, dateDaysAgo(TRANSFER_DAYS)))
    await bank.markTransfers(deps.db, matched)
    return matched.length
  })

  const errors = results.flatMap((r) => r.error ?? [])
  if (deps.classifiers) {
    try {
      for (let batch = 0; batch < MAX_CATEGORY_BATCHES; batch++) {
        const done = await steps.do(`categorise ${batch + 1}`, async () => (await categoriseBatch(deps.db, deps.classifiers!))!)
        if (!done.processed || !done.remaining) break
      }
    } catch (error) {
      console.error('Categorisation failed during sync:', error instanceof Error ? error.name : error)
      errors.push('Categorisation did not finish')
    }
  }

  await steps.do('record result', async () => {
    const failed = results.filter((r) => r.error).length
    await bank.finishRun(deps.db, runId, {
      status: !errors.length ? 'success' : failed < results.length || !results.length ? 'partial' : 'error',
      fetched: results.reduce((sum, r) => sum + r.fetched, 0),
      added: results.reduce((sum, r) => sum + r.added, 0),
      error: errors.join('; ') || null,
    })
    return true
  })
}
