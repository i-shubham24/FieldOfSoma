import { getCorsOrigin, isSameOriginAllowed } from './handlers.js'

/**
 * Shared adapter for Vercel Serverless functions under api/* so every endpoint enforces
 * identical CORS allowlisting, CSRF origin checks, security headers, and JSON handling.
 */
export function runVercelEndpoint(handler, { methods = ['POST'], skipOriginCheck = false } = {}) {
  return async function vercelHandler(req, res) {
    const origin = req.headers?.origin
    const allowedOrigin = getCorsOrigin(origin)
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin)
      res.setHeader('Vary', 'Origin')
    }
    res.setHeader('Access-Control-Allow-Methods', `${methods.join(', ')}, OPTIONS`)
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-key')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')

    if (req.method === 'OPTIONS') {
      return res.status(204).end()
    }

    if (!methods.includes(req.method)) {
      return res.status(405).json({ ok: false, error: 'Method not allowed' })
    }

    if (!skipOriginCheck && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!isSameOriginAllowed(req.headers)) {
        return res.status(403).json({ ok: false, error: 'Forbidden: Cross-site request rejected.' })
      }
    }

    try {
      const raw = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
      const result = await handler(raw, req)
      const status = result?.status || (result?.ok === false ? 400 : 200)
      const payload = result && typeof result === 'object' ? { ...result } : { ok: true }
      delete payload.status
      return res.status(status).json(payload)
    } catch (err) {
      console.error('[Vercel API Error]:', err?.message || err)
      return res.status(500).json({ ok: false, error: 'Internal server error' })
    }
  }
}
