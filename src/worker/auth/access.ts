import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { Secrets } from '../env'

export type AuthResult =
  | { ok: true; email: string }
  | { ok: false; status: 401 | 503; message: string }

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const keySets = new Map<string, JWTVerifyGetKey>()

function remoteKeys(teamDomain: string): JWTVerifyGetKey {
  let keys = keySets.get(teamDomain)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`))
    keySets.set(teamDomain, keys)
  }
  return keys
}

/** A refusal that says which check failed, without showing any setting or token value. */
function notSignedIn(reason: string): AuthResult {
  return { ok: false, status: 401, message: `Not signed in. ${reason}` }
}

function whyRejected(error: unknown): string {
  if (error instanceof errors.JWTExpired) return 'The sign-in has expired. Reload to sign in again.'
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === 'aud') return 'ACCESS_AUD does not match the sign-in token.'
    if (error.claim === 'iss') return 'ACCESS_TEAM_DOMAIN does not match the sign-in token.'
    return 'The sign-in token is missing a required detail.'
  }
  // The signing keys come from the team domain, so a wrong domain usually fails here.
  return "Could not verify the token's signature. Check ACCESS_TEAM_DOMAIN."
}

/**
 * Verifies the Cloudflare Access token on a request. Anything missing or
 * unexpected is refused, including an app that has not been configured yet.
 * Who may sign in is decided by the Access application's policy alone.
 */
export async function authenticate(
  request: Request,
  env: Secrets,
  options: { isDevBuild: boolean; getKey?: JWTVerifyGetKey },
): Promise<AuthResult> {
  if (
    options.isDevBuild &&
    env.DEV_AUTH_BYPASS === 'true' &&
    LOOPBACK_HOSTS.has(new URL(request.url).hostname)
  ) {
    return { ok: true, email: 'dev@localhost' }
  }

  // Values pasted into the dashboard can pick up stray spaces or newlines.
  const teamDomain = env.ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, '')
  const audience = env.ACCESS_AUD?.trim()
  if (!teamDomain || !audience) {
    // Names the settings only, never their values.
    const missing = [!teamDomain && 'ACCESS_TEAM_DOMAIN', !audience && 'ACCESS_AUD'].filter(Boolean)
    return {
      ok: false,
      status: 503,
      message: `Login is not configured. Missing or empty: ${missing.join(', ')}. See docs/setup.md.`,
    }
  }

  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token) return notSignedIn('Cloudflare Access sent no sign-in token.')

  try {
    const { payload } = await jwtVerify(token, options.getKey ?? remoteKeys(teamDomain), {
      issuer: teamDomain,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : ''
    // A signed-in person has an email. Service tokens do not, and are refused.
    if (!email) return notSignedIn('The sign-in token has no email address.')
    return { ok: true, email }
  } catch (error) {
    const reason = whyRejected(error)
    console.warn('Access token rejected:', reason, error instanceof errors.JOSEError ? error.code : '')
    return notSignedIn(reason)
  }
}
