import { useEffect, useRef } from 'react'
import { useBankStatus, useConnectBank, useRefreshSpending, useStartSync } from '../../lib/api.ts'

const button = 'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50'
const WARN_DAYS = 14

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function BankBar() {
  const { data } = useBankStatus()
  const sync = useStartSync()
  const connect = useConnectBank()
  const refresh = useRefreshSpending()
  const run = data?.lastRun
  const running = run?.status === 'running'

  // New transactions are fetched once a sync that was seen running has ended.
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running) void refresh()
    wasRunning.current = running
  }, [running, refresh])

  if (!data) return null
  if (!data.configured) return <p className="text-xs text-gray-400">Bank sync is not set up yet.</p>

  const connected = data.accounts.some((a) => a.connected)
  const daysLeft = data.consentExpiresAt ? Math.ceil((Date.parse(data.consentExpiresAt) - Date.now()) / 86_400_000) : null
  const failed = sync.error ?? connect.error
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
      {connected && <button type="button" className={button} disabled={running || sync.isPending} onClick={() => sync.mutate(undefined)}>{running ? 'Syncing…' : 'Sync now'}</button>}
      <button type="button" className={button} disabled={connect.isPending}
        onClick={() => connect.mutate(undefined, { onSuccess: ({ url }) => window.location.assign(url) })}>
        {connected ? 'Reconnect bank' : 'Connect bank'}
      </button>
      {run && !running && (
        <span className={run.status === 'success' ? '' : 'text-amber-700'}>
          Last sync {when(run.startedAt)}: {run.status === 'success' ? `${run.added ?? 0} new` : (run.error ?? run.status)}
        </span>
      )}
      {daysLeft !== null && daysLeft <= WARN_DAYS && (
        <span role="alert" className="text-amber-700">
          {daysLeft > 0 ? `Bank permission runs out in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Reconnect to keep syncing.` : 'Bank permission has run out. Reconnect to keep syncing.'}
        </span>
      )}
      {failed && <span role="alert" className="text-red-600">{failed.message}</span>}
    </div>
  )
}
