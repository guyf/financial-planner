// Asks Claude for a category. The reply is constrained to the categories offered.
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import type { ModelAnswer } from '../../core/categorise/types.ts'

export const DEFAULT_MODEL = 'claude-haiku-4-5-20251001'

export type Classifier = (system: string, message: string, categoryKeys: string[]) => Promise<ModelAnswer | null>

export function claudeClassifier(apiKey: string, model: string, fetcher?: typeof fetch): Classifier {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 30_000, fetch: fetcher })
  return async (system, message, categoryKeys) => {
    const category = z.enum(categoryKeys as [string, ...string[]])
    try {
      const response = await client.messages.parse({
        model,
        max_tokens: 1_000,
        system,
        messages: [{ role: 'user', content: message }],
        output_config: {
          format: zodOutputFormat(z.object({ category, confidence: z.number(), alternatives: z.array(category) })),
        },
      })
      // A refusal or a reply cut short has nothing usable in it.
      return response.stop_reason === 'end_turn' ? (response.parsed_output ?? null) : null
    } catch (error) {
      // An API error (bad key, rate limit, outage) would hit every transaction, so it stops the
      // run and leaves the rest waiting. Anything else is a reply that could not be read.
      if (error instanceof Anthropic.APIError) throw error
      console.warn('A categorisation reply could not be read')
      return null
    }
  }
}
