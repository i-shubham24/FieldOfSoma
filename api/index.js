// The only Vercel function. vercel.json sends every /api/* request here, and the same
// Fastify app that runs locally (backend/app.js) answers it.
import { getApp } from '../backend/app.js'

const MAX_BODY = 9 * 1024 * 1024

// The exact request bytes, so webhook signatures can be checked against them
async function readBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  if (!req.readableEnded) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY) throw Object.assign(new Error('Request too large'), { statusCode: 413 })
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    }
    return Buffer.concat(chunks)
  }
  // The body was already read by the platform: use what it kept
  const body = req.body
  if (body === undefined || body === null) return undefined
  if (Buffer.isBuffer(body) || typeof body === 'string') return body
  return JSON.stringify(body)
}

// vercel.json rewrites /api/<path> to /api/index?__path=<path>; rebuild the original URL
function originalUrl(req) {
  const url = new URL(req.url, 'http://local')
  const path = url.searchParams.get('__path')
  if (path === null) return url.pathname + url.search
  url.searchParams.delete('__path')
  const query = url.searchParams.toString()
  return `/api/${path.replace(/^\/+/, '')}${query ? `?${query}` : ''}`
}

// Vercel sets x-real-ip itself; nothing the visitor sends can change it
const visitorIp = (req) => String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()

export default async function handler(req, res) {
  try {
    const app = await getApp()
    const headers = { ...req.headers }
    delete headers['content-length']

    const response = await app.inject({
      method: req.method,
      url: originalUrl(req),
      headers,
      payload: await readBody(req),
      remoteAddress: visitorIp(req),
    })

    res.statusCode = response.statusCode
    for (const [name, value] of Object.entries(response.headers)) {
      if (['content-length', 'transfer-encoding', 'connection'].includes(name)) continue
      res.setHeader(name, value)
    }
    res.end(response.rawPayload)
  } catch (error) {
    console.error('[api] ', error)
    res.statusCode = error.statusCode || 500
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify({ ok: false, error: error.statusCode === 413 ? 'Request too large.' : 'Something went wrong on our side.' }))
  }
}
