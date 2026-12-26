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

export function hasPublishedBunnyVideo(doc, allClasses = []) {
  if (!doc || doc.status !== 'Published') return false
  if (doc.kind === 'bundle') {
    const childIds = Array.isArray(doc.bundleClassIds) ? doc.bundleClassIds.filter(Boolean) : []
    if (childIds.length < 2) return false
    if (!Array.isArray(allClasses) || !allClasses.length) return true
    const byId = new Map(allClasses.map((c) => [c.id, c]))
    return childIds.every((id) => {
      const child = byId.get(id)
      return child && child.kind !== 'bundle' && hasPublishedBunnyVideo(child)
    })
  }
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
  const isBundle = doc?.kind === 'bundle'
  const bundleClassIds = isBundle && Array.isArray(doc.bundleClassIds) ? doc.bundleClassIds.filter(Boolean) : []
  const previewSeconds = isBundle ? 0 : previewSecondsFor(doc)
  return {
    ...rest,
    kind: isBundle ? 'bundle' : 'class',
    bundleClassIds,
    previewSeconds,
    hasPreview: isBundle ? false : Boolean(previewSeconds > 0 || previewVideo?.bunnyVideoId || lessons.some((l) => l.preview)),
    timeline: isBundle ? [] : Array.isArray(doc.timeline) ? doc.timeline : [],
    lessons: isBundle ? [] : lessons.map(({ video: _video, ...lesson }) => lesson),
  }
}

export function catalogFromClasses(classes) {
  return Object.fromEntries(
    classes
      .filter((c) => c.status === 'Published' && Number(c.priceValue) > 0 && (c.kind !== 'bundle' || (Array.isArray(c.bundleClassIds) && c.bundleClassIds.length >= 2)))
      .map((c) => [
        c.id,
        {
          title: clip(c.title, 140),
          priceInr: Number(c.priceValue),
          priceUsd: Number(c.priceUsd) || CANONICAL_CLASSES[c.id]?.priceUsd || 0,
          kind: c.kind === 'bundle' ? 'bundle' : 'class',
          bundleClassIds: c.kind === 'bundle' && Array.isArray(c.bundleClassIds) ? c.bundleClassIds.filter(Boolean) : [],
        },
      ]),
  )
}

export function expandPurchasedClassIds(selectedIds = [], catalog = {}) {
  const unlocked = new Set()
  const bundleIds = []
  for (const id of selectedIds) {
    const cleanId = String(id || '').trim()
    if (!cleanId) continue
    const spec = catalog[cleanId]
    if (spec?.kind === 'bundle' && Array.isArray(spec.bundleClassIds) && spec.bundleClassIds.length) {
      bundleIds.push(cleanId)
      for (const childId of spec.bundleClassIds) {
        if (childId) unlocked.add(String(childId).trim())
      }
    } else {
      unlocked.add(cleanId)
    }
  }
  return { classIds: [...unlocked], bundleIds }
}

/* Orders */

export function orderRecord({
  id,
  razorpayOrderId,
  paymentId,
  name,
  email,
  pricing,
  classIds,
  bundleIds = [],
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
    classIds: Array.isArray(classIds) ? classIds : pricing.classIds,
    ...(bundleIds.length ? { bundleIds } : {}),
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

export function todayKolkataIso(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function bookingRecordFromRequest(data = {}, messageId = null) {
  const now = new Date()
  const requestLabel = String(data.request || data.subject || '').toLowerCase()
  const isGroup = Boolean(data.class) || requestLabel.includes('group') || requestLabel.includes('weekly') || requestLabel.includes('join a class') || requestLabel.includes('live class')
  const format = clip(data.format || (isGroup ? 'Group' : 'Online'), 80)
  return {
    id: `req_${messageId || `${now.getTime()}_${Math.floor(Math.random() * 1000)}`}`,
    messageId,
    sessionType: isGroup ? 'Group' : '1:1',
    name: clip(data.name, 100) || clip(data.email, 120) || 'Visitor',
    email: clip(data.email, 120).toLowerCase(),
    phone: clip(data.phone, 40),
    practice: clip(data.class || data.practice || 'Somatic Movement Therapy', 140),
    format,
    preferred: clip(data.preferredTime || data.preferred || '', 120),
    requested: displayDate(now),
    status: 'Requested',
    date: clip(data.date, 20),
    time: clip(data.time, 20),
    where: '',
    note: clip(data.notes || data.message || '', 2000),
    source: 'website',
    createdAt: now.toISOString(),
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
