import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Set PLANNER_LOCAL_STATE to keep the local database somewhere else, such as outside the
// repository when it holds real data. It matches wrangler's --persist-to.
const statePath = process.env.PLANNER_LOCAL_STATE

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare(statePath ? { persistState: { path: statePath } } : {})],
})
