// What bank features need from the Worker's secrets. All three must be set.
import type { AppEnv } from '../env.ts'
import { tokenCipher } from '../integrations/tokenCipher.ts'
import { trueLayer } from '../integrations/truelayer.ts'

export const bankConfigured = (env: AppEnv) =>
  Boolean(env.TL_CLIENT_ID?.trim() && env.TL_CLIENT_SECRET?.trim() && env.TOKEN_ENCRYPTION_KEY?.trim())

export async function bankTools(env: AppEnv, fetcher?: typeof fetch) {
  return {
    bank: trueLayer({ clientId: env.TL_CLIENT_ID!.trim(), clientSecret: env.TL_CLIENT_SECRET!.trim() }, fetcher),
    cipher: await tokenCipher(env.TOKEN_ENCRYPTION_KEY!),
  }
}
