import { generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'
import { authenticate } from '../src/worker/auth/access'

const config = {
  ACCESS_TEAM_DOMAIN: 'https://example.cloudflareaccess.com',
  ACCESS_AUD: 'test-audience',
  ALLOWED_EMAILS: 'alex@example.com, sam@example.com',
}

let keys: CryptoKeyPair
let otherKeys: CryptoKeyPair

beforeAll(async () => {
  keys = await generateKeyPair('RS256')
  otherKeys = await generateKeyPair('RS256')
})

interface TokenOptions {
  email?: string
  audience?: string
  issuer?: string
  expires?: string | null
  key?: CryptoKey
}

async function token(options: TokenOptions = {}) {
  const jwt = new SignJWT({ email: options.email ?? 'alex@example.com' })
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
  it('accepts a valid token for an allowed email', async () => {
    expect(await check(await token({ email: 'Sam@Example.com' }))).toEqual({
      ok: true,
      email: 'sam@example.com',
    })
  })

  it.each(['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'ALLOWED_EMAILS'])('fails closed without %s', async (name) => {
    expect(await check(await token(), { ...config, [name]: '' })).toMatchObject({ ok: false, status: 503 })
  })

  it('refuses a request with no token', async () => {
    expect(await check()).toMatchObject({ ok: false, status: 401 })
  })

  it.each<[string, () => TokenOptions]>([
    ['wrong audience', () => ({ audience: 'another-app' })],
    ['wrong issuer', () => ({ issuer: 'https://other.cloudflareaccess.com' })],
    ['expired', () => ({ expires: '-1m' })],
    ['no expiry', () => ({ expires: null })],
    ['signed by another key', () => ({ key: otherKeys.privateKey })],
  ])('refuses a token that is %s', async (_name, options) => {
    expect(await check(await token(options()))).toMatchObject({ ok: false, status: 401 })
  })

  it('refuses an email that is not on the list', async () => {
    expect(await check(await token({ email: 'eve@example.com' }))).toMatchObject({ ok: false, status: 403 })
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
