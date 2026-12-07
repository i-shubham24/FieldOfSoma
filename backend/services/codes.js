// Six-digit codes sent by email: the second step of admin sign-in, and how buyers
// get their classes back on a new device. Only a hash of each code is stored, it lasts
// ten minutes, and five wrong tries use it up.
import crypto from 'node:crypto'
import { ensureDb, getCollection } from '../config/db.js'
import { isProduction } from '../middleware/auth.js'

const CODE_MINUTES = 10
const MAX_TRIES = 5
const memory = new Map()

const hashCode = (challengeId, code) =>
  crypto.createHash('sha256').update(`${challengeId}:${String(code).trim()}`).digest('hex')

async function codesCollection() {
  await ensureDb()
  return getCollection('login_codes')
}

export async function createCode({ purpose, email }) {
  const challengeId = crypto.randomBytes(18).toString('base64url')
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const record = {
    _id: challengeId,
    purpose,
    email,
    codeHash: hashCode(challengeId, code),
    tries: 0,
    expiresAt: new Date(Date.now() + CODE_MINUTES * 60 * 1000),
  }
  const col = await codesCollection()
  if (col) await col.insertOne(record)
  else if (!isProduction()) memory.set(challengeId, record)
  else throw new Error('Codes need the database, and it is offline.')
  return { challengeId, code, minutes: CODE_MINUTES }
}

// Returns { ok: true, email } or { ok: false, error }
export async function checkCode({ challengeId, code, purpose }) {
  const id = String(challengeId || '')
  if (!id || !/^\d{6}$/.test(String(code || '').trim())) return { ok: false, error: 'Enter the 6-digit code from the email.' }

  const col = await codesCollection()
  const record = col ? await col.findOne({ _id: id }) : memory.get(id)
  const remove = () => (col ? col.deleteOne({ _id: id }) : memory.delete(id))

  if (!record || record.purpose !== purpose || new Date(record.expiresAt).getTime() < Date.now()) {
    return { ok: false, error: 'This code has expired. Ask for a new one.' }
  }

  const expected = Buffer.from(record.codeHash)
  const given = Buffer.from(hashCode(id, code))
  if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) {
    await remove()
    return { ok: true, email: record.email }
  }

  const tries = record.tries + 1
  if (tries >= MAX_TRIES) {
    await remove()
    return { ok: false, error: 'Too many wrong tries. Ask for a new code.' }
  }
  if (col) await col.updateOne({ _id: id }, { $set: { tries } })
  else record.tries = tries
  return { ok: false, error: 'That code is not right. Check the email and try again.' }
}
