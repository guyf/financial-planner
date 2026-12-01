import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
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

  const teamDomain = env.ACCESS_TEAM_DOMAIN?.replace(/\/+$/, '')
  const audience = env.ACCESS_AUD
  if (!teamDomain || !audience) {
    return { ok: false, status: 503, message: 'Login is not configured. See docs/setup.md.' }
  }

  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token) return { ok: false, status: 401, message: 'Not signed in.' }

  try {
    const { payload } = await jwtVerify(token, options.getKey ?? remoteKeys(teamDomain), {
      issuer: teamDomain,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : ''
    // A signed-in person has an email. Service tokens do not, and are refused.
    if (!email) return { ok: false, status: 401, message: 'Not signed in.' }
    return { ok: true, email }
  } catch {
    return { ok: false, status: 401, message: 'Not signed in.' }
  }
}
