import { ensureDb, getCollection, isDbConnected } from '../config/db.js'
import { notifyAddress, sendContactEmail, sendSimpleEmail, smtpConfigured } from '../mailer.js'
import { emailCodeOn } from '../routes/auth.js'
import { passwordMode } from '../middleware/auth.js'
import { sanitizePayload } from '../middleware/sanitize.js'
import {
  computeServerOrderTotal,
  createRazorpayGatewayOrder,
  fetchRazorpayOrder,
  getRazorpayCredentials,
  issueEntitlementToken,
  verifyEntitlementToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifySignedPayload,
} from './razorpay.js'
import { createBunnyTusUpload, getBunnyConfig, resolveBunnyVideoId, signBunnyEmbedUrl, signBunnyHlsUrl } from './bunny.js'
import {
  displayDate,
  expandPurchasedClassIds,
  getCatalog,
  messageRecord,
  orderRecord,
  previewSecondsFor,
} from './records.js'
import { bunnyStorageConfigured } from './photos.js'

const SITE_URL = (process.env.SITE_URL || 'https://www.fieldofsoma.com').replace(/\/$/, '')
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())

async function settingsDoc() {
  await ensureDb()
  return (await getCollection('settings')?.findOne({ _id: 'singleton' })) || {}
}

/* Payments */

export async function handleCreatePaymentOrder(rawBody) {
  const body = sanitizePayload(rawBody || {})
  if (!isEmail(body.email)) return { ok: false, status: 400, error: 'Please enter a valid email address.' }
  const catalog = await getCatalog()
  return createRazorpayGatewayOrder({
    classIds: body.classIds,
    currency: body.currency || 'INR',
    email: body.email,
    name: body.name,
    receipt: body.receipt,
    catalog,
  })
}

// Saves a paid order once (by Razorpay payment ID) and, the first time only, emails the
// buyer a receipt and Kirti a notice. Also upgrades an earlier Failed attempt on the same
// order to Paid. Returns { order, created }.
async function savePaidOrder(doc) {
  await ensureDb()
  const col = getCollection('orders')
  if (!col) return { order: doc, created: false, saved: false }

  const existing = await col.findOne({ $or: [{ id: doc.id }, { paymentId: doc.paymentId }] }, { projection: { _id: 0 } })
  let created = false
  let order = existing
  if (!existing) {
    const result = await col.updateOne(
      { $or: [{ id: doc.id }, { paymentId: doc.paymentId }] },
      { $setOnInsert: doc },
      { upsert: true },
    )
    created = result.upsertedCount === 1
    order = created ? doc : await col.findOne({ $or: [{ id: doc.id }, { paymentId: doc.paymentId }] }, { projection: { _id: 0 } })
  } else if (existing.status === 'Failed') {
    await col.updateOne(
      { id: existing.id, status: 'Failed' },
      { $set: { ...doc, updatedAt: new Date().toISOString() }, $unset: { failureReason: '' } },
    )
    created = true
    order = await col.findOne({ id: existing.id }, { projection: { _id: 0 } })
  }

  if (created) {
    if (isEmail(order.email)) {
      const members = getCollection('members')
      if (members) {
        const joined = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
        await members
          .updateOne(
            { email: order.email },
            {
              $setOnInsert: {
                id: `m_${Date.now()}`,
                email: order.email,
                name: order.name || order.email.split('@')[0],
                joined,
                fieldNotes: false,
                note: '',
                createdAt: new Date().toISOString(),
              },
              $set: {
                ...(order.name ? { name: order.name } : {}),
                lastVisit: 'Today',
                updatedAt: new Date().toISOString(),
              },
              $addToSet: { owns: { $each: order.classIds || [] } },
              $inc: { spent: Number(order.total) || 0 },
            },
            { upsert: true },
          )
          .catch(() => {})
      }
    }
    await Promise.allSettled([sendReceipt(order), notifyKirtiOfOrder(order)])
  }
  return { order, created, saved: true }
}

const money = (amount, currency) => (currency === 'USD' ? `$${amount}` : `₹${Number(amount).toLocaleString('en-IN')}`)

