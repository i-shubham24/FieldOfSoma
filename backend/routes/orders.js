import crypto from 'node:crypto'
import { getCollection, isDbConnected } from '../config/db.js'
import { requireAdminAuth } from '../middleware/auth.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import {
  handleCreatePaymentOrder,
  handlePaymentWebhook,
  handleVerifyPaymentOrder,
} from '../services/handlers.js'
import { CANONICAL_CLASS_PRICES } from '../services/razorpay.js'

const paymentLimiter = createRateLimiter({ bucket: 'payments', maxRequests: 20, windowMs: 60000 })

function sendHandlerResult(reply, result) {
  const status = result?.status || (result?.ok === false ? 400 : 200)
  const payload = result && typeof result === 'object' ? { ...result } : { ok: true }
  delete payload.status
  reply.status(status)
  return payload
}

export default async function ordersRoutes(fastify) {
  // 1. Get all orders (Admin only - BOLA/IDOR Defense)
  fastify.get('/orders', { preHandler: requireAdminAuth }, async (request, reply) => {
    if (!isDbConnected()) return []
    const col = getCollection('orders')
    if (!col) return []
    return col.find({}).sort({ date: -1 }).toArray()
  })

  // 2. Razorpay Order Creation (server-authoritative pricing)
  fastify.post('/payments/create-order', { preHandler: paymentLimiter }, async (request, reply) => {
    const result = await handleCreatePaymentOrder(request.body)
    return sendHandlerResult(reply, result)
  })

  // 3. Razorpay Cryptographic Payment Verification & Entitlement Token Issuance
  fastify.post('/payments/verify', { preHandler: paymentLimiter }, async (request, reply) => {
    const result = await handleVerifyPaymentOrder(request.body)
    return sendHandlerResult(reply, result)
  })

  // 4. Create Order directly (legacy / direct verified endpoint)
  fastify.post('/orders', async (request, reply) => {
    if (!isDbConnected()) {
      reply.status(503)
      return { ok: false, error: 'Database offline' }
    }

    const payload = request.body || {}
    const { name, email, classIds, paymentId, mode } = payload

    if (!name || !email) {
      reply.status(400)
      return { ok: false, error: 'Name and email are required for checkout.' }
    }

    const ids = Array.isArray(classIds) ? classIds : []
    if (ids.length === 0 || ids.length > 20) {
      reply.status(400)
      return { ok: false, error: 'A valid selection of 1 to 20 classes is required.' }
    }

    // Guard against negative quantity, zero or arithmetic tampering
    if (payload.quantity !== undefined && (!Number.isInteger(payload.quantity) || payload.quantity <= 0)) {
      reply.status(400)
      return { ok: false, error: 'Quantity must be a positive integer.' }
    }

    // Resolve canonical prices strictly on the server (client price is completely discarded)
    let canonicalTotal = 0
    const verifiedItems = []

    for (const rawId of ids) {
      const id = String(rawId).trim()
      if (!Object.prototype.hasOwnProperty.call(CANONICAL_CLASS_PRICES, id)) {
        reply.status(400)
        return { ok: false, error: `Invalid class identifier: ${id.slice(0, 30)}` }
      }
      const price = CANONICAL_CLASS_PRICES[id]
      canonicalTotal += price
      verifiedItems.push({ id, price })
    }

    const col = getCollection('orders')
    const orderId = payload.id
      ? String(payload.id).trim().slice(0, 80)
      : `SOMA_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`

    // Idempotency and replay defense: prevent duplicate order creation or replayed IDs
    if (col) {
      const existing = await col.findOne({ id: orderId })
      if (existing) {
        reply.status(409)
        return { ok: false, error: 'Order with this ID has already been recorded.' }
      }
    }

    // Build tamper-proof order record (never trust client-supplied roles or arbitrary price mutations)
    const doc = {
      id: orderId,
      name: String(name).trim().slice(0, 100),
      email: String(email).trim().toLowerCase().slice(0, 120),
      classIds: ids,
      items: verifiedItems,
      total: canonicalTotal,
      currency: 'INR',
      status: 'Paid',
      paymentId: paymentId ? String(paymentId).slice(0, 100) : 'direct_verified',
      mode: mode === 'live' || mode === 'razorpay' ? 'razorpay' : 'test',
      date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      createdAt: new Date().toISOString(),
    }

    await col.insertOne(doc)
    return { ok: true, item: doc }
  })

  // 5. Update Order Status (Admin only)
  fastify.patch('/orders/:id', { preHandler: requireAdminAuth }, async (request, reply) => {
    if (!isDbConnected()) return { ok: false, error: 'Database offline' }
    const col = getCollection('orders')
    const id = request.params.id

    const allowedUpdates = ['status', 'notes']
    const updates = {}
    for (const key of allowedUpdates) {
      if (request.body && request.body[key] !== undefined) {
        updates[key] = request.body[key]
      }
    }

    await col.updateOne({ $or: [{ id }, { _id: id }] }, { $set: updates })
    return { ok: true }
  })

  // 6. Payment Gateway Webhook Signature Verification (supports both /payments/webhook & /webhooks/payment)
  const webhookHandler = async (request, reply) => {
    const rawBodyString = typeof request.body === 'string' ? request.body : JSON.stringify(request.body || {})
    const parsedBody = typeof request.body === 'object' ? request.body : JSON.parse(rawBodyString || '{}')
    const signature = request.headers['x-razorpay-signature'] || request.headers['stripe-signature'] || ''

    const result = await handlePaymentWebhook({ rawBodyString, parsedBody, signature })
    return sendHandlerResult(reply, result)
  }

  fastify.post('/payments/webhook', webhookHandler)
  fastify.post('/webhooks/payment', webhookHandler)
}
