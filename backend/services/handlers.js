import { connectToDatabase, getCollection, isDbConnected } from '../config/db.js'
import { verifyAdminToken } from '../middleware/auth.js'
import { sanitizePayload } from '../middleware/sanitize.js'
import {
  computeServerOrderTotal,
  createRazorpayGatewayOrder,
  getRazorpayCredentials,
  issueEntitlementToken,
  verifyEntitlementToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifySignedPayload,
} from './razorpay.js'
import {
  createBunnyTusUpload,
  getBunnyConfig,
  resolveBunnyVideoId,
  signBunnyEmbedUrl,
  signBunnyHlsUrl,
} from './bunny.js'

const ALLOWED_ORIGINS = new Set([
  'https://fieldofsoma.com',
  'https://www.fieldofsoma.com',
  'https://fieldofsoma.vercel.app',
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()) : []),
])

export function getCorsOrigin(origin) {
  if (!origin) return 'https://www.fieldofsoma.com'
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)
  if (!isProd && /^http:\/\/localhost(:\d+)?$/.test(origin)) return origin
  if (ALLOWED_ORIGINS.has(origin) || origin.endsWith('.fieldofsoma.vercel.app')) return origin
  return null
}

export function isSameOriginAllowed(headers = {}) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)
  if (!isProd) return true
  const origin = headers.origin || headers.referer
  if (!origin) return true
  try {
    const originHost = new URL(origin).host
    return (
      originHost === 'fieldofsoma.com' ||
      originHost === 'www.fieldofsoma.com' ||
      originHost.endsWith('.vercel.app')
    )
  } catch {
    return false
  }
}

export function isAdminRequestAuthorized(headers = {}) {
  const authHeader = headers.authorization || ''
  const customKey = headers['x-admin-key'] || ''
  let token = ''
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim()
  } else if (customKey) {
    token = String(customKey).trim()
  }

  const isDevPreview =
    process.env.NODE_ENV !== 'production' &&
    !process.env.VERCEL &&
    (!token || token === 'preview-token' || token === '1')

  return isDevPreview || Boolean(token && verifyAdminToken(token))
}

async function ensureOptionalDbConnection() {
  if (!isDbConnected() && process.env.MONGODB_URI) {
    await connectToDatabase()
  }
}

export async function handleCreatePaymentOrder(rawBody) {
  const body = sanitizePayload(rawBody || {})
  return createRazorpayGatewayOrder({
    classIds: body.classIds,
    currency: body.currency || 'INR',
    email: body.email,
    name: body.name,
    receipt: body.receipt,
  })
}

export async function handleVerifyPaymentOrder(rawBody) {
  const body = sanitizePayload(rawBody || {})
  const {
    razorpay_order_id: rzpOrderId,
    razorpay_payment_id: rzpPaymentId,
    razorpay_signature: rzpSignature,
    intentToken,
    classIds,
    currency = 'INR',
    name = '',
    email = '',
  } = body

  if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
    return {
      ok: false,
      status: 400,
      error: 'Missing Razorpay verification fields (order_id, payment_id, signature).',
    }
  }

  const sigValid = verifyRazorpayPaymentSignature({
    orderId: rzpOrderId,
    paymentId: rzpPaymentId,
    signature: rzpSignature,
  })

  if (!sigValid) {
    return { ok: false, status: 401, error: 'Payment signature verification failed.' }
  }

  // Prefer server-signed intentToken when present so cart contents cannot drift after order creation
  const intent = intentToken ? verifySignedPayload(intentToken) : null
  let verifiedIds = classIds
  let verifiedCurrency = currency

  if (intent && intent.kind === 'intent') {
    if (intent.rzpOrderId !== rzpOrderId) {
      return { ok: false, status: 400, error: 'Order reference mismatch during verification.' }
    }
    verifiedIds = intent.classIds
    verifiedCurrency = intent.currency
  }

  const pricing = computeServerOrderTotal(verifiedIds, verifiedCurrency)
  if (!pricing.ok) return pricing

  const orderId = `SOMA_${String(rzpOrderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`
  const cleanEmail = String(email).trim().toLowerCase().slice(0, 120)
  const cleanName = String(name).trim().slice(0, 100) || 'Student'

  const doc = {
    id: orderId,
    razorpayOrderId: String(rzpOrderId).slice(0, 80),
    paymentId: String(rzpPaymentId).slice(0, 80),
    name: cleanName,
    email: cleanEmail,
    classIds: pricing.classIds,
    items: pricing.items,
    total: pricing.total,
    currency: pricing.currency,
    status: 'Paid',
    mode: 'razorpay',
    date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    createdAt: new Date().toISOString(),
  }

  await ensureOptionalDbConnection()

  if (isDbConnected()) {
    const col = getCollection('orders')
    if (col) {
      const existing = await col.findOne({ $or: [{ id: orderId }, { paymentId: doc.paymentId }] })
      if (!existing) {
        await col.insertOne(doc)
      }
    }
  }

  const accessToken = issueEntitlementToken({
    orderId: doc.id,
    paymentId: doc.paymentId,
    email: cleanEmail,
    classIds: pricing.classIds,
    total: pricing.total,
    currency: pricing.currency,
  })

  return {
    ok: true,
    order: doc,
    accessToken,
  }
}

