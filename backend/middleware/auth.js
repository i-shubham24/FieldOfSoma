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
const SESSION_HOURS = 12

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

function sessionCookie(value, maxAgeSeconds) {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`,
    ...(isProduction() ? ['Secure'] : []),
  ].join('; ')
}

/* Sessions */

// Used only when the database is offline during local development
const memorySessions = new Map()

export async function createAdminSession(reply, email) {
  const token = crypto.randomBytes(32).toString('base64url')
  const now = Date.now()
  const session = {
    _id: sha256(token),
    email,
    createdAt: new Date(now),
    expiresAt: new Date(now + SESSION_HOURS * 3600 * 1000),
  }
  await ensureDb()
  const col = getCollection('admin_sessions')
  if (col) {
    await col.insertOne(session)
  } else if (!isProduction()) {
    memorySessions.set(session._id, session)
  } else {
    throw new Error('Sessions need the database, and it is offline.')
  }
  reply.header('Set-Cookie', sessionCookie(token, SESSION_HOURS * 3600))
  return session
}

export async function getAdminSession(request) {
  if (request.adminSession !== undefined) return request.adminSession
  const token = readCookie(request, SESSION_COOKIE)
  let session = null
  if (token && token.length >= 32) {
    const id = sha256(token)
    await ensureDb()
    const col = getCollection('admin_sessions')
    session = col ? await col.findOne({ _id: id }) : memorySessions.get(id) || null
    if (session && new Date(session.expiresAt).getTime() < Date.now()) session = null
  }
  request.adminSession = session
  return session
}

export async function destroyAdminSession(request, reply) {
  const token = readCookie(request, SESSION_COOKIE)
  if (token) {
    const id = sha256(token)
    memorySessions.delete(id)
    await ensureDb()
    await getCollection('admin_sessions')?.deleteOne({ _id: id })
  }
  reply.header('Set-Cookie', sessionCookie('', 0))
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
