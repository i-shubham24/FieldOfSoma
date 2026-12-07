// Buyers have no password. To open their classes on a new phone or computer they enter
// their email, get a 6-digit code, and the server hands back an access token for every
// class they paid for.
import crypto from 'node:crypto'
import { ensureDb, getCollection } from '../config/db.js'
import { sendSimpleEmail, smtpConfigured } from '../mailer.js'
import { createRateLimiter, hitLimit } from '../middleware/rateLimit.js'
import { checkCode, createCode } from '../services/codes.js'
import { issueEntitlementToken } from '../services/razorpay.js'

const requestLimiter = createRateLimiter({ bucket: 'account_code', maxRequests: 5, windowMs: 600_000 })
const verifyLimiter = createRateLimiter({ bucket: 'account_verify', maxRequests: 10, windowMs: 600_000 })

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())

async function paidOrders(email) {
  await ensureDb()
  const col = getCollection('orders')
  if (!col) return null
  return col.find({ email, status: 'Paid' }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
}

export default async function accountRoutes(fastify) {
  fastify.post('/account/request-code', { preHandler: requestLimiter }, async (request, reply) => {
    const email = String(request.body?.email || '').trim().toLowerCase()
    if (!isEmail(email)) {
      reply.status(400)
      return { ok: false, error: 'Please enter a valid email address.' }
    }
    const perEmail = await hitLimit('account_email', email, { maxRequests: 5, windowMs: 3_600_000 })
    if (!perEmail.allowed) {
      reply.status(429)
      return { ok: false, error: 'Too many codes asked for. Please wait an hour.' }
    }

    const orders = await paidOrders(email)
    if (orders === null || !smtpConfigured()) {
      reply.status(503)
      return { ok: false, error: 'Sign-in is not working just now. Please write to Kirti and she will help.' }
    }

    // The reply is the same whether or not this email has bought anything, so nobody can
    // use this form to find out who the students are.
    if (!orders.length) return { ok: true, challengeId: crypto.randomBytes(18).toString('base64url') }

    const { challengeId, code, minutes } = await createCode({ purpose: 'buyer', email })
    try {
      await sendSimpleEmail({
        to: email,
        subject: `Your Field of Soma code: ${code}`,
        heading: 'Your code',
        paragraphs: [`Enter ${code} on the website to open your classes. It works for ${minutes} minutes.`, 'If you did not ask for this, you can ignore this email.'],
      })
    } catch (err) {
      request.log.error(err, 'Could not send buyer code')
      reply.status(503)
      return { ok: false, error: 'We could not send the email just now. Please try again in a minute.' }
    }
    return { ok: true, challengeId }
  })

  fastify.post('/account/verify', { preHandler: verifyLimiter }, async (request, reply) => {
    const { challengeId, code } = request.body || {}
    const result = await checkCode({ challengeId, code, purpose: 'buyer' })
    if (!result.ok) {
      reply.status(401)
      return result
    }
    // Older orders may list only their items
    const orders = ((await paidOrders(result.email)) || []).map((order) => ({
      ...order,
      classIds: Array.isArray(order.classIds) ? order.classIds : (order.items || []).map((item) => item.id).filter(Boolean),
      total: order.total ?? order.amount,
      currency: order.currency || 'INR',
    }))
    return {
      ok: true,
      email: result.email,
      orders: orders.map((order) => ({
        id: order.id,
        classIds: order.classIds,
        total: order.total,
        currency: order.currency,
        name: order.name,
        email: order.email,
        paymentId: order.paymentId,
        mode: order.mode,
        createdAt: order.createdAt,
        accessToken: issueEntitlementToken({
          orderId: order.id,
          paymentId: order.paymentId,
          email: order.email,
          classIds: order.classIds,
          total: order.total,
          currency: order.currency,
        }),
      })),
    }
  })
}
