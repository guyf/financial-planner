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

/** The one file in a multipart upload, within a size limit. */
export async function uploadedFile(request: Request, maxBytes: number): Promise<File> {
  if (Number(request.headers.get('Content-Length') ?? 0) > maxBytes + 100_000) throw new BadRequest()
  const form = await request.formData().catch(() => {
    throw new BadRequest()
  })
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0 || file.size > maxBytes) throw new BadRequest()
  return file
}