export async function handlePaymentWebhook({ rawBodyString, parsedBody, signature }) {
  const verification = verifyRazorpayWebhookSignature(rawBodyString, signature)
  if (!verification.ok) {
    return verification
  }

  await ensureOptionalDbConnection()

  const event = sanitizePayload(parsedBody || {})
  const paymentEntity = event?.payload?.payment?.entity
  const rzpOrderId = paymentEntity?.order_id
  const paymentId = paymentEntity?.id

  if (isDbConnected() && rzpOrderId) {
    const col = getCollection('orders')
    if (col) {
      const nextStatus =
        event.event === 'payment.failed'
          ? 'Failed'
          : event.event === 'refund.processed' || event.event === 'payment.refunded'
            ? 'Refunded'
            : 'Paid'
      await col.updateOne(
        { $or: [{ razorpayOrderId: rzpOrderId }, { id: rzpOrderId }, { id: `SOMA_${rzpOrderId}` }] },
        {
          $set: {
            status: nextStatus,
            ...(paymentId ? { paymentId: String(paymentId).slice(0, 80) } : {}),
            updatedAt: new Date().toISOString(),
          },
        },
      )
    }
  }

  return { ok: true, received: true }
}

export async function handleGetStreamUrl(rawBody, headers = {}) {
  const body = sanitizePayload(rawBody || {})
  const classId = String(body.classId || '').trim()
  const lessonId = String(body.lessonId || '').trim()
  const accessToken = String(body.accessToken || '').trim()

  if (!classId) {
    return { ok: false, status: 400, error: 'Class identifier is required.' }
  }

  await ensureOptionalDbConnection()

  const isAdmin = isAdminRequestAuthorized(headers)
  const tokenCheck = accessToken ? verifyEntitlementToken(accessToken, classId) : { valid: false }
  let dbVerified = false

  if (!isAdmin && !tokenCheck.valid && isDbConnected() && body.orderId && body.email) {
    const col = getCollection('orders')
    if (col) {
      const match = await col.findOne({
        id: String(body.orderId).trim(),
        email: String(body.email).trim().toLowerCase(),
        status: 'Paid',
        classIds: classId,
      })
      dbVerified = Boolean(match)
    }
  }

  if (!isAdmin && !tokenCheck.valid && !dbVerified) {
    return { ok: false, status: 401, error: 'Verified class purchase is required to stream video.' }
  }

  const bunny = getBunnyConfig()
  const videoId = await resolveBunnyVideoId({ classId, lessonId })

  if (!bunny.playbackConfigured || !videoId) {
    return {
      ok: true,
      provider: 'unconfigured',
      streamUrl: null,
      hlsUrl: null,
    }
  }

  return {
    ok: true,
    provider: 'bunny',
    tokenAuthenticated: bunny.tokenAuthEnabled,
    streamUrl: signBunnyEmbedUrl(videoId, { ttlSeconds: 14400, autoplay: true }),
    hlsUrl: signBunnyHlsUrl(videoId, { ttlSeconds: 14400 }),
  }
}

export async function handleCreateUploadUrl(rawBody, headers = {}) {
  if (!isAdminRequestAuthorized(headers)) {
    return { ok: false, status: 401, error: 'Unauthorized: Admin authorization required.' }
  }

  const body = sanitizePayload(rawBody || {})
  return createBunnyTusUpload({
    title: body.title,
    collectionId: body.collectionId,
  })
}

export function getIntegrationStatus(headers = {}) {
  if (!isAdminRequestAuthorized(headers)) {
    return { ok: false, status: 401, error: 'Unauthorized: Admin authorization required.' }
  }

  const rzp = getRazorpayCredentials()
  const bunny = getBunnyConfig()

  return {
    ok: true,
    razorpay: {
      keyConfigured: Boolean(rzp.keyId),
      secretConfigured: Boolean(rzp.keySecret),
      live: rzp.configured,
    },
    bunny: {
      playbackConfigured: bunny.playbackConfigured,
      uploadConfigured: bunny.uploadConfigured,
      tokenAuthEnabled: bunny.tokenAuthEnabled,
    },
  }
}
