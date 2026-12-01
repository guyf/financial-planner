import * as bank from '../../db/bank.ts'
import type { AppEnv } from '../env.ts'

/** Records a run and hands it to the Workflow. Null if one is already going. */
export async function startSync(env: AppEnv): Promise<string | null> {
  const runId = await bank.startRun(env.DB)
  if (!runId) return null
  try {
    await env.BANK_SYNC.create({ id: runId, params: { runId } })
  } catch (error) {
    await bank.finishRun(env.DB, runId, { status: 'error', fetched: 0, added: 0, error: 'The sync could not be started' })
    throw error
  }
  return runId
}
