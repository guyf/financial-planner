/** Secrets and variables set in the Cloudflare dashboard (or .dev.vars locally). */
export interface Secrets {
  /** e.g. https://your-team.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string
  /** Audience (AUD) tag of the Access application. */
  ACCESS_AUD?: string
  /** Comma-separated email addresses allowed to use the app. */
  ALLOWED_EMAILS?: string
  /** Local development only. Ignored in production builds. */
  DEV_AUTH_BYPASS?: string
}

export type AppEnv = Env & Secrets
