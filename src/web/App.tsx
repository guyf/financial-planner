import { useEffect, useState } from 'react'
import { healthSchema, type Health } from '../../shared/health.ts'

export function App() {
  const [health, setHealth] = useState<Health | 'error' | null>(null)

  useEffect(() => {
    fetch('/api/health')
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        setHealth(healthSchema.parse(await response.json()))
      })
      .catch(() => setHealth('error'))
  }, [])

  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-semibold">Financial Planner</h1>
      <p className="mt-4 text-gray-600">
        {health === null && 'Checking…'}
        {health === 'error' && 'The API is not responding. Reload to sign in again.'}
        {health && health !== 'error' && (
          <>
            Signed in as {health.user}.{' '}
            {health.database === 'ok' ? 'Database ready.' : 'The database needs migrating.'}
          </>
        )}
      </p>
    </main>
  )
}
