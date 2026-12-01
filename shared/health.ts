import { z } from 'zod'

export const healthSchema = z.object({
  user: z.string(),
  database: z.enum(['ok', 'migration-needed']),
})

export type Health = z.infer<typeof healthSchema>