export async function syncMemberFromPaidOrders(email) {
  const clean = String(email || '').trim().toLowerCase()
  if (!isEmail(clean)) return
  await ensureDb()
  const ordersCol = getCollection('orders')
  const membersCol = getCollection('members')
  if (!ordersCol || !membersCol) return
  const existingMember = await membersCol.findOne({ email: clean }, { projection: { _id: 1 } })
  if (!existingMember) return
  const paid = await ordersCol.find({ email: clean, status: 'Paid' }, { projection: { classIds: 1, total: 1, amount: 1 } }).toArray()
  const owns = [...new Set(paid.flatMap((o) => o.classIds || []))]
  const spent = paid.reduce((sum, o) => sum + (Number(o.total ?? o.amount) || 0), 0)
  await membersCol.updateOne({ email: clean }, { $set: { owns, spent, updatedAt: new Date().toISOString() } })
}

export async function handleResendOrderReceipt(order) {
  if (!order) return { ok: false, status: 404, error: 'Order not found.' }
  if (order.status !== 'Paid') return { ok: false, status: 400, error: 'Only paid orders have access to resend.' }
  if (!isEmail(order.email)) return { ok: false, status: 400, error: 'This order has no valid email address.' }
  if (!smtpConfigured()) return { ok: false, status: 503, error: 'Email is not set up yet. Add SMTP_USER and SMTP_PASS in Vercel.' }
  await sendReceipt(order)
  const access = displayDate(new Date())
  const receiptSentAt = new Date().toISOString()
  await getCollection('orders')?.updateOne({ id: order.id }, { $set: { access, receiptSentAt } })
  return { ok: true, access, receiptSentAt }
}

async function sendReceipt(order) {
  if (!smtpConfigured() || !isEmail(order.email)) return
  const first = String(order.name || '').split(' ')[0] || 'there'
  await sendSimpleEmail({
    to: order.email,
    subject: `Your Field of Soma classes (order ${order.id})`,
    heading: 'Thank you for your order',
    paragraphs: [
      `Hi ${first},`,
      'Your classes are ready. Open them any time from My Videos:',
      `${SITE_URL}/classes?tab=my-videos`,
      `On a new phone or computer, sign in at ${SITE_URL}/login with this email and your password, and your classes will be there.`,
      'If anything does not work, just reply to this email.',
    ],
    rows: [
      ...order.items.map((item) => [item.title, money(item.price, order.currency)]),
      ['Total paid', money(order.total, order.currency)],
      ['Order', order.id],
      ['Payment', order.paymentId],
    ],
    replyTo: notifyAddress(),
  })
  await getCollection('orders')?.updateOne({ id: order.id }, { $set: { receiptSentAt: new Date().toISOString() } })
}

