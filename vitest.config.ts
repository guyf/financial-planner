import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
          // Made-up bank settings, so that the real Workflow can start. Nothing here reaches a bank.
          TL_CLIENT_ID: 'sandbox-test',
          TL_CLIENT_SECRET: 'client-secret',
          TOKEN_ENCRYPTION_KEY: btoa('k'.repeat(32)),
        },
      },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
}))
