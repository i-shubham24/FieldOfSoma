import { getCollection, isDbConnected } from '../config/db.js'
import { isProduction } from '../middleware/auth.js'
import { seedData } from '../../src/admin/sampleData.js'

// The website's own content (classes, writing, testimonials, schedule, photos, profile and
// policies). Safe for the live database: it is what the site already shows, so the admin
// starts from the real site. Each part is added only when its collection is empty.
const SITE_CONTENT = ['classes', 'writing', 'testimonials', 'schedule', 'photos']

// Made-up people, orders and messages that only show how the admin screens look.
// These never go into a production database.
const SAMPLE_RECORDS = { messages: 'messages', sessions: 'bookings', orders: 'orders', members: 'members', reviews: 'reviews', collaborations: 'collaborations', promos: 'promos' }

async function fillIfEmpty(collection, items, report) {
  const col = getCollection(collection)
  if (!col || !Array.isArray(items) || !items.length) return
  if ((await col.countDocuments()) > 0) return
  await col.insertMany(items.map((item) => ({ ...item, createdAt: item.createdAt || new Date().toISOString() })))
  report.push(`${items.length} ${collection}`)
}

export async function seedSiteContent() {
  if (!isDbConnected()) return []
  const data = seedData()
  const report = []
  for (const name of SITE_CONTENT) await fillIfEmpty(name, data[name], report)

  const settings = getCollection('settings')
  const existing = await settings.findOne({ _id: 'singleton' })
  if (!existing?.profile || !existing?.settings) {
    await settings.updateOne(
      { _id: 'singleton' },
      {
        $setOnInsert: { activity: [] },
        $set: { ...(existing?.profile ? {} : { profile: data.profile }), ...(existing?.settings ? {} : { settings: data.settings }) },
      },
      { upsert: true },
    )
    report.push('profile and settings')
  }
  return report
}

export async function seedSampleRecords() {
  if (!isDbConnected() || isProduction()) return []
  const data = seedData()
  const report = []
  // Spread the sample orders over the last few weeks, so the dashboard chart has a shape
  const day = 24 * 60 * 60 * 1000
  data.orders = (data.orders || []).map((order, index) => ({ ...order, createdAt: new Date(Date.now() - index * 3 * day).toISOString() }))
  for (const [name, collection] of Object.entries(SAMPLE_RECORDS)) await fillIfEmpty(collection, data[name], report)
  return report
}

// Local development: the site's content, plus sample records unless SEED_SAMPLE_DATA=false
export async function seedDatabaseIfEmpty() {
  if (!isDbConnected() || isProduction()) return
  try {
    const report = [...(await seedSiteContent()), ...(process.env.SEED_SAMPLE_DATA === 'false' ? [] : await seedSampleRecords())]
    if (report.length) console.log(`[Seed] Added ${report.join(', ')}`)
  } catch (error) {
    console.warn(`[Seed] Could not seed: ${error.message}`)
  }
}