async function notifyKirtiOfOrder(order) {
  const settings = await settingsDoc()
  if (settings.settings?.notify?.orders === false || !smtpConfigured()) return
  await sendSimpleEmail({
    to: settings.settings?.notifyEmail || notifyAddress(),
    subject: `New class order: ${money(order.total, order.currency)} from ${order.name}`,
    heading: 'A new class order',
    paragraphs: [`${order.name} (${order.email}) bought ${order.items.map((i) => i.title).join(', ')}.`],
    rows: [
      ['Total', money(order.total, order.currency)],
      ['Order', order.id],
      ['Payment', order.paymentId],
    ],
    replyTo: order.email,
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
    method = '',
  } = body

  if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
    return { ok: false, status: 400, error: 'Missing Razorpay verification fields (order_id, payment_id, signature).' }
  }

  if (!verifyRazorpayPaymentSignature({ orderId: rzpOrderId, paymentId: rzpPaymentId, signature: rzpSignature })) {
    return { ok: false, status: 401, error: 'Payment signature verification failed.' }
  }

  // The classes and amount must come from the server, never from the browser: first the
  // server-signed intent, and if that is missing or expired, the order as Razorpay holds it.
  // (Trusting the browser's list would let someone pay for one class and unlock them all.)
  const signed = intentToken ? verifySignedPayload(intentToken) : null
  const intent = signed?.kind === 'intent' ? signed : null
  if (intent && intent.rzpOrderId !== rzpOrderId) {
    return { ok: false, status: 400, error: 'Order reference mismatch during verification.' }
  }

  let verifiedIds
  let verifiedCurrency
  let paidTotal
  if (intent) {
    verifiedIds = intent.classIds
    verifiedCurrency = intent.currency
    paidTotal = intent.total
  } else {
    const rzpOrder = await fetchRazorpayOrder(rzpOrderId)
    if (!rzpOrder) {
      return { ok: false, status: 502, error: 'Your payment went through, but we could not confirm it just now. Please write to us with your payment ID and we will open your classes.' }
    }
    verifiedIds = String(rzpOrder.notes?.classIds || '').split(',').map((id) => id.trim()).filter(Boolean)
    verifiedCurrency = rzpOrder.currency || 'INR'
    paidTotal = Number(rzpOrder.amount || 0) / 100
  }

  const catalog = await getCatalog()
  const pricing = computeServerOrderTotal(verifiedIds, verifiedCurrency, catalog)
  if (!pricing.ok) return pricing
  if (Number.isFinite(paidTotal) && paidTotal > 0) pricing.total = paidTotal
  const { classIds: unlockedIds, bundleIds } = expandPurchasedClassIds(pricing.classIds, catalog)

  const doc = orderRecord({
    id: `SOMA_${String(rzpOrderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`,
    razorpayOrderId: rzpOrderId,
    paymentId: rzpPaymentId,
    name,
    email,
    pricing,
    classIds: unlockedIds,
    bundleIds,
    method,
  })

  const { order } = await savePaidOrder(doc)

  const accessToken = issueEntitlementToken({
    orderId: order.id,
    paymentId: order.paymentId,
    email: order.email,
    classIds: order.classIds,
    total: order.total,
    currency: order.currency,
  })

  return { ok: true, order, accessToken }
}

async function saveFailedOrder({ rzpOrderId = '', paymentId = '', name = '', email = '', pricing, method = '', reason = '' }) {
  await ensureDb()
  const col = getCollection('orders')
  if (!col || !rzpOrderId) return { ok: false }
  const id = `SOMA_${String(rzpOrderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`
  const existing = await col.findOne({ $or: [{ razorpayOrderId: rzpOrderId }, { id }] }, { projection: { _id: 0, status: 1 } })
  if (existing && (existing.status === 'Paid' || existing.status === 'Refunded')) {
    return { ok: true, skipped: true }
  }
  const doc = orderRecord({
    id,
    razorpayOrderId: rzpOrderId,
    paymentId: paymentId || `fail_${Date.now().toString(36)}`,
    name,
    email,
    pricing,
    method,
    status: 'Failed',
    failureReason: reason,
  })
  if (existing) {
    await col.updateOne({ id, status: { $nin: ['Paid', 'Refunded'] } }, { $set: { ...doc, updatedAt: new Date().toISOString() } })
  } else {
    await col.updateOne({ id }, { $setOnInsert: doc }, { upsert: true })
  }
  return { ok: true, id }
}

export async function handleRecordFailedPayment(rawBody) {
  const body = sanitizePayload(rawBody || {})
  const { razorpay_order_id: rzpOrderId, razorpay_payment_id: paymentId = '', intentToken, name = '', email = '', method = '', reason = '' } = body
  const signed = intentToken ? verifySignedPayload(intentToken) : null
  const intent = signed?.kind === 'intent' ? signed : null
  if (!intent || (rzpOrderId && intent.rzpOrderId !== rzpOrderId)) {
    return { ok: false, status: 400, error: 'Invalid payment attempt reference.' }
  }
  const pricing = computeServerOrderTotal(intent.classIds, intent.currency || 'INR', await getCatalog())
  if (!pricing.ok) return pricing
  return saveFailedOrder({
    rzpOrderId: intent.rzpOrderId,
    paymentId,
    name,
    email,
    pricing,
    method,
    reason,
  })
}

