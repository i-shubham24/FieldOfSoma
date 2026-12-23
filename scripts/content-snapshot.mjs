// Copies what Kirti published in the admin into src/content/live.js, so the build (and its
// prerendered SEO pages) shows it. Runs first in `npm run build`.
//
// - On Vercel (or with CONTENT_SNAPSHOT=1) it reads MONGODB_URI. If that is set but the
//   database cannot be reached, the build stops, so the live site keeps its last good
//   version instead of quietly going back to the built-in demo content.
// - Elsewhere it leaves live.js alone (null), so local builds use the built-in content.
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { closeDatabase, connectToDatabase, getCollection, isDbConnected } from '../backend/config/db.js'
import { DEFAULT_POLICIES } from '../src/admin/sampleData.js'

const target = fileURLToPath(new URL('../src/content/live.js', import.meta.url))
const header = '// Written at build time by scripts/content-snapshot.mjs. Do not edit by hand.\n'

const wanted = process.env.VERCEL || process.env.CONTENT_SNAPSHOT === '1'
if (!wanted) {
  console.log('[snapshot] Skipped (not on Vercel). The build uses the built-in content.')
  process.exit(0)
}
if (!process.env.MONGODB_URI) {
  writeFileSync(target, `${header}export const live = null\n`)
  console.log('[snapshot] No MONGODB_URI: the build uses the built-in content.')
  process.exit(0)
}

await connectToDatabase()
if (!isDbConnected()) {
  console.error('[snapshot] The database could not be reached, so the build stops here. The live site is unchanged.')
  process.exit(1)
}

const strip = ({ _id, ...rest }) => rest
const all = async (name, query = {}, sort = { $natural: 1 }) => ((await getCollection(name).find(query).sort(sort).toArray()) || []).map(strip)
const sameText = (a, b) => String(a || '').replace(/\s+/g, ' ').trim() === String(b || '').replace(/\s+/g, ' ').trim()

const settingsDoc = (await getCollection('settings').findOne({ _id: 'singleton' })) || {}

const classes = (await all('classes', { status: 'Published' })).map(({ sold: _s, revenue: _r, video: _v, previewVideo, lessons = [], ...c }) => ({
  ...c,
  hasPreview: Boolean(previewVideo || lessons.some((l) => l.preview)),
  // Video file details stay on the server
  lessons: lessons.map(({ video: _video, ...lesson }) => lesson),
}))
const writing = await all('writing', { status: 'Published' }, { date: -1 })
// A student's words appear only with their permission (the built-in demo excepted)
const testimonials = (await all('testimonials')).filter((t) => t.sample !== false || t.permission)
const schedule = await all('schedule')
const reviews = (await all('reviews', { status: 'Approved' })).map(({ classId, stars }) => ({ classId, stars }))
const photos = (await all('photos', { source: 'upload' })).filter((p) => p.src).map(({ id, src, alt }) => ({ id, src, alt }))

// Only policies Kirti actually rewrote replace the site's fuller built-in pages
const policies = Object.fromEntries(
  Object.entries(settingsDoc.settings?.policies || {}).filter(([key, text]) => text && !sameText(text, DEFAULT_POLICIES[key])),
)

const live = {
  builtAt: new Date().toISOString(),
  classes: classes.length ? classes : null,
  writing: writing.length ? writing : null,
  testimonials: testimonials.length ? testimonials : null,
  schedule: schedule.length ? schedule : null,
  reviews,
  photos,
  profile: settingsDoc.profile || null,
  settings: { bookingUrl: settingsDoc.settings?.bookingUrl || '' },
  policies: Object.keys(policies).length ? policies : null,
  policiesUpdated: Object.keys(policies).length ? settingsDoc.settings?.policiesUpdated || '' : '',
}

writeFileSync(target, `${header}export const live = ${JSON.stringify(live, null, 2)}\n`)
console.log(
  `[snapshot] ${classes.length} classes, ${writing.length} pieces of writing, ${testimonials.length} testimonials, ${schedule.length} schedule rows, ${Object.keys(policies).length} edited policies.`,
)
await closeDatabase()
