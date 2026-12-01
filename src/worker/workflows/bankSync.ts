import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import * as bank from '../../db/bank.ts'
import type { AppEnv } from '../env.ts'
import { bankTools } from '../services/bankDeps.ts'
import { claudeFor } from '../services/classifiers.ts'
import { runSync, type Steps } from '../services/sync.ts'

export interface SyncParams {
  runId: string
}

export class BankSyncWorkflow extends WorkflowEntrypoint<AppEnv, SyncParams> {
  override async run(event: WorkflowEvent<SyncParams>, step: WorkflowStep) {
    const { runId } = event.payload
    const steps: Steps = {
      // A step that fails is tried twice more before the run is given up.
      do: (name, task) => step.do(name, { retries: { limit: 2, delay: '10 seconds', backoff: 'exponential' }, timeout: '5 minutes' }, task),
    }
    try {
      const tools = await bankTools(this.env)
      await runSync({ db: this.env.DB, ...tools, classifiers: claudeFor(this.env) }, runId, steps)
    } catch (error) {
      await bank.finishRun(this.env.DB, runId, { status: 'error', fetched: 0, added: 0, error: 'The sync did not finish' })
      throw error
    }
  }
}
