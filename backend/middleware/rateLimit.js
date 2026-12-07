// Per-visitor request limits.
//
// Counts are kept in MongoDB (rate_limits, cleaned up by a TTL index), so the limit holds
// across serverless instances. When the database is offline the count falls back to this
// process's memory, which still stops a burst against a single instance.
//
// The visitor is identified by request.ip only. Fastify sets it from the socket, or from
// a trusted proxy header when TRUST_PROXY is on; on Vercel the entry point (api/index.js)
// passes Vercel's own x-real-ip. A visitor can never pick their identity with a header.
import { ensureDb, getCollection } from '../config/db.js'

const memory = new Map()

setInterval(() => {
  const now = Date.now()
  for (const [key, record] of memory.entries()) {
    if (record.resetAt < now) memory.delete(key)
  }
}, 600000).unref()

function countInMemory(key, windowMs) {
  const now = Date.now()
  let record = memory.get(key)
  if (!record || record.resetAt < now) {
    record = { count: 0, resetAt: now + windowMs }
    memory.set(key, record)
  }
  record.count += 1
  return record
}

async function countInDb(key, windowMs) {
  await ensureDb()
  const col = getCollection('rate_limits')
  if (!col) return null
  const now = new Date()
  const fresh = new Date(now.getTime() + windowMs)
  // One atomic step: start a new window when the old one has ended, else add one
  const record = await col.findOneAndUpdate(
    { _id: key },
    [
      {
        $set: {
          count: { $cond: [{ $lt: [{ $ifNull: ['$resetAt', now] }, now] }, 1, { $add: [{ $ifNull: ['$count', 0] }, 1] }] },
          resetAt: { $cond: [{ $lt: [{ $ifNull: ['$resetAt', now] }, now] }, fresh, { $ifNull: ['$resetAt', fresh] }] },
        },
      },
    ],
    { upsert: true, returnDocument: 'after' },
  )
  if (!record) return null
  return { count: record.count, resetAt: new Date(record.resetAt).getTime() }
}

export function clientIp(request) {
  return String(request.ip || 'unknown').slice(0, 64)
}

// Checks one named limit for a key. Returns { allowed, retryAfter }.
export async function hitLimit(bucket, key, { maxRequests, windowMs }) {
  const id = `${bucket}:${key}`
  let record = null
  try {
    record = await countInDb(id, windowMs)
  } catch {
    record = null
  }
  if (!record) record = countInMemory(id, windowMs)
  const retryAfter = Math.max(1, Math.ceil((record.resetAt - Date.now()) / 1000))
  return { allowed: record.count <= maxRequests, remaining: Math.max(0, maxRequests - record.count), retryAfter }
}

/**
 * A Fastify preHandler that limits each visitor (by IP) within a time window.
 */
export function createRateLimiter({ bucket = 'general', maxRequests = 60, windowMs = 60000 } = {}) {
  return async function rateLimitHook(request, reply) {
    const result = await hitLimit(bucket, clientIp(request), { maxRequests, windowMs })
    reply.header('X-RateLimit-Limit', maxRequests)
    reply.header('X-RateLimit-Remaining', result.remaining)
    if (!result.allowed) {
      reply.header('Retry-After', result.retryAfter)
      return reply.status(429).send({
        ok: false,
        error: 'Too many requests. Please wait a little and try again.',
        retryAfter: result.retryAfter,
      })
    }
  }
}
