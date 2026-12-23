import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'

dotenv.config()
dotenv.config({ path: '.env.local' })

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/field_of_soma'
const DB_NAME = process.env.MONGODB_DB_NAME || 'field_of_soma'

// After a failed attempt, wait this long before trying again, so an offline database
// does not add a 3 second wait to every request.
const RETRY_AFTER_MS = 10_000

let client = null
let db = null
let isConnected = false
let connecting = null
let lastFailure = 0

async function ensureIndexes(database) {
  const day = 24 * 60 * 60
  await Promise.allSettled([
    database.collection('orders').createIndex({ id: 1 }, { unique: true }),
    database.collection('orders').createIndex({ createdAt: -1 }),
    database.collection('orders').createIndex({ email: 1 }),
    database.collection('orders').createIndex({ razorpayOrderId: 1 }, { sparse: true }),
    database.collection('bookings').createIndex({ id: 1 }, { unique: true }),
    database.collection('bookings').createIndex({ date: 1 }),
    database.collection('messages').createIndex({ id: 1 }),
    database.collection('messages').createIndex({ createdAt: -1 }),
    database.collection('collaborations').createIndex({ id: 1 }, { unique: true }),
    database.collection('classes').createIndex({ id: 1 }, { unique: true }),
    database.collection('writing').createIndex({ id: 1 }, { unique: true }),
    database.collection('reviews').createIndex({ id: 1 }, { unique: true }),
    database.collection('subscribers').createIndex({ email: 1 }, { unique: true }),
    database.collection('members').createIndex({ email: 1 }, { unique: true }),
    // Short-lived records clean themselves up
    database.collection('admin_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('buyer_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('login_codes').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('rate_limits').createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 }),
    database.collection('error_logs').createIndex({ createdAt: 1 }, { expireAfterSeconds: 30 * day }),
  ])
}

export async function connectToDatabase() {
  if (db && isConnected) return db
  if (connecting) return connecting
  if (lastFailure && Date.now() - lastFailure < RETRY_AFTER_MS) return null

  connecting = (async () => {
    try {
      client = new MongoClient(MONGODB_URI, {
        serverSelectionTimeoutMS: 3000,
        connectTimeoutMS: 3000,
        // Serverless functions each hold their own pool, so keep it small
        maxPoolSize: 10,
        minPoolSize: 0,
        maxIdleTimeMS: 30000,
        retryWrites: true,
      })
      await client.connect()
      db = client.db(DB_NAME)
      isConnected = true
      lastFailure = 0
      console.log(`[MongoDB] Connected to ${DB_NAME}`)
      await ensureIndexes(db).catch((err) => console.warn('[MongoDB] Index notice:', err.message))
      return db
    } catch (error) {
      isConnected = false
      db = null
      lastFailure = Date.now()
      console.warn(`[MongoDB] Could not connect: ${error.message}`)
      return null
    } finally {
      connecting = null
    }
  })()

  return connecting
}

// Connects if needed. Every request handler calls this before touching data.
export const ensureDb = () => connectToDatabase()

export function getDb() {
  return db
}

export function isDbConnected() {
  return isConnected
}

export function getCollection(name) {
  if (!db) return null
  return db.collection(name)
}

export async function closeDatabase() {
  if (client) {
    await client.close()
    isConnected = false
    db = null
    client = null
    console.log('[MongoDB] Connection closed')
  }
}
