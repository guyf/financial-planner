const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Blocks cross-site writes that would ride on the Access cookie. */
export function isCrossSiteWrite(request: Request): boolean {
  if (SAFE_METHODS.has(request.method)) return false
  return request.headers.get('Origin') !== new URL(request.url).origin
}

export function withSecurityHeaders(response: Response, isDevBuild: boolean): Response {
  const result = new Response(response.body, response)
  result.headers.set('X-Content-Type-Options', 'nosniff')
  result.headers.set('X-Frame-Options', 'DENY')
  result.headers.set('Referrer-Policy', 'no-referrer')
  result.headers.set('Strict-Transport-Security', 'max-age=31536000')
  // The dev server needs inline scripts for hot reload, so the CSP is production only.
  if (!isDevBuild) {
    result.headers.set(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    )
  }
  return result
}
