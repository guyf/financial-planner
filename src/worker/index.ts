import { createApp } from './app'
import type { AppEnv } from './env'
import { scheduledSync } from './schedule'

export { BankSyncWorkflow } from './workflows/bankSync'

const app = createApp({ isDevBuild: import.meta.env.DEV })

export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    await scheduledSync(env, new Date(controller.scheduledTime))
  },
} satisfies ExportedHandler<AppEnv>
