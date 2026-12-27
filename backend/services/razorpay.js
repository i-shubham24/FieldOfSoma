import crypto from 'node:crypto'

// Canonical recorded class catalog resolved strictly on the server.
// Client-submitted amounts or prices are never trusted.
export const CANONICAL_CLASSES = {
  'neck-shoulder-freedom': {
    title: 'Neck and Shoulder Freedom',
    priceInr: 600,
    priceUsd: 9,
  },
  'lower-back-release': {
    title: 'Releasing the Lower Back',
    priceInr: 600,
    priceUsd: 9,
  },
  'standing-like-a-tree': {
    title: 'Standing Like a Tree',
    priceInr: 400,
    priceUsd: 6,
  },
  'spine-stories': {
    title: 'Spine Stories',
    priceInr: 500,
    priceUsd: 7,
  },
  'the-easy-breath': {
    title: 'The Easy Breath',
    priceInr: 500,
    priceUsd: 7,
  },
  'grounding-flow': {
    title: 'Grounding Flow: A First Form',
    priceInr: 700,
    priceUsd: 10,
  },
}

export const CANONICAL_CLASS_PRICES = Object.fromEntries(
  Object.entries(CANONICAL_CLASSES).map(([id, item]) => [id, item.priceInr]),
)

export function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || '').trim()
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim()
  return {
    keyId,
    keySecret,
    configured: Boolean(keyId && keySecret),
  }
}

let cachedFallbackSecret = null
function getEntitlementSecret() {
  // ENTITLEMENT_SECRET should be set. Razorpay's secret is a stand-in so tokens still match
  // across Vercel's instances; with neither, production signs with a random key per instance.
  const configured = process.env.ENTITLEMENT_SECRET || process.env.RAZORPAY_KEY_SECRET

  if (configured) {
    return crypto.createHash('sha256').update(`soma_entitlement:${configured}`).digest('hex')
  }

  if (!cachedFallbackSecret) {
    cachedFallbackSecret =
      process.env.NODE_ENV === 'production' || process.env.VERCEL
        ? crypto.randomBytes(32).toString('hex')
        : 'soma_dev_entitlement_fallback_2026'
  }
  return cachedFallbackSecret
}

/**
 * Validates selected class IDs and computes the authoritative server-side total.
 */
const DEFAULT_CATALOG = Object.fromEntries(
  Object.entries(CANONICAL_CLASSES).map(([id, item]) => [id, { title: item.title, priceInr: item.priceInr, priceUsd: item.priceUsd }]),
)

export function computeServerOrderTotal(rawClassIds, rawCurrency = 'INR', catalog = DEFAULT_CATALOG) {
  const currency = String(rawCurrency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR'
  const list = Array.isArray(rawClassIds) ? rawClassIds : []
  const uniqueIds = [...new Set(list.map((id) => String(id || '').trim()).filter(Boolean))]

  if (uniqueIds.length === 0 || uniqueIds.length > 20) {
    return { ok: false, status: 400, error: 'A valid selection of 1 to 20 classes is required.' }
  }

  let total = 0
  const items = []

  for (const id of uniqueIds) {
    if (!Object.prototype.hasOwnProperty.call(catalog, id)) {
      return { ok: false, status: 400, error: `This class is not on sale right now: ${id.slice(0, 32)}` }
    }
    const spec = catalog[id]
    const unitPrice = Number(currency === 'USD' ? spec.priceUsd : spec.priceInr)
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return { ok: false, status: 400, error: `This class has no ${currency} price yet.` }
    }
    total += unitPrice
    items.push({ id, title: spec.title, price: unitPrice })
  }

  // Razorpay expects smallest currency unit (paise for INR, cents for USD)
  const amountSubunits = Math.round(total * 100)

  return {
    ok: true,
    classIds: uniqueIds,
    items,
    currency,
    total,
    amountSubunits,
  }
}

// Splits class IDs cleanly across Razorpay note fields (each capped at 256 chars) so large carts never truncate mid-slug
export function packClassIdNotes(classIds = []) {
  const chunks = []
  let current = ''
  for (const rawId of classIds) {
    const id = String(rawId || '').trim()
    if (!id) continue
    const candidate = current ? `${current},${id}` : id
    if (candidate.length <= 250) {
      current = candidate
    } else {
      if (current) chunks.push(current)
      current = id.slice(0, 250)
    }
  }
  if (current) chunks.push(current)
  const notes = {}
  chunks.slice(0, 10).forEach((chunk, index) => {
    notes[index === 0 ? 'classIds' : `classIds_${index}`] = chunk
  })
  return notes
}

export function readClassIdNotes(notes = {}) {
  const keys = ['classIds', ...Object.keys(notes || {}).filter((k) => /^classIds_\d+$/.test(k)).sort((a, b) => Number(a.slice(9)) - Number(b.slice(9)))]
  return keys
    .flatMap((key) => String(notes?.[key] || '').split(','))
    .map((id) => id.trim())
    .filter(Boolean)
}

/**
 * Creates an authoritative Razorpay Order via Razorpay Orders API.
 */
