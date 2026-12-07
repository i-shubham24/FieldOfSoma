// Cal.com sends booking events here, so sessions booked through Kirti's booking link show
// up on the admin's Bookings page. In Cal.com: Settings → Developer → Webhooks, add
// https://www.fieldofsoma.com/api/webhooks/cal with a secret, and set the same secret as
// CAL_WEBHOOK_SECRET in Vercel.
import crypto from 'node:crypto'
import { ensureDb, getCollection } from '../config/db.js'
import { displayDate } from '../services/records.js'

const TIME_ZONE = 'Asia/Kolkata'

function validSignature(raw, signature) {
  const secret = process.env.CAL_WEBHOOK_SECRET
  if (!secret || !signature) return false
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex')
  const a = Buffer.from(String(signature).trim())
  const b = Buffer.from(expected)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// "2026-12-09T04:30:00Z" → { date: "2026-12-09", time: "10:00" } in India time
function localDateTime(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return { date: '', time: '' }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}` }
}

const STATUS = {
  BOOKING_CREATED: 'Booked',
  BOOKING_RESCHEDULED: 'Booked',
  BOOKING_CANCELLED: 'Cancelled',
  BOOKING_REJECTED: 'Cancelled',
  MEETING_ENDED: 'Done',
}

export default async function webhookRoutes(fastify) {
  fastify.post('/webhooks/cal', async (request, reply) => {
    if (!process.env.CAL_WEBHOOK_SECRET) {
      reply.status(501)
      return { ok: false, error: 'Cal.com webhook is not set up.' }
    }
    if (!validSignature(request.rawBody ?? '', request.headers['x-cal-signature-256'])) {
      reply.status(401)
      return { ok: false, error: 'Invalid signature.' }
    }

    const event = request.body || {}
    const status = STATUS[event.triggerEvent]
    const booking = event.payload || {}
    // Cal.com's own test ping has no booking in it
    if (!status || !booking.uid) return { ok: true, ignored: true }

    const attendee = (booking.attendees || [])[0] || {}
    const location = String(booking.location || '')
    const online = /^https?:|integrations:|daily|zoom|meet/i.test(location)
    const { date, time } = localDateTime(booking.startTime)
    // A rescheduled booking arrives with a new uid and points back at the old one
    const id = `cal_${booking.rescheduleUid || booking.uid}`

    await ensureDb()
    const col = getCollection('bookings')
    if (!col) {
      reply.status(503)
      return { ok: false, error: 'Database offline.' }
    }
    await col.updateOne(
      { id },
      {
        $set: {
          status,
          date,
          time,
          where: online ? 'Online, link sent by Cal.com' : location.slice(0, 200),
          format: online ? 'Online' : 'In person',
          calUid: booking.uid,
          updatedAt: new Date().toISOString(),
        },
        $setOnInsert: {
          id,
          messageId: null,
          name: String(attendee.name || 'Cal.com booking').slice(0, 100),
          email: String(attendee.email || '').toLowerCase().slice(0, 120),
          phone: String(booking.responses?.attendeePhoneNumber?.value || '').slice(0, 40),
          practice: String(booking.eventTitle || booking.title || 'Session').slice(0, 120),
          preferred: '',
          requested: displayDate(new Date()),
          note: String(booking.description || booking.additionalNotes || '').slice(0, 2000),
          source: 'cal.com',
          createdAt: new Date().toISOString(),
        },
      },
      { upsert: true },
    )
    return { ok: true }
  })
}
