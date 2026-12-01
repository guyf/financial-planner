import { generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'
import { authenticate } from '../src/worker/auth/access'

const config = {
  ACCESS_TEAM_DOMAIN: 'https://example.cloudflareaccess.com',
  ACCESS_AUD: 'test-audience',
}

let keys: CryptoKeyPair
let otherKeys: CryptoKeyPair

beforeAll(async () => {
  keys = await generateKeyPair('RS256')
  otherKeys = await generateKeyPair('RS256')
})

interface TokenOptions {
  email?: string | null
  audience?: string
  issuer?: string
  expires?: string | null
  key?: CryptoKey
}

async function token(options: TokenOptions = {}) {
  const claims = options.email === null ? {} : { email: options.email ?? 'alex@example.com' }
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256' })
    .setAudience(options.audience ?? config.ACCESS_AUD)
    .setIssuer(options.issuer ?? config.ACCESS_TEAM_DOMAIN)
  if (options.expires !== null) jwt.setExpirationTime(options.expires ?? '5m')
  return jwt.sign(options.key ?? keys.privateKey)
}

function check(jwt?: string, env: object = config, url = 'https://planner.example.com/', isDevBuild = false) {
  const headers: Record<string, string> = jwt ? { 'Cf-Access-Jwt-Assertion': jwt } : {}
  return authenticate(new Request(url, { headers }), env, {
    isDevBuild,
    getKey: async () => keys.publicKey,
  })
}

describe('authenticate', () => {
  it('accepts a valid token and lower-cases the email', async () => {
    expect(await check(await token({ email: 'Sam@Example.com' }))).toEqual({
      ok: true,
      email: 'sam@example.com',
    })
  })

  it.each(['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD'])('fails closed without %s and names it', async (name) => {
    expect(await check(await token(), { ...config, [name]: '  ' })).toEqual({
      ok: false,
      status: 503,
      message: `Login is not configured. Missing or empty: ${name}. See docs/setup.md.`,
    })
  })

  it('names both settings when neither is set', async () => {
    expect(await check(undefined, {})).toMatchObject({
      message: expect.stringContaining('ACCESS_TEAM_DOMAIN, ACCESS_AUD'),
    })
  })

  it('ignores stray spaces around the settings', async () => {
    const padded = {
      ACCESS_TEAM_DOMAIN: ` ${config.ACCESS_TEAM_DOMAIN}/\n`,
      ACCESS_AUD: ` ${config.ACCESS_AUD}\n`,
    }
    expect(await check(await token(), padded)).toMatchObject({ ok: true })
  })

  const refusal = (reason: string) => ({ ok: false, status: 401, message: `Not signed in. ${reason}` })

  it('refuses a request with no token', async () => {
    expect(await check()).toEqual(refusal('Cloudflare Access sent no sign-in token.'))
  })

  it.each<[string, () => TokenOptions, string]>([
    ['wrong audience', () => ({ audience: 'another-app' }), 'ACCESS_AUD does not match'],
    ['wrong issuer', () => ({ issuer: 'https://other.cloudflareaccess.com' }), 'ACCESS_TEAM_DOMAIN does not match'],
    ['expired', () => ({ expires: '-1m' }), 'has expired'],
    ['no expiry', () => ({ expires: null }), 'missing a required detail'],
    ['signed by another key', () => ({ key: otherKeys.privateKey }), "Could not verify the token's signature"],
  ])('refuses a token that is %s and says why', async (_name, options, reason) => {
    expect(await check(await token(options()))).toMatchObject({
      status: 401,
      message: expect.stringContaining(reason),
    })
  })

  it('points at the team domain when the signing keys cannot be fetched', async () => {
    const request = new Request('https://planner.example.com/', {
      headers: { 'Cf-Access-Jwt-Assertion': await token() },
    })
    const result = await authenticate(request, { ...config, ACCESS_TEAM_DOMAIN: 'not-a-url' }, { isDevBuild: false })
    expect(result).toEqual(refusal("Could not verify the token's signature. Check ACCESS_TEAM_DOMAIN."))
  })

  it('refuses a valid token with no email, such as a service token', async () => {
    expect(await check(await token({ email: null }))).toEqual(refusal('The sign-in token has no email address.'))
  })

  const bypass = { DEV_AUTH_BYPASS: 'true' }

  it('allows the bypass only for a dev build on localhost', async () => {
    expect(await check(undefined, bypass, 'http://localhost:5173/', true)).toMatchObject({ ok: true })
  })

  it('ignores the bypass in a production build', async () => {
    expect(await check(undefined, bypass, 'http://localhost:5173/', false)).toMatchObject({ ok: false })
  })

  it('ignores the bypass on any other host', async () => {
    expect(await check(undefined, bypass, 'https://planner.example.com/', true)).toMatchObject({ ok: false })
  })
})
