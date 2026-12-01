// Upload statements: read them, check the figures, then save.
import { useRef, useState } from 'react'
import type { SaveStatements, StatementPreview } from '../../../../shared/api.ts'
import { previewStatement, useSaveStatements } from '../../lib/api.ts'
import { gbp, monthAndYear } from '../../lib/format.ts'
import { Card } from '../ui.tsx'

type Read = { filename: string } & ({ preview: StatementPreview } | { error: string })
type Wrapper = SaveStatements['accounts'][number]['wrapper']
interface NewAccount { name: string; wrapper: Wrapper | '' }

const WRAPPERS: [Wrapper, string][] = [['isa', 'ISA'], ['sipp', 'SIPP'], ['gia', 'GIA'], ['bond', 'Bond'], ['jisa', 'Junior ISA']]
const inputClass = 'rounded border border-gray-200 bg-white px-2 py-1 text-xs'

/** What would be saved. A new account is included only once it has a name and a wrapper. */
function toSave(files: Read[], newAccounts: Record<string, NewAccount>): SaveStatements {
  const accounts = new Map<string, SaveStatements['accounts'][number]>()
  const statements = files.flatMap((file) => {
    if (!('preview' in file)) return []
    return file.preview.statements.flatMap(({ accountName, alreadyHeld, ...statement }) => {
      if (alreadyHeld) return []
      if (accountName === null) {
        const details = newAccounts[statement.accountId]
        if (!details?.name.trim() || !details.wrapper) return []
        accounts.set(statement.accountId, {
          id: statement.accountId, name: details.name, wrapper: details.wrapper, manager: file.preview.manager,
        })
      }
      return [statement]
    })
  })
  return { accounts: [...accounts.values()], statements }
}

export function Upload() {
  const picker = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<Read[]>([])
  const [reading, setReading] = useState(false)
  const [newAccounts, setNewAccounts] = useState<Record<string, NewAccount>>({})
  const save = useSaveStatements()

  async function choose(chosen: File[]) {
    setReading(true)
    setFiles([])
    setNewAccounts({})
    save.reset()
    // One at a time, to keep each request small.
    for (const file of chosen) {
      const result: Read = await previewStatement(file).then(
        (preview) => ({ filename: file.name, preview }),
        (error: Error) => ({ filename: file.name, error: error.message }),
      )
      setFiles((current) => [...current, result])
    }
    setReading(false)
  }

  const pending = toSave(files, newAccounts)
  const close = () => { setFiles([]); save.reset() }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <input ref={picker} type="file" accept="application/pdf,.pdf" multiple hidden
          onChange={(e) => { const chosen = [...(e.target.files ?? [])]; e.target.value = ''; if (chosen.length) void choose(chosen) }} />
        <button type="button" disabled={reading} onClick={() => picker.current?.click()}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50">
          {reading ? 'Reading…' : 'Upload statements'}
        </button>
        {save.data && <span role="status" className="text-xs text-green-700">Saved {save.data.inserted} statement{save.data.inserted === 1 ? '' : 's'}.</span>}
        {save.error && <span role="alert" className="text-xs text-red-600">{save.error.message}</span>}
      </div>

      {files.length > 0 && !save.data && (
        <Card className="space-y-4 p-4">
          <p className="text-xs text-gray-500">Check these figures against the statements. Nothing is saved yet, and the files are not kept.</p>
          {files.map((file) => (
            <div key={file.filename}>
              <h3 className="text-xs font-semibold text-gray-700">{file.filename}</h3>
              {'error' in file && <p role="alert" className="text-xs text-red-600">{file.error}</p>}
              {'preview' in file && file.preview.statements.length === 0 && <p className="text-xs text-gray-400">No account figures found.</p>}
              {'preview' in file && file.preview.statements.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs tabular-nums">
                    <thead className="text-gray-500">
                      <tr>
                        <th className="py-1 text-left">Account</th><th>Quarter</th><th className="text-right">Opening</th><th className="text-right">Closing</th>
                        <th className="text-right">Contributions</th><th className="text-right">Gains</th><th className="text-right">Income</th><th className="text-right">Fees</th><th className="text-right">Return</th>
                      </tr>
                    </thead>
                    <tbody>
                      {file.preview.statements.map((s) => {
                        const details = newAccounts[s.accountId] ?? { name: '', wrapper: '' }
                        const change = (next: Partial<NewAccount>) => setNewAccounts((all) => ({ ...all, [s.accountId]: { ...details, ...next } }))
                        return (
                          <tr key={`${s.accountId}-${s.quarterEnd}`} className={`border-t border-gray-100 ${s.alreadyHeld ? 'text-gray-400' : ''}`}>
                            <td className="py-1.5 pr-2">
                              {s.accountName ?? (
                                <span className="flex flex-wrap items-center gap-1">
                                  <span className="text-amber-700">New account {s.accountId}. To include it:</span>
                                  <input aria-label={`Name for account ${s.accountId}`} placeholder="Name" maxLength={100} className={inputClass} value={details.name} onChange={(e) => change({ name: e.target.value })} />
                                  <select aria-label={`Wrapper for account ${s.accountId}`} className={inputClass} value={details.wrapper} onChange={(e) => change({ wrapper: e.target.value as Wrapper | '' })}>
                                    <option value="">Wrapper…</option>
                                    {WRAPPERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                  </select>
                                </span>
                              )}
                              {s.alreadyHeld && <span className="ml-1">(already saved)</span>}
                            </td>
                            <td className="text-center">{monthAndYear(s.quarterEnd)}</td>
                            {[s.openingValue, s.closingValue, s.netContributions, s.realisedGains + s.unrealisedGains, s.incomeReceived, s.fees].map((value, i) => (
                              <td key={i} className="pl-2 text-right">{gbp(value)}</td>
                            ))}
                            <td className="pl-2 text-right">{s.twrPct.toFixed(2)}%</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" disabled={reading || save.isPending || pending.statements.length === 0} onClick={() => save.mutate(pending)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">
              Save {pending.statements.length} statement{pending.statements.length === 1 ? '' : 's'}
            </button>
            <button type="button" disabled={reading} onClick={close} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-500">Cancel</button>
          </div>
        </Card>
      )}
    </div>
  )
}