// Razorpay calls this after a payment, even when the buyer's browser closed before the
// site could confirm it. A captured payment with no order yet gets its order here.
export async function handlePaymentWebhook({ rawBodyString, parsedBody, signature }) {
  const verification = verifyRazorpayWebhookSignature(rawBodyString, signature)
  if (!verification.ok) return verification

  await ensureDb()
  const event = sanitizePayload(parsedBody || {})
  const payment = event?.payload?.payment?.entity || {}
  const rzpOrder = event?.payload?.order?.entity || {}
  const refund = event?.payload?.refund?.entity || {}
  const rzpOrderId = payment.order_id || rzpOrder.id
  const paymentId = payment.id || refund.payment_id
  const col = getCollection('orders')
  if (!col || (!rzpOrderId && !paymentId)) return { ok: true, received: true }

  const match = { $or: [{ razorpayOrderId: rzpOrderId }, { id: `SOMA_${rzpOrderId}` }, ...(paymentId ? [{ paymentId }] : [])] }

  if (event.event === 'payment.failed') {
    const existing = await col.findOne(match)
    if (existing) {
      if (existing.status !== 'Paid' && existing.status !== 'Refunded') {
        await col.updateOne(
          { id: existing.id },
          {
            $set: {
              status: 'Failed',
              ...(payment.error_description ? { failureReason: String(payment.error_description).slice(0, 240) } : {}),
              updatedAt: new Date().toISOString(),
            },
          },
        )
      }
      return { ok: true, received: true }
    }
    const notes = { ...(payment.notes || {}), ...(rzpOrder.notes || {}) }
    const ids = String(notes.classIds || '').split(',').map((id) => id.trim()).filter(Boolean)
    const currency = String(payment.currency || rzpOrder.currency || 'INR').toUpperCase()
    const pricing = computeServerOrderTotal(ids, currency, await getCatalog())
    if (pricing.ok && rzpOrderId) {
      const amount = Number(payment.amount || rzpOrder.amount || 0) / 100
      if (amount > 0) pricing.total = amount
      await saveFailedOrder({
        rzpOrderId,
        paymentId,
        name: notes.customerName,
        email: notes.customerEmail || payment.email,
        pricing,
        method: payment.method,
        reason: payment.error_description || payment.error_reason || 'Payment failed',
      })
    }
    return { ok: true, received: true }
  }

  if (event.event === 'refund.processed' || event.event === 'refund.created' || event.event === 'payment.refunded') {
    const existing = await col.findOne(match, { projection: { id: 1, email: 1, status: 1 } })
    await col.updateOne(match, {
      $set: { status: 'Refunded', ...(refund.id ? { refundId: refund.id } : {}), updatedAt: new Date().toISOString() },
    })
    if (existing?.email && existing.status !== 'Refunded') {
      await syncMemberFromPaidOrders(existing.email).catch(() => {})
    }
    return { ok: true, received: true }
  }

  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    const existing = await col.findOne(match)
    if (existing) {
      if (existing.status !== 'Paid' && existing.status !== 'Refunded') await col.updateOne({ id: existing.id }, { $set: { status: 'Paid', updatedAt: new Date().toISOString() } })
      return { ok: true, received: true }
    }

    // No order yet: build it from the notes the server put on the Razorpay order
    const notes = { ...(payment.notes || {}), ...(rzpOrder.notes || {}) }
    const ids = String(notes.classIds || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
    const currency = String(payment.currency || rzpOrder.currency || 'INR').toUpperCase()
    const catalog = await getCatalog()
    const pricing = computeServerOrderTotal(ids, currency, catalog)
    if (!pricing.ok || !paymentId) return { ok: true, received: true, note: 'Order could not be rebuilt from notes.' }
    const paid = Number(payment.amount || rzpOrder.amount_paid || 0) / 100
    if (paid > 0) pricing.total = paid
    const { classIds: unlockedIds, bundleIds } = expandPurchasedClassIds(pricing.classIds, catalog)

    await savePaidOrder(
      orderRecord({
        id: `SOMA_${String(rzpOrderId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`,
        razorpayOrderId: rzpOrderId,
        paymentId,
        name: notes.customerName,
        email: notes.customerEmail || payment.email,
        pricing,
        classIds: unlockedIds,
        bundleIds,
        method: payment.method,
      }),
    )
  }

  return { ok: true, received: true }
}

/* Video */

