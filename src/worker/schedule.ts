// The daily sync. Cron runs on UTC, so it fires at both 05:00 and 06:00 UTC, and
// whichever of the two is 06:00 in London starts the sync.
import * as bank from '../db/bank.ts'
import type { AppEnv } from './env.ts'
import { bankConfigured } from './services/bankDeps.ts'
import { startSync } from './services/startSync.ts'

export const londonHour = (time: Date) =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(time))

export async function scheduledSync(env: AppEnv, time: Date) {
  if (londonHour(time) !== 6 || !bankConfigured(env)) return
  // Nothing is recorded until a bank has been connected.
  if (!(await bank.bankAccounts(env.DB)).some((a) => a.connectionId)) return
  await startSync(env)
}
