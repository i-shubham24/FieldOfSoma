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

export function orderRecord({ id, razorpayOrderId, paymentId, name, email, pricing, method = '', mode = 'razorpay', createdAt = new Date() }) {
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
    status: 'Paid',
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
