// The admin's data, one record at a time.
//
// The admin used to send its whole state and the server replaced every collection with it,
// which deleted anything that arrived in between (a new message, a paid order). Now each
// change saves only the record it touched, so records the admin has not seen are never lost.
import { ensureDb, getCollection, isDbConnected } from '../config/db.js'
import { verifyTransporter } from '../mailer.js'
import { isProduction, requireAdminAuth } from '../middleware/auth.js'
import { listBunnyVideos } from '../services/bunny.js'
import {
  getIntegrationStatus,
  handleCreateUploadUrl,
  handleResendOrderReceipt,
  syncMemberFromPaidOrders,
} from '../services/handlers.js'
import { listBunnyPhotos, storeAudio, storePhoto } from '../services/photos.js'
import { refundRazorpayPayment } from '../services/razorpay.js'
import { catalogFromClasses } from '../services/records.js'

// Admin name → MongoDB collection
const COLLECTIONS = {
  messages: 'messages',
  collaborations: 'collaborations',
  orders: 'orders',
  members: 'members',
  reviews: 'reviews',
  testimonials: 'testimonials',
  promos: 'promos',
  classes: 'classes',
  schedule: 'schedule',
  sessions: 'bookings',
  writing: 'writing',
  photos: 'photos',
}

// Single values kept on the settings document
const VALUES = ['profile', 'settings', 'activity']

// Changes to these show on the public site, so they wait for "Update the website"
const SITE_COLLECTIONS = new Set(['classes', 'writing', 'testimonials', 'schedule', 'photos', 'reviews'])
const SITE_VALUES = new Set(['profile', 'settings'])

// Fields on an order that only the payment system may set
const PROTECTED_ORDER_FIELDS = ['paymentId', 'payId', 'razorpayOrderId', 'total', 'amount', 'currency', 'classIds', 'items', 'mode', 'createdAt', 'refundId']

const fail = (reply, status, error) => {
  reply.status(status)
  return { ok: false, error }
}

const withoutMongoId = ({ _id, ...rest }) => rest

// Message and order IDs may be numbers; the URL always carries text
const idQuery = (raw) => {
  const text = String(raw)
  return /^\d+$/.test(text) ? { id: { $in: [text, Number(text)] } } : { id: text }
}

async function markSiteChanged() {
  await getCollection('settings')?.updateOne(
    { _id: 'singleton' },
    { $set: { contentChangedAt: new Date().toISOString() } },
    { upsert: true },
  )
}

