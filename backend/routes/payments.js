import { getAdminSession, getBuyerSession } from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import {
  handleCreatePaymentOrder,
  handleGetStreamUrl,
  handlePaymentWebhook,
  handleRecordFailedPayment,
  handleSubmitCollaboration,
  handleVerifyPaymentOrder,
} from '../services/handlers.js'

const paymentLimiter = createRateLimiter({ bucket: 'payments', maxRequests: 20, windowMs: 60_000 })
const streamLimiter = createRateLimiter({ bucket: 'stream', maxRequests: 60, windowMs: 60_000 })
const collabLimiter = createRateLimiter({ bucket: 'collaborations', maxRequests: 5, windowMs: 600_000 })

export function sendResult(reply, result) {
  const status = result?.status || (result?.ok === false ? 400 : 200)
  const payload = result && typeof result === 'object' ? { ...result } : { ok: true }
  delete payload.status
  reply.status(status)
  return payload
}

async function requireBuyer(request, reply) {
  const buyer = await getBuyerSession(request)
  if (!buyer?.email) {
    reply.status(401)
    return null
  }
  return buyer
}

export default async function paymentRoutes(fastify) {
  fastify.post('/payments/create-order', { preHandler: paymentLimiter }, async (request, reply) => {
    const buyer = await requireBuyer(request, reply)
    if (!buyer) return { ok: false, error: 'Please sign in with your email before making a purchase.' }
    return sendResult(
      reply,
      await handleCreatePaymentOrder({
        ...(request.body || {}),
        email: buyer.email,
        name: buyer.name || request.body?.name || '',
      }),
    )
  })

  fastify.post('/payments/verify', { preHandler: paymentLimiter }, async (request, reply) => {
    const buyer = await requireBuyer(request, reply)
    if (!buyer) return { ok: false, error: 'Please sign in with your email before completing payment.' }
    return sendResult(
      reply,
      await handleVerifyPaymentOrder({
        ...(request.body || {}),
        email: buyer.email,
        name: buyer.name || request.body?.name || '',
      }),
    )
  })

  fastify.post('/payments/failed', { preHandler: paymentLimiter }, async (request, reply) => {
    const buyer = await requireBuyer(request, reply)
    if (!buyer) return { ok: false, error: 'Sign in required.' }
    return sendResult(
      reply,
      await handleRecordFailedPayment({
        ...(request.body || {}),
        email: buyer.email,
        name: buyer.name || request.body?.name || '',
      }),
    )
  })

  // Razorpay signs the exact bytes it sends, so the check uses the raw body
  fastify.post('/payments/webhook', async (request, reply) =>
    sendResult(
      reply,
      await handlePaymentWebhook({
        rawBodyString: request.rawBody ?? '',
        parsedBody: request.body,
        signature: request.headers['x-razorpay-signature'] || '',
      }),
    ),
  )

  // A buyer (with a signed access token, logged-in paid order, or signed-in admin) or free preview
  fastify.post('/videos/stream-url', { preHandler: streamLimiter }, async (request, reply) => {
    const [adminSession, buyerSession] = await Promise.all([getAdminSession(request), getBuyerSession(request)])
    return sendResult(
      reply,
      await handleGetStreamUrl(request.body, {
        isAdmin: Boolean(adminSession),
        buyerEmail: buyerSession?.email || '',
      }),
    )
  })

  fastify.post('/collaborations', { preHandler: collabLimiter }, async (request, reply) =>
    sendResult(reply, await handleSubmitCollaboration(request.body)),
  )
}
