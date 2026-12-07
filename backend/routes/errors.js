// Errors from visitors' browsers are kept for 30 days (error_logs, TTL index), so problems
// on phones nobody here owns can still be seen. The admin's Settings page shows the count.
import { ensureDb, getCollection } from '../config/db.js'
import { createRateLimiter } from '../middleware/rateLimit.js'

const errorLimiter = createRateLimiter({ bucket: 'client_errors', maxRequests: 10, windowMs: 600_000 })
const clip = (value, max) => String(value ?? '').slice(0, max)

export async function logError(entry) {
  try {
    await ensureDb()
    await getCollection('error_logs')?.insertOne({ ...entry, createdAt: new Date() })
  } catch {
    // Logging must never break a request
  }
}

export default async function errorRoutes(fastify) {
  fastify.post('/client-errors', { preHandler: errorLimiter }, async (request) => {
    const body = request.body || {}
    await logError({
      source: 'browser',
      message: clip(body.message, 500),
      stack: clip(body.stack, 2000),
      url: clip(body.url, 300),
      userAgent: clip(request.headers['user-agent'], 300),
    })
    return { ok: true }
  })
}
