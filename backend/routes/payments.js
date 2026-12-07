import { getAdminSession } from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import {
  handleCreatePaymentOrder,
  handleGetStreamUrl,
  handlePaymentWebhook,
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

export default async function paymentRoutes(fastify) {
  fastify.post('/payments/create-order', { preHandler: paymentLimiter }, async (request, reply) =>
    sendResult(reply, await handleCreatePaymentOrder(request.body)),
  )

  fastify.post('/payments/verify', { preHandler: paymentLimiter }, async (request, reply) =>
    sendResult(reply, await handleVerifyPaymentOrder(request.body)),
  )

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

  // A buyer (with a signed access token or a real paid order) or the signed-in admin
  fastify.post('/videos/stream-url', { preHandler: streamLimiter }, async (request, reply) => {
    const isAdmin = Boolean(await getAdminSession(request))
    return sendResult(reply, await handleGetStreamUrl(request.body, { isAdmin }))
  })

  fastify.post('/collaborations', { preHandler: collabLimiter }, async (request, reply) =>
    sendResult(reply, await handleSubmitCollaboration(request.body)),
  )
}
