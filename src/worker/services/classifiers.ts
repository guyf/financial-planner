import type { AppEnv } from '../env.ts'
import { claudeClassifier } from '../integrations/anthropic.ts'
import type { ClassifierFor } from './categorise.ts'

/** Categorisation is available only once the API key has been set. */
export const claudeFor = (env: AppEnv): ClassifierFor | null => {
  const key = env.ANTHROPIC_API_KEY?.trim()
  return key ? (model) => claudeClassifier(key, model) : null
}
