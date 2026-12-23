// Public, read-only content: only what the website shows, never drafts, hidden reviews,
// emails or the admin's notes.
import { ensureDb, getCollection } from '../config/db.js'
import { createRateLimiter } from '../middleware/rateLimit.js'

const reviewLimiter = createRateLimiter({ bucket: 'reviews', maxRequests: 3, windowMs: 3_600_000 })

const cacheFor = (reply, seconds) => reply.header('Cache-Control', `public, s-maxage=${seconds}, stale-while-revalidate=600`)

export default async function contentRoutes(fastify) {
  fastify.get('/classes', async (request, reply) => {
    await ensureDb()
    cacheFor(reply, 60)
    const items = (await getCollection('classes')?.find({ status: 'Published' }, { projection: { _id: 0, sold: 0, revenue: 0 } }).toArray()) || []
    // Video file details stay private: a buyer gets them through /api/videos/stream-url
    return items.map(({ video: _v, previewVideo, lessons = [], ...c }) => ({
      ...c,
      hasPreview: Boolean(previewVideo || lessons.some((l) => l.preview)),
      lessons: lessons.map(({ video: _video, ...lesson }) => lesson),
    }))
  })

  fastify.get('/writing', async (request, reply) => {
    await ensureDb()
    cacheFor(reply, 60)
    return (await getCollection('writing')?.find({ status: 'Published' }, { projection: { _id: 0 } }).sort({ date: -1 }).toArray()) || []
  })

  fastify.get('/writing/:id', async (request, reply) => {
    await ensureDb()
    const item = await getCollection('writing')?.findOne({ id: String(request.params.id), status: 'Published' }, { projection: { _id: 0 } })
    if (!item) {
      reply.status(404)
      return { ok: false, error: 'Not found.' }
    }
    cacheFor(reply, 60)
    return item
  })

  fastify.get('/reviews', async (request, reply) => {
    await ensureDb()
    cacheFor(reply, 300)
    return (
      (await getCollection('reviews')
        ?.find({ status: 'Approved' }, { projection: { _id: 0, id: 1, name: 1, classId: 1, stars: 1, text: 1, when: 1 } })
        .toArray()) || []
    )
  })

  // A student's review waits for Kirti to approve it
  fastify.post('/reviews', { preHandler: reviewLimiter }, async (request, reply) => {
    const body = request.body || {}
    if (String(body.website_url || '').trim()) return { ok: true }
    const text = String(body.text || '').trim().slice(0, 2000)
    const stars = Number(body.stars ?? body.rating)
    if (!text) {
      reply.status(400)
      return { ok: false, error: 'Please write a few words.' }
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      reply.status(400)
      return { ok: false, error: 'Choose 1 to 5 stars.' }
    }
    await ensureDb()
    const col = getCollection('reviews')
    if (!col) {
      reply.status(503)
      return { ok: false, error: 'Reviews are not open just now.' }
    }
    const doc = {
      id: `r_${Date.now()}`,
      status: 'Waiting',
      name: String(body.name || 'Student').trim().slice(0, 100),
      classId: String(body.classId || '').trim().slice(0, 80),
      stars,
      text,
      when: '',
      createdAt: new Date().toISOString(),
    }
    await col.insertOne({ ...doc })
    return { ok: true }
  })

  // Profile and the public parts of settings only
  fastify.get('/settings', async (request, reply) => {
    await ensureDb()
    cacheFor(reply, 300)
    const doc = await getCollection('settings')?.findOne({ _id: 'singleton' })
    if (!doc) return { profile: null, settings: null }
    const { bookingUrl = '', policies = null, policiesUpdated = '' } = doc.settings || {}
    return { profile: doc.profile ?? null, settings: { bookingUrl, policies, policiesUpdated } }
  })
}
