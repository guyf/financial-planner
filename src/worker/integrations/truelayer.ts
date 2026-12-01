// The parts of TrueLayer's sign-in and Data API that the app uses.
import type { ProviderTransaction } from '../../core/sync/transactions.ts'

export interface TrueLayerConfig {
  clientId: string
  clientSecret: string
}

export interface Tokens {
  accessToken: string
  refreshToken: string
  expiresAt: string
}

export interface ProviderAccount {
  account_id: string
  display_name?: string
  currency?: string
  account_number?: { iban?: string; number?: string }
}

/** Carries only the status: bank responses are never put into messages or logs. */
export class BankError extends Error {
  readonly status: number
  constructor(status: number, what: string) {
    super(status === 400 || status === 401 ? `${what} was refused. Reconnect the bank.` : `${what} failed (${status})`)
    this.status = status
  }
}

export function trueLayer(config: TrueLayerConfig, fetcher: typeof fetch = fetch) {
  const sandbox = config.clientId.startsWith('sandbox-')
  const domain = sandbox ? 'truelayer-sandbox.com' : 'truelayer.com'

  async function tokenRequest(fields: Record<string, string>): Promise<Tokens> {
    const response = await fetcher(`https://auth.${domain}/connect/token`, {
      method: 'POST',
      body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...fields }),
    })
    if (!response.ok) throw new BankError(response.status, 'The bank sign-in')
    const body = (await response.json()) as { access_token: string; refresh_token: string; expires_in: number }
    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresAt: new Date(Date.now() + body.expires_in * 1000).toISOString(),
    }
  }

  async function data<T>(accessToken: string, path: string, what: string): Promise<T[]> {
    const response = await fetcher(`https://api.${domain}/data/v1${path}`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    })
    if (!response.ok) throw new BankError(response.status, what)
    return ((await response.json()) as { results?: T[] }).results ?? []
  }

  return {
    consentUrl(redirectUri: string, state: string): string {
      const query = new URLSearchParams({
        response_type: 'code', client_id: config.clientId, redirect_uri: redirectUri, state,
        scope: 'accounts transactions offline_access', providers: sandbox ? 'mock' : 'uk-ob-all uk-oauth-all',
      })
      return `https://auth.${domain}/?${query}`
    },
    exchangeCode: (code: string, redirectUri: string) =>
      tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
    refresh: (refreshToken: string) => tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    accounts: (accessToken: string) => data<ProviderAccount>(accessToken, '/accounts', 'Listing accounts'),
    transactions: (accessToken: string, accountId: string, from: string, to: string) =>
      data<ProviderTransaction>(
        accessToken, `/accounts/${encodeURIComponent(accountId)}/transactions?from=${from}&to=${to}`, 'Fetching transactions',
      ),
  }
}
export type TrueLayer = ReturnType<typeof trueLayer>
