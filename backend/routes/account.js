// Buyers sign in or create an account with email + password (hashed with salted scrypt),
// and can also recover classes with a 6-digit email code when email delivery is configured.
// Signing in sets an HttpOnly session cookie (soma_buyer), unlocks every class they
// purchased across devices, and is required before making a new checkout payment.
import { ensureDb, getCollection } from '../config/db.js'
import { sendSimpleEmail, smtpConfigured } from '../mailer.js'
import { createBuyerSession, destroyBuyerSession, getBuyerSession, hashPassword, verifyPassword } from '../middleware/auth.js'
import { createRateLimiter, hitLimit } from '../middleware/rateLimit.js'
import { checkCode, createCode } from '../services/codes.js'
import { issueEntitlementToken } from '../services/razorpay.js'
import { validateNewPassword } from '../../src/lib/password.js'

const authLimiter = createRateLimiter({ bucket: 'account_auth', maxRequests: 12, windowMs: 600_000 })
const requestLimiter = createRateLimiter({ bucket: 'account_code', maxRequests: 5, windowMs: 600_000 })
const verifyLimiter = createRateLimiter({ bucket: 'account_verify', maxRequests: 10, windowMs: 600_000 })

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())
const cleanName = (value) => String(value || '').trim().slice(0, 100)

async function paidOrders(email) {
  await ensureDb()
  const col = getCollection('orders')
  if (!col) return null
  return col.find({ email, status: 'Paid' }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray()
}

function formatOrders(rawOrders) {
  return (rawOrders || []).map((order) => {
    const classIds = Array.isArray(order.classIds) ? order.classIds : (order.items || []).map((item) => item.id).filter(Boolean)
    const total = order.total ?? order.amount
    const currency = order.currency || 'INR'
    return {
      id: order.id,
      classIds,
      total,
      currency,
      name: order.name,
      email: order.email,
      paymentId: order.paymentId,
      mode: order.mode,
      createdAt: order.createdAt,
      accessToken: issueEntitlementToken({
        orderId: order.id,
        paymentId: order.paymentId,
        email: order.email,
        classIds,
        total,
        currency,
      }),
    }
  })
}

async function upsertMember({ email, name, orders, passwordHash = '' }) {
  const col = getCollection('members')
  if (!col) return { email, name }
  const existing = await col.findOne({ email }, { projection: { _id: 0 } })
  const owns = [...new Set(orders.flatMap((o) => o.classIds || []))]
  const spent = orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0)
  const resolvedName = cleanName(name) || existing?.name || orders[0]?.name || email.split('@')[0]
  const joined =
    existing?.joined ||
    new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
  await col.updateOne(
    { email },
    {
      $setOnInsert: {
        id: `m_${Date.now()}`,
        email,
        joined,
        fieldNotes: false,
        note: '',
        createdAt: new Date().toISOString(),
      },
      $set: {
        name: resolvedName,
        owns,
        spent,
        lastVisit: 'Today',
        ...(passwordHash ? { passwordHash } : {}),
        updatedAt: new Date().toISOString(),
      },
    },
    { upsert: true },
  )
  return { email, name: resolvedName }
}