export async function createRazorpayGatewayOrder({ classIds, currency = 'INR', email = '', name = '', receipt = '', catalog }) {
  const pricing = computeServerOrderTotal(classIds, currency, catalog)
  if (!pricing.ok) return pricing

  const { keyId, keySecret, configured } = getRazorpayCredentials()
  if (!configured) {
    return {
      ok: false,
      status: 503,
      configured: false,
      error: 'Razorpay server keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured yet.',
    }
  }

  const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 120)
  const orderReceipt = (receipt || `SOMA_${Date.now().toString(36).toUpperCase()}`).slice(0, 40)
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: pricing.amountSubunits,
      currency: pricing.currency,
      receipt: orderReceipt,
      notes: {
        brand: 'Field of Soma',
        ...packClassIdNotes(pricing.classIds),
        customerEmail: cleanEmail,
        customerName: String(name || '').trim().slice(0, 100),
      },
    }),
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data?.id) {
    return {
      ok: false,
      status: response.status || 502,
      error: data?.error?.description || 'Unable to create Razorpay order. Please check gateway configuration.',
    }
  }

  const intentToken = signTokenPayload({
    kind: 'intent',
    rzpOrderId: data.id,
    email: cleanEmail,
    classIds: pricing.classIds,
    currency: pricing.currency,
    total: pricing.total,
    amountSubunits: pricing.amountSubunits,
    exp: Math.floor(Date.now() / 1000) + 3600,
  })

  return {
    ok: true,
    mode: 'razorpay',
    keyId,
    orderId: data.id,
    receipt: orderReceipt,
    amount: pricing.amountSubunits,
    total: pricing.total,
    currency: pricing.currency,
    classIds: pricing.classIds,
    items: pricing.items,
    intentToken,
  }
}

/**
 * Reads an order back from Razorpay, so its classes and amount come from Razorpay itself.
 */
export async function fetchRazorpayOrder(orderId) {
  const { keyId, keySecret, configured } = getRazorpayCredentials()
  if (!configured || !/^order_[A-Za-z0-9]+$/.test(String(orderId || ''))) return null
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const response = await fetch(`https://api.razorpay.com/v1/orders/${orderId}`, {
    signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Basic ${auth}` },
  }).catch(() => null)
  if (!response?.ok) return null
  const data = await response.json().catch(() => null)
  return data?.id === orderId ? data : null
}

/**
 * Timing-safe verification of Razorpay Checkout payment signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyRazorpayPaymentSignature({ orderId, paymentId, signature }) {
  const { keySecret } = getRazorpayCredentials()
  if (!keySecret || !orderId || !paymentId || !signature) return false

  const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex')
  const a = Buffer.from(String(signature).trim())
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * Timing-safe verification of Razorpay webhook X-Razorpay-Signature header.
 */
export function verifyRazorpayWebhookSignature(rawBody, signature) {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || process.env.PAYMENT_WEBHOOK_SECRET || '').trim()
  if (!webhookSecret) {
    return { ok: false, status: 501, error: 'Webhook secret not configured on server.' }
  }
  if (!signature) {
    return { ok: false, status: 400, error: 'Missing webhook signature header.' }
  }

  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')
  const a = Buffer.from(String(signature).trim())
  const b = Buffer.from(expected)

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: 'Invalid webhook signature.' }
  }

  return { ok: true }
}

export function signTokenPayload(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', getEntitlementSecret()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySignedPayload(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null
  const [encoded, sig] = token.split('.')
  if (!encoded || !sig) return null

  const expected = crypto.createHmac('sha256', getEntitlementSecret()).update(encoded).digest('base64url')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
    if (parsed.exp && Math.floor(Date.now() / 1000) > parsed.exp) return null
    return parsed
  } catch {
    return null
  }
}

export function issueEntitlementToken({ orderId, paymentId, email, classIds, total, currency = 'INR' }) {
  return signTokenPayload({
    kind: 'entitlement',
    orderId,
    paymentId,
    email: String(email || '').trim().toLowerCase(),
    classIds: Array.isArray(classIds) ? classIds : [],
    total,
    currency,
    iat: Math.floor(Date.now() / 1000),
  })
}

export function verifyEntitlementToken(token, requiredClassId) {
  const payload = verifySignedPayload(token)
  if (!payload || payload.kind !== 'entitlement') return { valid: false }
  if (requiredClassId && (!Array.isArray(payload.classIds) || !payload.classIds.includes(requiredClassId))) {
    return { valid: false }
  }
  return { valid: true, payload }
}

/**
 * Refunds a captured Razorpay payment in full. Returns { ok, refundId } or { ok: false, error }.
 */
export async function refundRazorpayPayment(paymentId) {
  const { keyId, keySecret, configured } = getRazorpayCredentials()
  if (!configured) return { ok: false, status: 503, error: 'Razorpay keys are not set up yet.' }
  if (!/^pay_[A-Za-z0-9]+$/.test(String(paymentId || ''))) {
    return { ok: false, status: 400, error: 'This order has no Razorpay payment to refund.' }
  }
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
  const response = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}/refund`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ speed: 'normal' }),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || !data?.id) {
    return { ok: false, status: response.status || 502, error: data?.error?.description || 'Razorpay could not start the refund.' }
  }
  return { ok: true, refundId: data.id, status: data.status }
}
