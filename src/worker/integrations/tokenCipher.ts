// Bank tokens are stored encrypted (AES-GCM). The key is a Worker secret, so a
// copy of the database is not enough to use them.

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

export async function tokenCipher(base64Key: string) {
  let raw: Uint8Array<ArrayBuffer>
  try {
    raw = fromBase64(base64Key.trim())
  } catch {
    raw = new Uint8Array()
  }
  if (raw.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 random bytes in base64')
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  // The connection's ID is bound in, so tokens cannot be moved from one row to another.
  const params = (iv: Uint8Array<ArrayBuffer>, id: string) => ({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) })

  return {
    async encrypt(value: unknown, id: string): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const sealed = await crypto.subtle.encrypt(params(iv, id), key, new TextEncoder().encode(JSON.stringify(value)))
      return `${toBase64(iv)}.${toBase64(new Uint8Array(sealed))}`
    },
    async decrypt<T>(stored: string, id: string): Promise<T> {
      const [iv = '', sealed = ''] = stored.split('.')
      const opened = await crypto.subtle.decrypt(params(fromBase64(iv), id), key, fromBase64(sealed))
      return JSON.parse(new TextDecoder().decode(opened)) as T
    },
  }
}
export type TokenCipher = Awaited<ReturnType<typeof tokenCipher>>