export default async function accountRoutes(fastify) {
  fastify.get('/account/session', async (request) => {
    const session = await getBuyerSession(request)
    if (!session?.email) {
      return { ok: true, authenticated: false, user: null, orders: [] }
    }
    const email = session.email
    const rawOrders = (await paidOrders(email)) || []
    const orders = formatOrders(rawOrders)
    const member = await getCollection('members')?.findOne({ email }, { projection: { _id: 0, name: 1 } })
    const name = session.name || member?.name || rawOrders[0]?.name || ''
    return {
      ok: true,
      authenticated: true,
      user: { email, name },
      orders,
    }
  })

  fastify.post('/account/register', { preHandler: authLimiter }, async (request, reply) => {
    const email = String(request.body?.email || '').trim().toLowerCase()
    const name = cleanName(request.body?.name)
    const password = String(request.body?.password || '')

    if (!name) {
      reply.status(400)
      return { ok: false, error: 'Please add your full name.' }
    }
    if (!isEmail(email)) {
      reply.status(400)
      return { ok: false, error: 'Please enter a valid email address.' }
    }
    const passwordCheck = validateNewPassword(password)
    if (!passwordCheck.ok) {
      reply.status(400)
      return { ok: false, error: passwordCheck.error }
    }

    await ensureDb()
    const members = getCollection('members')
    if (!members) {
      reply.status(503)
      return { ok: false, error: 'Account sign-up is offline just now. Please try again shortly.' }
    }

    const existing = await members.findOne({ email }, { projection: { passwordHash: 1 } })
    if (existing?.passwordHash) {
      reply.status(409)
      return { ok: false, error: 'An account with this email already exists. Please sign in instead.' }
    }

    const orders = formatOrders((await paidOrders(email)) || [])
    const user = await upsertMember({ email, name, orders, passwordHash: hashPassword(password) })
    await createBuyerSession(reply, user)
    return { ok: true, email, name: user.name, user, orders }
  })

  fastify.post('/account/login', { preHandler: authLimiter }, async (request, reply) => {
    const email = String(request.body?.email || '').trim().toLowerCase()
    const password = String(request.body?.password || '')

    if (!isEmail(email) || !password) {
      reply.status(400)
      return { ok: false, error: 'Enter your email and password.' }
    }

    const perEmail = await hitLimit('buyer_login_email', email, { maxRequests: 15, windowMs: 3_600_000 })
    if (!perEmail.allowed) {
      reply.status(429)
      return { ok: false, error: 'Too many sign-in attempts. Please wait a while before trying again.' }
    }

    await ensureDb()
    const members = getCollection('members')
    if (!members) {
      reply.status(503)
      return { ok: false, error: 'Sign-in is offline just now. Please try again shortly.' }
    }

    const existing = await members.findOne({ email }, { projection: { _id: 0 } })
    const valid = verifyPassword(password, existing?.passwordHash)
    if (!existing) {
      reply.status(401)
      return { ok: false, error: 'No account matches that email. Switch to Create account to get started.' }
    }
    if (!existing.passwordHash) {
      reply.status(401)
      return { ok: false, error: 'No password is set for this email yet. Switch to Create account to set a password.' }
    }
    if (!valid) {
      reply.status(401)
      return { ok: false, error: 'Incorrect email or password.' }
    }

    const orders = formatOrders((await paidOrders(email)) || [])
    const user = await upsertMember({ email, name: existing.name, orders })
    await createBuyerSession(reply, user)
    return { ok: true, email, name: user.name, user, orders }
  })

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

    await ensureDb()
    if (!getCollection('orders') || !smtpConfigured()) {
      reply.status(503)
      return { ok: false, error: 'Sign-in is not working just now. Please write to Kirti and she will help.' }
    }

    const { challengeId, code, minutes } = await createCode({ purpose: 'buyer', email })
    try {
      await sendSimpleEmail({
        to: email,
        subject: `Your Field of Soma code: ${code}`,
        heading: 'Your sign-in code',
        paragraphs: [
          `Enter ${code} on Field of Soma to sign in and access your classes. It works for ${minutes} minutes.`,
          'If you did not ask for this, you can ignore this email.',
        ],
      })
    } catch (err) {
      request.log.error(err, 'Could not send buyer code')
      reply.status(503)
      return { ok: false, error: 'We could not send the email just now. Please try again in a minute.' }
    }
    return { ok: true, challengeId }
  })

  fastify.post('/account/verify', { preHandler: verifyLimiter }, async (request, reply) => {
    const { challengeId, code, name } = request.body || {}
    const result = await checkCode({ challengeId, code, purpose: 'buyer' })
    if (!result.ok) {
      reply.status(401)
      return result
    }
    const orders = formatOrders(await paidOrders(result.email))
    const user = await upsertMember({ email: result.email, name, orders })
    await createBuyerSession(reply, user)
    return {
      ok: true,
      email: result.email,
      name: user.name,
      user,
      orders,
    }
  })

  fastify.post('/account/logout', async (request, reply) => {
    await destroyBuyerSession(request, reply)
    return { ok: true }
  })
}
