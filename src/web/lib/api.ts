import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  DashboardResponse, EventChanges, EventsResponse, ForecastAssumptions, ForecastRequest, ForecastResponse,
  AssignAccounts, BankSignIn, BankStatus, ExpenditureResponse, InvestmentsResponse, NewEvent, SaveStatements, SplitInput, StatementPreview, TransactionsResponse,
} from '../../../shared/api.ts'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, detail?: string) {
    super(status === 401 ? 'Your sign-in has expired. Reload the page to sign in again.' : (detail ?? `The request failed (${status}).`))
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData
  // An expired Access session answers with a redirect to the sign-in page, which fetch cannot follow.
  const response = await fetch(`/api${path}`, {
    method,
    redirect: 'manual',
    headers: body === undefined || isForm ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })
  if (response.type === 'opaqueredirect') throw new ApiError(401)
  if (!response.ok) {
    // A 422 carries a message written to be shown, such as why a statement could not be read.
    const detail = response.status === 422 ? ((await response.json()) as { error: string }).error : undefined
    throw new ApiError(response.status, detail)
  }
  // Some successful replies have no body.
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const useDashboard = () =>
  useQuery({ queryKey: ['dashboard'], queryFn: () => request<DashboardResponse>('GET', '/dashboard') })

export const useForecast = (input: ForecastRequest) =>
  useQuery({
    queryKey: ['forecast', input],
    queryFn: () => request<ForecastResponse>('POST', '/forecast', input),
    // The last result stays on screen while the next one is worked out.
    placeholderData: keepPreviousData,
  })

export const useInvestments = () =>
  useQuery({ queryKey: ['investments'], queryFn: () => request<InvestmentsResponse>('GET', '/investments') })

export const useEvents = () =>
  useQuery({ queryKey: ['events'], queryFn: () => request<EventsResponse>('GET', '/events') })

/** Marks the named results out of date once a change has been made. */
function useStaleAfter(keys: string[]) {
  const client = useQueryClient()
  return { onSettled: () => Promise.all(keys.map((key) => client.invalidateQueries({ queryKey: [key] }))) }
}

function useChange<T>(send: (input: T) => Promise<unknown>, stale: string[]) {
  return useMutation({ mutationFn: send, ...useStaleAfter(stale) })
}

export const useSetBudget = () =>
  useChange(
    ({ code, monthlyBudgetPence }: { code: string; monthlyBudgetPence: number }) =>
      request('PUT', `/budgets/${encodeURIComponent(code)}`, { monthlyBudgetPence }),
    ['dashboard'],
  )

export const useSetEnteredTax = () =>
  useChange((input: { taxYear: string; amountPence: number }) => request('PUT', '/investment-tax', input), ['dashboard', 'investments'])

// Cached forecasts made with the old saved values must not be shown again.
export const useSaveAssumptions = () =>
  useChange((assumptions: ForecastAssumptions) => request('PUT', '/forecast/assumptions', assumptions), ['forecast', 'dashboard'])

const AFTER_EVENT = ['events', 'forecast', 'dashboard']
export const useAddEvent = () => useChange((event: NewEvent) => request('POST', '/events', event), AFTER_EVENT)
export const useChangeEvent = () =>
  useChange(({ id, ...changes }: EventChanges & { id: string }) => request('PATCH', `/events/${id}`, changes), AFTER_EVENT)
export const useDeleteEvent = () => useChange((id: string) => request('DELETE', `/events/${id}`), AFTER_EVENT)

export function previewStatement(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request<StatementPreview>('POST', '/investments/statements/preview', form)
}

export const useSaveStatements = () =>
  useMutation({
    ...useStaleAfter(['investments', 'dashboard', 'forecast']),
    mutationFn: (input: SaveStatements) =>
      request<{ inserted: number; alreadyHeld: number }>('POST', '/investments/statements', input),
  })

export const useExpenditure = () =>
  useQuery({ queryKey: ['expenditure'], queryFn: () => request<ExpenditureResponse>('GET', '/expenditure') })

export function useTransactions(filter: { month?: string; account?: string; category?: string; search?: string; review?: boolean }) {
  const query = new URLSearchParams()
  if (filter.month) query.set('month', filter.month)
  if (filter.account) query.set('account', filter.account)
  if (filter.category) query.set('category', filter.category)
  if (filter.search) query.set('search', filter.search)
  if (filter.review) query.set('review', '1')
  return useQuery({
    queryKey: ['transactions', query.toString()],
    queryFn: () => request<TransactionsResponse>('GET', `/transactions?${query}`),
    placeholderData: keepPreviousData,
  })
}

/** Everything that changes when transactions or categories do. */
const SPENDING = ['transactions', 'expenditure', 'dashboard', 'forecast', 'events', 'investments']

export const useSetCategory = () =>
  useChange(
    ({ id, categoryId }: { id: string; categoryId: string }) => request('PATCH', `/transactions/${id}/category`, { categoryId }),
    SPENDING,
  )
export const useSplit = () =>
  useChange(({ id, parts }: { id: string } & SplitInput) => request('POST', `/transactions/${id}/split`, { parts }), SPENDING)
export const useUnsplit = () => useChange((id: string) => request('DELETE', `/transactions/${id}/split`), SPENDING)
export const useAddCategory = () =>
  useChange((input: { typeCode: string; label: string }) => request('POST', '/categories', input), SPENDING)
export const useDeleteCategory = () =>
  useChange(
    ({ id, moveToId }: { id: string; moveToId?: string }) => request('DELETE', `/categories/${id}`, { moveToId }),
    SPENDING,
  )
export const useSetOpeningBalance = () =>
  useChange(
    ({ label, pence }: { label: string; pence: number }) =>
      request('PUT', `/accounts/${encodeURIComponent(label)}/opening-balance`, { pence }),
    SPENDING,
  )

export const categoriseRun = () => request<{ processed: number; remaining: number }>('POST', '/categorise/run')
export const categoriseRetry = () => request<{ requeued: number }>('POST', '/categorise/retry')
export function uploadAmazonOrders(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request<{ added: number; alreadyHeld: number; requeued: number }>('POST', '/categorise/amazon-upload', form)
}

export function useRefreshSpending() {
  const client = useQueryClient()
  return () => Promise.all(SPENDING.map((key) => client.invalidateQueries({ queryKey: [key] })))
}

export const useBankStatus = () =>
  useQuery({
    queryKey: ['bank'],
    queryFn: () => request<BankStatus>('GET', '/bank/status'),
    // Checks every few seconds while a sync is going.
    refetchInterval: (query) => (query.state.data?.lastRun?.status === 'running' ? 3000 : false),
  })

export const useStartSync = () => useChange(() => request('POST', '/bank/sync', {}), ['bank'])
export const useConnectBank = () => useMutation({ mutationFn: () => request<{ url: string }>('POST', '/bank/connect', {}) })
export const completeSignIn = (code: string, state: string) => request<BankSignIn>('POST', '/bank/complete', { code, state })
export const useAssignAccounts = () =>
  useChange((input: AssignAccounts) => request('POST', '/bank/assign', input), ['bank', 'expenditure'])
