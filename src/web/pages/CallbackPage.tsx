// Where the bank sends you back. You choose which of its accounts feed which of yours.
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { AssignAccounts, BankSignIn } from '../../../shared/api.ts'
import { Card, Message } from '../components/ui.tsx'
import { completeSignIn, useAssignAccounts } from '../lib/api.ts'

interface Choice { to: string; name: string; typeCode: string }
const inputClass = 'rounded border border-gray-200 bg-white px-2 py-1 text-xs'

export default function CallbackPage() {
  const [params, setParams] = useSearchParams()
  const [signIn, setSignIn] = useState<BankSignIn | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const assign = useAssignAccounts()
  const started = useRef(false)

  useEffect(() => {
    // The bank's code works only once, so this must not run twice.
    if (started.current) return
    started.current = true
    const code = params.get('code')
    const state = params.get('state')
    // Taken out of the address bar so it is not left in the history.
    setParams({}, { replace: true })
    if (!code || !state) {
      setProblem('The bank did not finish signing you in. Start again from the Expenditure page.')
      return
    }
    completeSignIn(code, state).then(
      (result) => {
        setSignIn(result)
        setChoices(Object.fromEntries(result.accounts.map((a) => [a.providerAccountId, { to: a.suggestedLabel ?? '', name: a.name, typeCode: '' }])))
      },
      (error: Error) => setProblem(error.message),
    )
  }, [params, setParams])

  const back = <Link to="/expenditure" className="text-sm font-medium text-indigo-600">Back to Expenditure</Link>
  if (problem) return <div className="space-y-3 text-center"><Message tone="error">{problem}</Message>{back}</div>
  if (assign.isSuccess) return <div className="space-y-3 text-center"><Message>Your bank is connected. Use “Sync now” to fetch transactions.</Message>{back}</div>
  if (!signIn) return <Message>Finishing the bank sign-in…</Message>

  const assignments: AssignAccounts['assignments'] = signIn.accounts.flatMap((a) => {
    const choice = choices[a.providerAccountId]
    if (!choice?.to) return []
    const target = choice.to === 'new' ? { name: choice.name.trim(), typeCode: choice.typeCode || null } : { label: choice.to }
    return [{ providerAccountId: a.providerAccountId, target }]
  })
  const chosen = assignments.flatMap((a) => ('label' in a.target ? [a.target.label] : []))
  const repeated = new Set(chosen).size !== chosen.length
  const unnamed = assignments.some((a) => 'name' in a.target && !a.target.name)

  return (
    <Card className="mx-auto max-w-2xl space-y-4 p-5">
      <h1 className="text-lg font-semibold text-gray-800">Match your bank accounts</h1>
      <p className="text-xs text-gray-500">Choose where each account’s transactions should go. Leave one as “Do not sync” to skip it.</p>
      {signIn.accounts.map((a) => {
        const choice = choices[a.providerAccountId]!
        const change = (changes: Partial<Choice>) => setChoices((all) => ({ ...all, [a.providerAccountId]: { ...choice, ...changes } }))
        return (
          <div key={a.providerAccountId} className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
            <span className="min-w-40 text-sm text-gray-700">{a.name}{a.lastDigits && ` ····${a.lastDigits}`}</span>
            <select aria-label={`Where ${a.name} goes`} className={inputClass} value={choice.to} onChange={(e) => change({ to: e.target.value })}>
              <option value="">Do not sync</option>
              {signIn.existing.map((x) => <option key={x.label} value={x.label}>{x.name}</option>)}
              <option value="new">A new account</option>
            </select>
            {choice.to === 'new' && (
              <>
                <input aria-label={`Name for ${a.name}`} className={inputClass} maxLength={80} value={choice.name} onChange={(e) => change({ name: e.target.value })} />
                <select aria-label={`Main kind of spending for ${a.name}`} className={inputClass} value={choice.typeCode} onChange={(e) => change({ typeCode: e.target.value })}>
                  <option value="">No main kind of spending</option>
                  {signIn.categoryTypes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
                </select>
              </>
            )}
          </div>
        )
      })}
      {repeated && <p role="alert" className="text-xs text-red-600">Two bank accounts cannot feed the same account.</p>}
      {assign.error && <p role="alert" className="text-xs text-red-600">{assign.error.message}</p>}
      <button type="button" disabled={!assignments.length || repeated || unnamed || assign.isPending}
        onClick={() => assign.mutate({ connectionId: signIn.connectionId, assignments })}
        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40">Connect these accounts</button>
    </Card>
  )
}
