// Builds the Fastify app. The same app runs locally (backend/server.js, port 3001) and on
// Vercel (api/index.js, one function for every /api route), so both behave the same way.
import Fastify from 'fastify'
import cors from '@fastify/cors'
import dotenv from 'dotenv'
import { isProduction } from './middleware/auth.js'
import { sanitizeRequestHook } from './middleware/sanitize.js'
import accountRoutes from './routes/account.js'
import adminRoutes from './routes/admin.js'
import authRoutes from './routes/auth.js'
import contentRoutes from './routes/content.js'
import emailRoutes from './routes/email.js'
import errorRoutes, { logError } from './routes/errors.js'
import paymentRoutes from './routes/payments.js'
import webhookRoutes from './routes/webhooks.js'
import { isDbConnected, ensureDb } from './config/db.js'
import { smtpConfigured } from './mailer.js'

dotenv.config()
dotenv.config({ path: '.env.local' })

const hostOf = (value) => {
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).host
  } catch {
    return ''
  }
}

// Sites allowed to send changes to this API (anything else is a cross-site request)
function allowedHosts() {
  return new Set(
    [
      'fieldofsoma.com',
      'www.fieldofsoma.com',
      'fieldofsoma.vercel.app',
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
      ...(process.env.ALLOWED_ORIGINS || '').split(','),
    ]
      .filter(Boolean)
      .map((value) => hostOf(value.trim()))
      .filter(Boolean),
  )
}

const isLocalhost = (host) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)

export async function buildApp() {
  const app = Fastify({
    // Only trust proxy headers when told the server sits behind a proxy that sets them.
    // On Vercel, api/index.js passes the visitor's address itself.
    trustProxy: process.env.TRUST_PROXY === 'true',
    bodyLimit: 1024 * 1024,
    logger: {
      level: isProduction() ? 'info' : 'warn',
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-razorpay-signature"]',
        'req.headers["x-cal-signature-256"]',
        'body.password',
        'body.newPassword',
        'body.code',
        'body.intentToken',
        'body.accessToken',
        'body.razorpay_signature',
      ],
    },
  })

  // JSON bodies keep their raw text too, which webhook signatures are checked against
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    request.rawBody = body
    if (!body) return done(null, {})
    try {
      done(null, JSON.parse(body))
    } catch {
      const error = new Error('The request body is not valid JSON.')
      error.statusCode = 400
      done(error)
    }
  })
  // Photo & audio uploads arrive as raw bytes
  app.addContentTypeParser(['image/webp', 'image/jpeg', 'image/png'], { parseAs: 'buffer', bodyLimit: 8 * 1024 * 1024 }, (request, body, done) =>
    done(null, body),
  )
  app.addContentTypeParser(
    ['audio/mpeg', 'audio/mp3', 'audio/x-mpeg', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/webm', 'audio/flac', 'application/octet-stream'],
    { parseAs: 'buffer', bodyLimit: 15 * 1024 * 1024 },
    (request, body, done) => done(null, body),
  )

  app.addHook('preValidation', sanitizeRequestHook)

  // Cross-site request defence for anything that changes data. Webhooks are signed instead.
  const hosts = allowedHosts()
  app.addHook('preValidation', async (request, reply) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return
    if (request.url.startsWith('/api/payments/webhook') || request.url.startsWith('/api/webhooks/')) return
    const origin = request.headers.origin || request.headers.referer
    if (!origin) return
    const host = hostOf(origin)
    if (hosts.has(host) || (!isProduction() && isLocalhost(host))) return
    return reply.status(403).send({ ok: false, error: 'This request came from another website.' })
  })

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin')
    reply.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    if (!reply.getHeader('Cache-Control')) reply.header('Cache-Control', 'no-store')
    reply.removeHeader('X-Powered-By')
    return payload
  })

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true)
      const host = hostOf(origin)
      cb(null, hosts.has(host) || (!isProduction() && isLocalhost(host)))
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    credentials: true,
    maxAge: 86400,
  })

  // Unexpected errors are logged with detail, but visitors only see a plain message
  app.setErrorHandler(async (error, request, reply) => {
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500
    if (status >= 500) {
      request.log.error(error)
      await logError({ source: 'server', message: String(error.message).slice(0, 500), stack: String(error.stack).slice(0, 2000), url: request.url })
    }
    reply.status(status).send({
      ok: false,
      error: status >= 500 ? 'Something went wrong on our side. Please try again.' : error.message,
    })
  })

  // Every route's address and method, so a known address asked with the wrong method can
  // answer 405 Method Not Allowed instead of 404. (CORS preflight OPTIONS is left to its plugin.)
  const routeMethods = []
  app.addHook('onRoute', ({ method, url }) => {
    const methods = (Array.isArray(method) ? method : [method]).filter((m) => m !== 'OPTIONS')
    if (!methods.length || url.includes('*')) return
    const pattern = new RegExp(`^${url.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:[^/]+/g, '[^/]+')}/?$`)
    routeMethods.push({ pattern, methods })
  })

  app.setNotFoundHandler(async (request, reply) => {
    const path = request.url.split('?')[0]
    const allowed = new Set(routeMethods.filter((route) => route.pattern.test(path)).flatMap((route) => route.methods))
    if (allowed.size) {
      return reply
        .status(405)
        .header('Allow', [...allowed].join(', '))
        .send({ ok: false, error: 'This address does not accept that kind of request.' })
    }
    return reply.status(404).send({ ok: false, error: 'Not found.' })
  })

  app.get('/api/health', async () => {
    await ensureDb()
    return {
      status: 'ok',
      database: isDbConnected() ? 'connected' : 'offline',
      email: smtpConfigured() ? 'configured' : 'missing',
      timestamp: new Date().toISOString(),
    }
  })

  for (const routes of [authRoutes, adminRoutes, accountRoutes, contentRoutes, emailRoutes, paymentRoutes, webhookRoutes, errorRoutes]) {
    await app.register(routes, { prefix: '/api' })
  }

  return app
}

let ready = null
// One app per process, reused across serverless invocations
export function getApp() {
  ready ??= buildApp().then(async (app) => {
    await app.ready()
    return app
  })
  return ready
}