export default async function adminRoutes(fastify) {
  fastify.addHook('preHandler', requireAdminAuth)

  // Every collection, for the admin's first load and its regular refresh
  fastify.get('/admin/data', async (request, reply) => {
    await ensureDb()
    if (!isDbConnected()) return fail(reply, 503, 'The database is offline.')

    const entries = await Promise.all(
      Object.entries(COLLECTIONS).map(async ([name, collection]) => [
        name,
        (await getCollection(collection).find({}, { projection: { _id: 0, passwordHash: 0 } }).sort({ createdAt: -1 }).toArray()) || [],
      ]),
    )
    const doc = (await getCollection('settings').findOne({ _id: 'singleton' })) || {}
    const subscribers = (await getCollection('subscribers')?.countDocuments({})) || 0
    return {
      ok: true,
      data: {
        ...Object.fromEntries(entries),
        profile: doc.profile ?? null,
        settings: doc.settings ?? null,
        activity: doc.activity ?? [],
      },
      site: { contentChangedAt: doc.contentChangedAt || null, publishedAt: doc.publishedAt || null, subscribers },
    }
  })

  // Create or update one record
  fastify.put('/admin/records/:collection/:id', async (request, reply) => {
    const { collection, id } = request.params
    const target = COLLECTIONS[collection]
    const item = request.body
    if (!target) return fail(reply, 404, 'Unknown collection.')
    if (!item || typeof item !== 'object' || Array.isArray(item)) return fail(reply, 400, 'Send one record.')
    if (item.id === undefined || String(item.id) !== String(id)) return fail(reply, 400, 'The record ID does not match.')

    await ensureDb()
    const col = getCollection(target)
    if (!col) return fail(reply, 503, 'The database is offline.')

    const changes = withoutMongoId(item)
    if (collection === 'orders') {
      const existing = await col.findOne({ id: item.id })
      if (existing) for (const field of PROTECTED_ORDER_FIELDS) delete changes[field]
    }
    changes.updatedAt = new Date().toISOString()
    // Once Kirti saves a piece of site content it is hers, no longer the launch demo
    if (['classes', 'writing', 'testimonials', 'schedule'].includes(collection)) changes.sample = false

    const createdAt = item.createdAt || changes.updatedAt
    delete changes.createdAt

    // $set merges, so fields the admin does not know about (set by the server) are kept
    await col.updateOne({ id: item.id }, { $set: changes, $setOnInsert: { createdAt } }, { upsert: true })
    if (SITE_COLLECTIONS.has(collection)) await markSiteChanged()
    return { ok: true }
  })

  fastify.delete('/admin/records/:collection/:id', async (request, reply) => {
    const { collection, id } = request.params
    const target = COLLECTIONS[collection]
    if (!target) return fail(reply, 404, 'Unknown collection.')
    if (collection === 'orders') return fail(reply, 400, 'Orders are kept for the accounts. Refund one instead.')
    await ensureDb()
    const col = getCollection(target)
    if (!col) return fail(reply, 503, 'The database is offline.')
    await col.deleteOne(idQuery(id))
    if (SITE_COLLECTIONS.has(collection)) await markSiteChanged()
    return { ok: true }
  })

  fastify.put('/admin/values/:key', async (request, reply) => {
    const { key } = request.params
    if (!VALUES.includes(key)) return fail(reply, 404, 'Unknown value.')
    const value = request.body?.value
    if (value === undefined) return fail(reply, 400, 'Send a value.')
    await ensureDb()
    const col = getCollection('settings')
    if (!col) return fail(reply, 503, 'The database is offline.')
    const stored = key === 'activity' && Array.isArray(value) ? value.slice(0, 60) : value
    await col.updateOne({ _id: 'singleton' }, { $set: { [key]: stored } }, { upsert: true })
    if (SITE_VALUES.has(key)) await markSiteChanged()
    return { ok: true }
  })

  // "Update the website": fixes the prices the server charges and rebuilds the site
  fastify.post('/admin/publish', async (request, reply) => {
    await ensureDb()
    const settings = getCollection('settings')
    if (!settings) return fail(reply, 503, 'The database is offline.')

    const hook = process.env.VERCEL_DEPLOY_HOOK_URL
    if (!hook && isProduction()) return fail(reply, 503, 'Publishing is not set up yet. Add VERCEL_DEPLOY_HOOK_URL in Vercel.')

    if (hook) {
      const response = await fetch(hook, { method: 'POST' }).catch(() => null)
      if (!response?.ok) return fail(reply, 502, 'The website could not start updating. Please try again.')
    }

    const classes = await getCollection('classes').find({}).toArray()
    const publishedAt = new Date().toISOString()
    await settings.updateOne(
      { _id: 'singleton' },
      { $set: { publishedAt, publishedCatalog: catalogFromClasses(classes) } },
      { upsert: true },
    )
    return { ok: true, publishedAt, rebuilding: Boolean(hook) }
  })

  // Refunds through Razorpay when the order was paid there, else just marks it refunded
  fastify.post('/admin/orders/:id/refund', async (request, reply) => {
    await ensureDb()
    const col = getCollection('orders')
    if (!col) return fail(reply, 503, 'The database is offline.')
    const order = await col.findOne(idQuery(request.params.id))
    if (!order) return fail(reply, 404, 'Order not found.')
    if (order.status === 'Refunded') return { ok: true, order: withoutMongoId(order) }
    if (order.status !== 'Paid') return fail(reply, 400, 'Only paid orders can be refunded.')

    let refundId = ''
    if (order.mode === 'razorpay' && /^pay_/.test(order.paymentId || '')) {
      const result = await refundRazorpayPayment(order.paymentId)
      if (!result.ok) return fail(reply, result.status || 502, result.error)
      refundId = result.refundId
    }

    const changes = { status: 'Refunded', refundId, refundedAt: new Date().toISOString() }
    await col.updateOne({ id: order.id }, { $set: changes })
    if (order.email) await syncMemberFromPaidOrders(order.email).catch(() => {})
    return { ok: true, order: { ...withoutMongoId(order), ...changes } }
  })

  // Resends the buyer's receipt and class access email
  fastify.post('/admin/orders/:id/resend', async (request, reply) => {
    await ensureDb()
    const col = getCollection('orders')
    if (!col) return fail(reply, 503, 'The database is offline.')
    const order = await col.findOne(idQuery(request.params.id))
    const result = await handleResendOrderReceipt(order)
    if (!result.ok) return fail(reply, result.status || 400, result.error)
    return result
  })

  // Uploaded photo bytes (already resized to WebP in the browser)
  fastify.post('/admin/photos', { bodyLimit: 8 * 1024 * 1024 }, async (request, reply) => {
    const result = await storePhoto(request.body)
    if (!result.ok) return fail(reply, result.status || 400, result.error)
    return result
  })

  // Uploaded practice audio note bytes (stored in Bunny Storage /audio/)
  fastify.post('/admin/audio', { bodyLimit: 15 * 1024 * 1024 }, async (request, reply) => {
    const result = await storeAudio(request.body)
    if (!result.ok) return fail(reply, result.status || 400, result.error)
    return result
  })

  // Images already sitting in the Bunny Storage zone
  fastify.get('/admin/photos/bunny', async (request, reply) => {
    const result = await listBunnyPhotos()
    const { status, ...payload } = result
    if (status) reply.status(status)
    return payload
  })

  // Erase one person's details from messages and sign-ups (privacy requests)
  fastify.post('/admin/privacy/erase', async (request, reply) => {
    const email = String(request.body?.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, 400, 'Enter the email address to erase.')
    await ensureDb()
    if (!isDbConnected()) return fail(reply, 503, 'The database is offline.')
    const anon = { email: '', name: 'Erased on request', phone: '' }
    const results = await Promise.all([
      getCollection('messages').updateMany({ email }, { $set: anon }),
      getCollection('collaborations').updateMany({ email }, { $set: anon }),
      getCollection('bookings').updateMany({ email }, { $set: anon }),
      getCollection('subscribers').deleteMany({ email }),
    ])
    // Orders stay for tax records; their names and emails are kept only as long as the law asks
    return { ok: true, changed: results.reduce((total, r) => total + (r.modifiedCount ?? r.deletedCount ?? 0), 0) }
  })

  // Sends a published piece to the Field Notes list through Buttondown, once
  fastify.post('/admin/notes/send', async (request, reply) => {
    const key = process.env.BUTTONDOWN_API_KEY
    if (!key) return fail(reply, 503, 'Field Notes is not connected yet. Add BUTTONDOWN_API_KEY in Vercel.')
    const id = String(request.body?.id || '').trim()
    if (!id) return fail(reply, 400, 'Say which piece to send.')

    await ensureDb()
    const writing = getCollection('writing')
    const sent = getCollection('notes_sent')
    if (!writing || !sent) return fail(reply, 503, 'The database is offline.')
    const piece = await writing.findOne({ id })
    if (!piece) return fail(reply, 404, 'Save the piece first, then send it.')
    if (piece.status !== 'Published') return fail(reply, 400, 'Only published pieces go to Field Notes.')

    // Claim the send first, so two clicks can never send it twice
    const claim = await sent.updateOne({ id }, { $setOnInsert: { id, startedAt: new Date().toISOString() } }, { upsert: true })
    if (claim.upsertedCount !== 1) return { ok: true, already: true }

    const siteUrl = (process.env.SITE_URL || 'https://www.fieldofsoma.com').replace(/\/$/, '')
    const body = [piece.excerpt ? `*${piece.excerpt}*` : '', String(piece.body || '').trim(), `[Read it on the website](${siteUrl}/articles/${id})`]
      .filter(Boolean)
      .join('\n\n')
    const response = await fetch('https://api.buttondown.email/v1/emails', {
      method: 'POST',
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: String(piece.title || 'Field Notes').slice(0, 150), body, status: 'about_to_send' }),
    }).catch(() => null)
    if (!response?.ok) {
      await sent.deleteOne({ id })
      const detail = response ? await response.text().catch(() => '') : ''
      request.log.error({ status: response?.status, detail: detail.slice(0, 300) }, 'Buttondown send failed')
      return fail(reply, 502, 'Buttondown did not take the email. Nothing was sent. Please try again later.')
    }
    const sentAt = new Date().toISOString()
    await sent.updateOne({ id }, { $set: { sentAt } })
    await writing.updateOne({ id }, { $set: { sentToNotes: true, sendToNotes: false } })
    return { ok: true, sentAt }
  })

  fastify.get('/integrations/status', async () => getIntegrationStatus())

  // Videos already in the Bunny library (for example uploaded in Bunny's own dashboard),
  // so one can be linked to a lesson without uploading it again
  fastify.get('/admin/videos/bunny', async (request, reply) => {
    const result = await listBunnyVideos({ search: request.query?.search, page: request.query?.page })
    const { status, ...payload } = result
    if (status) reply.status(status)
    return payload
  })

  fastify.post('/videos/upload-url', async (request, reply) => {
    const result = await handleCreateUploadUrl(request.body)
    reply.status(result?.status || (result?.ok === false ? 400 : 200))
    const { status: _status, ...payload } = result || {}
    return payload
  })

  fastify.post('/admin/email/verify', async (request, reply) => {
    try {
      await verifyTransporter()
      return { ok: true, message: 'Email is working.' }
    } catch (error) {
      return fail(reply, 502, `Email is not working: ${error.message}`)
    }
  })
}