// True only for a published class with a preview timer, legacy preview clip, or preview lesson
export async function isFreePreviewLesson(classId, lessonId) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(classId) || !/^[a-zA-Z0-9_:-]{1,80}$/.test(lessonId)) return false
  await ensureDb()
  const doc = await getCollection('classes')?.findOne(
    { id: classId, status: 'Published' },
    { projection: { video: 1, bunnyVideoId: 1, previewVideo: 1, previewSeconds: 1, previewLength: 1, lessons: 1 } },
  )
  if (!doc) return false
  if (lessonId === '__preview__') {
    return Boolean(
      doc.previewVideo?.bunnyVideoId ||
        previewSecondsFor(doc) > 0 ||
        (doc.lessons || []).some((l) => l.preview),
    )
  }
  const lesson = (doc.lessons || []).find((l) => l.id === lessonId || l.id === `${classId}-${lessonId}`)
  return lesson?.preview === true
}

export async function handleGetStreamUrl(rawBody, { isAdmin = false, buyerEmail = '' } = {}) {
  const body = sanitizePayload(rawBody || {})
  const classId = String(body.classId || '').trim()
  const lessonId = String(body.lessonId || '').trim()
  const accessToken = String(body.accessToken || '').trim()

  if (!classId) return { ok: false, status: 400, error: 'Class identifier is required.' }

  let tokenCheck = accessToken ? verifyEntitlementToken(accessToken, classId) : { valid: false }
  let dbVerified = false

  // A refunded order loses its access, even though its signed token never expires
  if (tokenCheck.valid && tokenCheck.payload?.orderId) {
    await ensureDb()
    const order = await getCollection('orders')?.findOne({ id: tokenCheck.payload.orderId }, { projection: { status: 1 } })
    if (order && order.status !== 'Paid') tokenCheck = { valid: false }
  }

  // A logged-in buyer who paid under this email opens the class even on a new device without localStorage tokens
  if (!isAdmin && !tokenCheck.valid && buyerEmail) {
    await ensureDb()
    const sessionOrder = await getCollection('orders')?.findOne({
      email: String(buyerEmail).trim().toLowerCase(),
      status: 'Paid',
      classIds: classId,
    })
    dbVerified = Boolean(sessionOrder)
  }

  // A buyer without a token (older purchase) is checked against a real, paid Razorpay order
  if (!isAdmin && !tokenCheck.valid && !dbVerified && body.orderId && body.email) {
    await ensureDb()
    const match = await getCollection('orders')?.findOne({
      id: String(body.orderId).trim(),
      email: String(body.email).trim().toLowerCase(),
      status: 'Paid',
      mode: 'razorpay',
      paymentId: /^pay_/,
      classIds: classId,
    })
    dbVerified = Boolean(match)
  }

  // A lesson or timed preview Kirti enabled, in a published class, plays in preview mode for anyone
  let previewOnly = false
  if (!isAdmin && !tokenCheck.valid && !dbVerified && lessonId) {
    previewOnly = await isFreePreviewLesson(classId, lessonId)
  }

  if (!isAdmin && !tokenCheck.valid && !dbVerified && !previewOnly) {
    return { ok: false, status: 401, error: 'Verified class purchase is required to stream video.' }
  }

  await ensureDb()
  let previewSeconds = 0
  if (lessonId === '__preview__' || previewOnly) {
    const doc = await getCollection('classes')?.findOne(
      { id: classId },
      { projection: { previewSeconds: 1, previewLength: 1, previewVideo: 1, lessons: 1 } },
    )
    previewSeconds = previewSecondsFor(doc)
  }

  const bunny = getBunnyConfig()
  const videoId = await resolveBunnyVideoId({ classId, lessonId })

  if (!bunny.playbackConfigured || !videoId) {
    return { ok: true, provider: 'unconfigured', streamUrl: null, hlsUrl: null, previewSeconds }
  }

  const ttlSeconds = previewOnly && previewSeconds > 0 ? Math.max(300, previewSeconds + 180) : 14400
  return {
    ok: true,
    provider: 'bunny',
    tokenAuthenticated: bunny.tokenAuthEnabled,
    streamUrl: signBunnyEmbedUrl(videoId, { ttlSeconds, autoplay: true }),
    hlsUrl: signBunnyHlsUrl(videoId, { ttlSeconds }),
    previewSeconds: previewOnly || lessonId === '__preview__' ? previewSeconds : 0,
  }
}

