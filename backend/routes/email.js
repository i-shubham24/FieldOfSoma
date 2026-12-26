import { ensureDb, getCollection, isDbConnected } from '../config/db.js'
import { sendContactEmail } from '../mailer.js'
import { createRateLimiter } from '../middleware/rateLimit.js'
import { bookingRecordFromRequest, kindFromForm, messageRecord } from '../services/records.js'

const inquiryLimiter = createRateLimiter({ bucket: 'email_inquiries', maxRequests: 5, windowMs: 600_000 })
const subscribeLimiter = createRateLimiter({ bucket: 'subscribe', maxRequests: 5, windowMs: 600_000 })

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim())
const caughtBot = (data) => Boolean(String(data.hp_website || data.honeypot || data.website_url || '').trim())

// Fields every form may send, shown as labelled lines in the inbox
const DETAIL_FIELDS = [
  ['kind', 'Collaboration'],
  ['timeline', 'Location & dates'],
  ['practice', 'Practice'],
  ['format', 'Format'],
  ['preferred', 'Best time'],
  ['class', 'Class'],
  ['date', 'Date'],
  ['order', 'Order'],
  ['classes', 'Classes'],
  ['total', 'Total'],
  ['payment', 'Payment'],
]

export default async function emailRoutes(fastify) {
  // Every website form: saved to the admin inbox and emailed to Kirti
  fastify.post('/send-email', { preHandler: inquiryLimiter }, async (request, reply) => {
    const data = request.body || {}
    if (caughtBot(data)) return { ok: true }

    const { name, email, phone, message } = data
    if (!email && !phone) {
      reply.status(400)
      return { ok: false, error: 'Please add an email address or phone number.' }
    }
    if (email && !isEmail(email)) {
      reply.status(400)
      return { ok: false, error: 'Please check the email address.' }
    }

    const record = messageRecord({
      kind: kindFromForm(data),
      name,
      email,
      phone,
      message,
      details: DETAIL_FIELDS.map(([key, label]) => [label, data[key]]),
    })

    let savedToDb = false
    await ensureDb()
    if (isDbConnected()) {
      await getCollection('messages').insertOne({ ...record })
      const isBookingRequest = record.kind === 'session' || (record.kind === 'class' && Boolean(String(data.request || '').trim()))
      if (isBookingRequest) {
        await getCollection('bookings')?.insertOne(bookingRecordFromRequest(data, record.id))
      }
      savedToDb = true
    }

    let emailDelivered = false
    try {
      await sendContactEmail(data)
      emailDelivered = true
    } catch (err) {
      request.log.warn(`[Mailer] ${err.message}`)
    }

    // Only say "sent" when the message really reached Kirti one way or the other
    if (!savedToDb && !emailDelivered) {
      reply.status(503)
      return { ok: false, error: 'Your message could not be sent just now.' }
    }
    return { ok: true, savedToDb, emailDelivered }
  })

  // Field Notes sign-ups: kept in the database, and sent on to Buttondown when it is set up
  fastify.post('/subscribe', { preHandler: subscribeLimiter }, async (request, reply) => {
    const data = request.body || {}
    if (caughtBot(data)) return { ok: true }
    const email = String(data.email || '').trim().toLowerCase().slice(0, 120)
    if (!isEmail(email)) {
      reply.status(400)
      return { ok: false, error: 'Please enter a valid email address.' }
    }
    const source = String(data.source || 'Website').trim().slice(0, 80)

    await ensureDb()
    let isNew = false
    if (isDbConnected()) {
      const result = await getCollection('subscribers').updateOne(
        { email },
        { $setOnInsert: { email, source, status: 'Subscribed', createdAt: new Date().toISOString() } },
        { upsert: true },
      )
      isNew = result.upsertedCount === 1
      if (isNew) {
        await getCollection('messages').insertOne(
          messageRecord({ kind: 'notes', name: email, email, message: 'New Field Notes sign-up.', details: [['Signed up from', source]] }),
        )
      }
    }

    let provider = false
    if (process.env.BUTTONDOWN_API_KEY) {
      const response = await fetch('https://api.buttondown.email/v1/subscribers', {
        method: 'POST',
        headers: { Authorization: `Token ${process.env.BUTTONDOWN_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email_address: email, tags: ['website'] }),
      }).catch(() => null)
      // 400 usually means they are already on the list, which is fine
      provider = Boolean(response && (response.ok || response.status === 400))
    }

    if (!isDbConnected() && !provider) {
      reply.status(503)
      return { ok: false, error: 'Sign-ups are not working just now. Please try again later.' }
    }
    return { ok: true, isNew }
  })
}
