/** Secrets and variables set in the Cloudflare dashboard (or .dev.vars locally). */
export interface Secrets {
  /** e.g. https://your-team.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string
  /** Audience (AUD) tag of the Access application. */
  ACCESS_AUD?: string
  /** Needed to categorise transactions. Without it, categorisation is switched off. */
  ANTHROPIC_API_KEY?: string
  /** Bank sync needs all three. */
  TL_CLIENT_ID?: string
  TL_CLIENT_SECRET?: string
  /** 32 random bytes in base64, used to encrypt bank tokens. */
  TOKEN_ENCRYPTION_KEY?: string
  /** Local development only. Ignored in production builds. */
  DEV_AUTH_BYPASS?: string
}

export type AppEnv = Env & Secrets