export async function handleCreateUploadUrl(rawBody) {
  const body = sanitizePayload(rawBody || {})
  return createBunnyTusUpload({ title: body.title, collectionId: body.collectionId })
}

/* What is switched on, for the admin's Settings page (no secret values, only yes or no) */

export async function getIntegrationStatus() {
  const rzp = getRazorpayCredentials()
  const bunny = getBunnyConfig()
  await ensureDb()
  let errorsThisWeek = null
  if (isDbConnected()) {
    errorsThisWeek = await getCollection('error_logs')?.countDocuments({
      createdAt: { $gt: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
    })
  }
  return {
    ok: true,
    database: isDbConnected(),
    email: smtpConfigured(),
    signIn: { password: passwordMode() === 'hash' ? 'hashed' : passwordMode() || 'missing', emailCode: emailCodeOn() },
    razorpay: {
      keyConfigured: Boolean(rzp.keyId),
      secretConfigured: Boolean(rzp.keySecret),
      webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
      live: rzp.configured,
      testKeys: rzp.keyId.startsWith('rzp_test_'),
    },
    entitlementSecret: Boolean(process.env.ENTITLEMENT_SECRET),
    bunny: {
      playbackConfigured: bunny.playbackConfigured,
      uploadConfigured: bunny.uploadConfigured,
      tokenAuthEnabled: bunny.tokenAuthEnabled,
      photoStorage: bunnyStorageConfigured(),
    },
    publishing: Boolean(process.env.VERCEL_DEPLOY_HOOK_URL),
    calendar: Boolean(process.env.CAL_WEBHOOK_SECRET),
    newsletter: Boolean(process.env.BUTTONDOWN_API_KEY),
    errorsThisWeek,
  }
}

/* Collaborations */

export async function handleSubmitCollaboration(rawBody) {
  const data = sanitizePayload(rawBody || {})

  const honeypot = data.hp_website || data.honeypot || data.website_url
  if (honeypot && String(honeypot).trim().length > 0) {
    return { ok: true, message: 'Proposal submitted successfully.' }
  }

  const name = String(data.name || '').trim().slice(0, 100)
  const email = String(data.email || '').trim().toLowerCase().slice(0, 120)
  const kind = String(data.format || data.kind || 'Retreat').trim().slice(0, 80)
  const timeline = String(data.timeline || '').trim().slice(0, 180)
  const proposal = String(data.proposal || data.message || '').trim().slice(0, 5000)

  if (!name) return { ok: false, status: 400, error: 'Please provide your name.' }
  if (!isEmail(email)) return { ok: false, status: 400, error: 'Please provide a valid email address.' }
  if (!proposal) return { ok: false, status: 400, error: 'Please share a short proposal or idea.' }

  await ensureDb()

  const now = new Date()
  const collabId = `collab_${now.getTime()}_${Math.floor(Math.random() * 1000)}`
  const collabDoc = {
    id: collabId,
    status: 'New',
    kind,
    timeline,
    name,
    email,
    proposal,
    when: '',
    createdAt: now.toISOString(),
  }

  let savedToDb = false
  if (isDbConnected()) {
    await getCollection('collaborations')?.insertOne({ ...collabDoc })
    await getCollection('messages')?.insertOne(
      messageRecord({
        kind: 'collaboration',
        name,
        email,
        message: proposal,
        details: [
          ['Collaboration', kind],
          ['Location and dates', timeline],
        ],
        extra: { collaborationId: collabId },
      }),
    )
    savedToDb = true
  }

  let emailDelivered = false
  try {
    await sendContactEmail({
      subject: `Collaboration proposal (${kind}) from ${name} | Field of Soma`,
      name,
      email,
      format: kind,
      timeline,
      message: proposal,
    })
    emailDelivered = true
  } catch (err) {
    console.warn('[Collaboration mail]', err?.message || err)
  }

  if (!savedToDb && !emailDelivered) {
    return { ok: false, status: 503, error: 'Your proposal could not be sent just now. Please email Kirti directly.' }
  }

  return { ok: true, savedToDb, emailDelivered, item: collabDoc }
}
