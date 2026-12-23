// Builds records in the same shape the admin screens use (src/admin/sampleData.js), so a
// real order or message looks exactly like the sample ones did.
import { ensureDb, getCollection } from '../config/db.js'
import { CANONICAL_CLASSES } from './razorpay.js'

const TIME_ZONE = 'Asia/Kolkata'

// "24 Oct, 9:58 am", in Kirti's time zone
export function displayDate(date = new Date()) {
  const d = new Date(date)
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: TIME_ZONE })
  const time = d
    .toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TIME_ZONE })
    .replace(/\s?(AM|PM)$/i, (m) => ` ${m.trim().toLowerCase()}`)
  return `${day}, ${time}`
}

const clip = (value, max) => String(value ?? '').trim().slice(0, max)

/* The class catalogue the server charges for */

// Prices change only when Kirti presses "Update the website", which saves the catalogue
// the site was built with (settings.publishedCatalog). Before the first publish, published
// classes in the database are used, and before that the built-in list.
export async function getCatalog() {
  await ensureDb()
  const settings = await getCollection('settings')?.findOne({ _id: 'singleton' })
  if (settings?.publishedCatalog && Object.keys(settings.publishedCatalog).length) return settings.publishedCatalog

  const classes = (await getCollection('classes')?.find({ status: 'Published' }).toArray()) || []
  if (classes.length) return catalogFromClasses(classes)

  return Object.fromEntries(
    Object.entries(CANONICAL_CLASSES).map(([id, item]) => [id, { title: item.title, priceInr: item.priceInr, priceUsd: item.priceUsd }]),
  )
}

export function parseDurationToSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value))
  const text = String(value ?? '').trim()
  if (!text) return 0
  const minMatch = text.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)$/i)
  if (minMatch) return Math.max(0, Math.round(Number(minMatch[1]) * 60))
  const secMatch = text.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)$/i)
  if (secMatch) return Math.max(0, Math.round(Number(secMatch[1])))
  if (/^\d+(?::\d+)+$/.test(text)) {
    return text.split(':').map(Number).reduce((sum, part) => sum * 60 + (Number.isFinite(part) ? part : 0), 0)
  }
  return 0
}

export function previewSecondsFor(doc) {
  if (!doc) return 0
  if (doc.previewSeconds !== undefined && doc.previewSeconds !== null && doc.previewSeconds !== '') {
    return Math.max(0, Math.floor(Number(doc.previewSeconds) || 0))
  }
  const fromLength = parseDurationToSeconds(doc.previewLength)
  if (fromLength > 0) return fromLength
  if (Number(doc.previewVideo?.duration) > 0) return Math.floor(Number(doc.previewVideo.duration))
  const legacyPreview = Array.isArray(doc.lessons) ? doc.lessons.find((l) => l.preview) : null
  if (legacyPreview) return parseDurationToSeconds(legacyPreview.length) || 60
  return 0
}

export function hasPublishedBunnyVideo(doc) {
  if (!doc || doc.status !== 'Published') return false
  if (doc.video?.bunnyVideoId && doc.video?.sample !== true) return true
  if (doc.bunnyVideoId) return true
  if (
    Array.isArray(doc.lessons) &&
    doc.lessons.some((l) => (l.bunnyVideoId || l.video?.bunnyVideoId) && l.video?.sample !== true)
  ) {
    return true
  }
  return false
}

export function toPublicClassDoc(doc) {
  const { sold: _s, revenue: _r, video: _v, previewVideo, lessons = [], ...rest } = doc
  const previewSeconds = previewSecondsFor(doc)
  return {
    ...rest,
    previewSeconds,
    hasPreview: Boolean(previewSeconds > 0 || previewVideo?.bunnyVideoId || lessons.some((l) => l.preview)),
    lessons: lessons.map(({ video: _video, ...lesson }) => lesson),
  }
}

export function catalogFromClasses(classes) {
  return Object.fromEntries(
    classes
      .filter((c) => c.status === 'Published' && Number(c.priceValue) > 0)
      .map((c) => [
        c.id,
        {
          title: clip(c.title, 140),
          priceInr: Number(c.priceValue),
          priceUsd: Number(c.priceUsd) || CANONICAL_CLASSES[c.id]?.priceUsd || 0,
        },
      ]),
  )
}

/* Orders */

export function orderRecord({
  id,
  razorpayOrderId,
  paymentId,
  name,
  email,
  pricing,
  method = '',
  mode = 'razorpay',
  status = 'Paid',
  failureReason = '',
  createdAt = new Date(),
}) {
  return {
    id,
    razorpayOrderId: razorpayOrderId ? clip(razorpayOrderId, 80) : undefined,
    paymentId: clip(paymentId, 80),
    payId: clip(paymentId, 80),
    name: clip(name, 100) || 'Student',
    email: clip(email, 120).toLowerCase(),
    classIds: pricing.classIds,
    items: pricing.items,
    total: pricing.total,
    amount: pricing.total,
    currency: pricing.currency,
    promo: '',
    discount: 0,
    method: clip(method, 40),
    status,
    ...(failureReason ? { failureReason: clip(failureReason, 240) } : {}),
    mode,
    date: displayDate(createdAt),
    createdAt: new Date(createdAt).toISOString(),
  }
}

/* Messages for the admin inbox */

const KINDS = new Set(['message', 'session', 'collaboration', 'class', 'notes'])

export function messageRecord({ kind = 'message', name, email, phone, message, details = [], extra = {} }) {
  const now = new Date()
  return {
    id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
    kind: KINDS.has(kind) ? kind : 'message',
    name: clip(name, 100) || clip(email, 120) || 'Visitor',
    email: clip(email, 120).toLowerCase(),
    phone: clip(phone, 40),
    status: 'New',
    details: details
      .filter(([, value]) => value)
      .map(([label, value]) => [clip(label, 60), clip(value, 300)]),
    message: clip(message, 5000),
    note: '',
    received: displayDate(now),
    when: '',
    createdAt: now.toISOString(),
    ...extra,
  }
}

// Works out which inbox tab a website form belongs to, from the fields it sent
export function kindFromForm(data = {}) {
  const subject = String(data.subject || '').toLowerCase()
  if (subject.includes('field notes')) return 'notes'
  if (data.proposal || subject.includes('collaboration')) return 'collaboration'
  if (subject.includes('class order')) return 'class'
  if (data.class || subject.includes('class')) return 'class'
  if (data.practice || data.format || data.preferred || subject.includes('session') || subject.includes('consultation')) return 'session'
  return 'message'
}
