import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  DashboardResponse, EventChanges, EventsResponse, ForecastAssumptions, ForecastRequest, ForecastResponse,
  InvestmentsResponse, NewEvent,
} from '../../../shared/api.ts'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number) {
    super(status === 401 ? 'Your sign-in has expired. Reload the page to sign in again.' : `The request failed (${status}).`)
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  // An expired Access session answers with a redirect to the sign-in page, which fetch cannot follow.
  const response = await fetch(`/api${path}`, {
    method,
    redirect: 'manual',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.type === 'opaqueredirect') throw new ApiError(401)
  if (!response.ok) throw new ApiError(response.status)
  return (response.status === 204 ? undefined : await response.json()) as T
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

/** A change that makes the named results out of date. */
function useChange<T>(send: (input: T) => Promise<unknown>, stale: string[]) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSettled: () => Promise.all(stale.map((key) => client.invalidateQueries({ queryKey: [key] }))),
  })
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
