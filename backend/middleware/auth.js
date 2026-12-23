// Admin sign-in and sessions.
//
// - Kirti's password is never stored anywhere in the code. The server only knows a scrypt
//   hash of it, set as ADMIN_PASSWORD_HASH (make one with `npm run admin:password`).
//   For local development only, a plain ADMIN_PASSWORD in .env.local also works.
// - A signed-in admin holds a random session token in an HttpOnly cookie that page scripts
//   cannot read. The database keeps only a SHA-256 of the token, and sessions expire.
import crypto from 'node:crypto'
import { ensureDb, getCollection } from '../config/db.js'

export const SESSION_COOKIE = 'soma_admin'
export const BUYER_COOKIE = 'soma_buyer'
const SESSION_HOURS = 12
const BUYER_SESSION_DAYS = 30

export const isProduction = () => process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL)

export const adminEmail = () => (process.env.ADMIN_EMAIL || 'info@fieldofsoma.com').trim().toLowerCase()

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex')

const sameLength = (a, b) => {
  const left = Buffer.from(String(a))
  const right = Buffer.from(String(b))
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password, storedHash) {
  const raw = String(storedHash || '')
  const parts = raw.split(':')
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    crypto.scryptSync(String(password || ''), 'dummy-salt', 64)
    return false
  }
  const [salt, stored] = parts
  const candidate = crypto.scryptSync(String(password || ''), salt, 64).toString('hex')
  return sameLength(candidate, stored)
}

// 'hash', 'plain' (development only) or '' when sign-in is not set up
export function passwordMode() {
  const hash = (process.env.ADMIN_PASSWORD_HASH || '').trim()
  if (hash.includes(':')) return 'hash'
  if (!isProduction() && process.env.ADMIN_PASSWORD) return 'plain'
  return ''
}

export function verifyAdminCredentials(email, password) {
  const mode = passwordMode()
  // Always do the same amount of work, so timing never says which part was wrong
  const emailOk = sameLength(String(email || '').trim().toLowerCase(), adminEmail())
  let passOk = false
  if (mode === 'hash') {
    const [salt, stored] = process.env.ADMIN_PASSWORD_HASH.trim().split(':')
    const candidate = crypto.scryptSync(String(password || ''), salt, 64).toString('hex')
    passOk = sameLength(candidate, stored)
  } else if (mode === 'plain') {
    passOk = sameLength(sha256(password || ''), sha256(process.env.ADMIN_PASSWORD))
  } else {
    crypto.scryptSync(String(password || ''), 'no-password-set', 64)
  }
  return emailOk && passOk
}

/* Cookies */

export function readCookie(request, name) {
  const header = request.headers?.cookie || ''
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim())
  }
  return ''
}

function buildCookie(name, value, maxAgeSeconds, sameSite = 'Strict') {
  return [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/api',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${maxAgeSeconds}`,
    ...(isProduction() ? ['Secure'] : []),
  ].join('; ')
}

/* Sessions */

// Used only when the database is offline during local development
const memorySessions = new Map()
const memoryBuyerSessions = new Map()

async function persistSession({ collection, memory, cookieName, maxAgeSeconds, sameSite = 'Strict', fields }, reply) {
  const token = crypto.randomBytes(32).toString('base64url')
  const now = Date.now()
  const session = {
    _id: sha256(token),
    ...fields,
    createdAt: new Date(now),
    expiresAt: new Date(now + maxAgeSeconds * 1000),
  }
  await ensureDb()
  const col = getCollection(collection)
  if (col) {
    await col.insertOne(session)
  } else if (!isProduction()) {
    memory.set(session._id, session)
  } else {
    throw new Error('Sessions need the database, and it is offline.')
  }
  reply.header('Set-Cookie', buildCookie(cookieName, token, maxAgeSeconds, sameSite))
  return session
}

async function readSession({ request, cacheKey, cookieName, collection, memory }) {
  if (request[cacheKey] !== undefined) return request[cacheKey]
  const token = readCookie(request, cookieName)
  let session = null
  if (token && token.length >= 32) {
    const id = sha256(token)
    await ensureDb()
    const col = getCollection(collection)
    session = col ? await col.findOne({ _id: id }) : memory.get(id) || null
    if (session && new Date(session.expiresAt).getTime() < Date.now()) session = null
  }
  request[cacheKey] = session
  return session
}

async function clearSession({ request, reply, cookieName, collection, memory, sameSite = 'Strict' }) {
  const token = readCookie(request, cookieName)
  if (token) {
    const id = sha256(token)
    memory.delete(id)
    await ensureDb()
    await getCollection(collection)?.deleteOne({ _id: id })
  }
  reply.header('Set-Cookie', buildCookie(cookieName, '', 0, sameSite))
}

export async function createAdminSession(reply, email) {
  return persistSession(
    {
      collection: 'admin_sessions',
      memory: memorySessions,
      cookieName: SESSION_COOKIE,
      maxAgeSeconds: SESSION_HOURS * 3600,
      sameSite: 'Strict',
      fields: { email },
    },
    reply,
  )
}

export async function getAdminSession(request) {
  return readSession({
    request,
    cacheKey: 'adminSession',
    cookieName: SESSION_COOKIE,
    collection: 'admin_sessions',
    memory: memorySessions,
  })
}

export async function destroyAdminSession(request, reply) {
  return clearSession({
    request,
    reply,
    cookieName: SESSION_COOKIE,
    collection: 'admin_sessions',
    memory: memorySessions,
    sameSite: 'Strict',
  })
}

export async function createBuyerSession(reply, { email, name = '' }) {
  return persistSession(
    {
      collection: 'buyer_sessions',
      memory: memoryBuyerSessions,
      cookieName: BUYER_COOKIE,
      maxAgeSeconds: BUYER_SESSION_DAYS * 24 * 3600,
      sameSite: 'Lax',
      fields: {
        email: String(email || '').trim().toLowerCase(),
        name: String(name || '').trim().slice(0, 100),
      },
    },
    reply,
  )
}

export async function getBuyerSession(request) {
  return readSession({
    request,
    cacheKey: 'buyerSession',
    cookieName: BUYER_COOKIE,
    collection: 'buyer_sessions',
    memory: memoryBuyerSessions,
  })
}

export async function destroyBuyerSession(request, reply) {
  return clearSession({
    request,
    reply,
    cookieName: BUYER_COOKIE,
    collection: 'buyer_sessions',
    memory: memoryBuyerSessions,
    sameSite: 'Lax',
  })
}

/**
 * Fastify preHandler: only a signed-in admin gets through.
 */
export async function requireAdminAuth(request, reply) {
  const session = await getAdminSession(request)
  if (!session) {
    return reply.status(401).send({ ok: false, error: 'Please sign in again.' })
  }
  request.user = { role: 'admin', email: session.email }
}
