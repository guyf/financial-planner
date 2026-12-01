import type { HonoRequest } from 'hono'
import type { z } from 'zod'

export class BadRequest extends Error {}

/** The request's JSON body, checked against a schema. */
export async function readBody<T extends z.ZodType>(request: HonoRequest, schema: T): Promise<z.output<T>> {
  const body: unknown = await request.json().catch(() => {
    throw new BadRequest()
  })
  const result = schema.safeParse(body)
  if (!result.success) throw new BadRequest()
  return result.data
}
