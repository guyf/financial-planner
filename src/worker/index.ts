import { createApp } from './app'
import type { AppEnv } from './env'

export default createApp({ isDevBuild: import.meta.env.DEV }) satisfies ExportedHandler<AppEnv>
