// Puts what Kirti published in the admin over the site's built-in content.
//
// At build time scripts/content-snapshot.mjs copies the published classes, writing,
// testimonials, schedule, profile and policies from the database into live.js. Each content
// file then calls one of these functions on itself, so every page and the prerendered SEO
// tags show the published version. With no snapshot (live = null) nothing changes.
//
// `sample` marks content that is still the demo the site launched with. While any of it is
// on a page, that page keeps its "Draft" note, and demo ratings are never shown to Google.
import { images } from './images.js'
import { live } from './live.js'

const PRACTICE_IDS = { 'Somatic Movement Therapy': 'somatics', 'Tai Chi': 'tai-chi', 'Creative Movement': 'creative-movement' }

const rupees = (value) => `₹${Number(value).toLocaleString('en-IN')}`
const isSample = (doc) => doc?.sample !== false

export function photoFor(id) {
  if (!id) return null
  if (images[id]) return images[id]
  const photo = (live?.photos || []).find((p) => p.id === id)
  return photo?.src ? { src: photo.src, alt: photo.alt || '' } : null
}

const monthYear = (iso) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

export function overlayClasses(classes) {
  if (!live?.classes) {
    classes.items.forEach((item) => {
      item.sample = Boolean(classes.placeholder)
    })
    return
  }
  const reviews = live.reviews || []
  const items = live.classes.map((doc) => {
    const base = classes.items.find((item) => item.id === doc.id) || {}
    const sample = isSample(doc)
    const own = reviews.filter((r) => r.classId === doc.id && Number(r.stars) > 0)
    const rating = own.length ? Math.round((own.reduce((t, r) => t + Number(r.stars), 0) / own.length) * 10) / 10 : null
    const price = Number(doc.priceValue) || 0
    const original = Number(doc.originalValue) || 0
    return {
      ...base,
      id: doc.id,
      practiceName: doc.practiceName || base.practiceName || '',
      practice: PRACTICE_IDS[doc.practiceName] || base.practice || 'somatics',
      title: doc.title || base.title,
      subtitle: doc.subtitle ?? base.subtitle ?? '',
      focus: base.focus || doc.subtitle || '',
      duration: doc.duration || base.duration || '',
      level: doc.level || base.level || 'All levels',
      price: rupees(price),
      originalPrice: original > price ? rupees(original) : '',
      // Real ratings come only from approved reviews; the demo keeps its sample numbers
      rating: rating ?? (sample ? base.rating : null),
      ratingCount: own.length || (sample ? base.ratingCount : 0),
      studentsCount: sample ? base.studentsCount : null,
      lastUpdated: sample ? base.lastUpdated : monthYear(doc.updatedAt) || base.lastUpdated || '',
      image: photoFor(doc.imageId) || base.image || images.kirtiContemplationLeaves,
      overview: doc.overview?.length ? doc.overview : base.overview || [],
      whatYouWillLearn: doc.whatYouWillLearn?.length ? doc.whatYouWillLearn : base.whatYouWillLearn || [],
      requirements: doc.requirements?.length ? doc.requirements : base.requirements || [],
      includes: sample ? base.includes || [] : [],
      curriculum: (doc.lessons || []).map((lesson, index) => {
        const id = String(lesson.id || `lesson-${index + 1}`).replace(`${doc.id}-`, '')
        const was = (base.curriculum || []).find((l) => l.id === id) || {}
        return { ...was, id, title: lesson.title || was.title, duration: lesson.length || was.duration || '', previewable: Boolean(lesson.preview) }
      }),
      timeline: Array.isArray(doc.timeline)
        ? doc.timeline.map((ch, index) => ({
            id: ch.id || `ch-${index + 1}`,
            timestamp: ch.timestamp || '',
            title: ch.title || '',
            description: ch.description || '',
          }))
        : [],
      previewUrl: base.previewUrl || '',
      hasPreview: Boolean(doc.hasPreview || doc.previewVideo || base.previewUrl || (doc.lessons || []).some((l) => l.preview)),
      previewLength: doc.previewLength || '',
      videoUrl: '',
      sample,
    }
  })
  classes.items.splice(0, classes.items.length, ...items)
  classes.placeholder = items.some((item) => item.sample)
}

export function overlayArticles(articles) {
  if (!live?.writing) return
  const pieces = live.writing.map((doc) => {
    const base = [articles.featured, ...articles.list].find((a) => a.id === doc.id) || {}
    return {
      ...base,
      id: doc.id,
      topic: doc.topic || base.topic || '',
      title: doc.title,
      excerpt: doc.excerpt || '',
      image: photoFor(doc.imageId) || base.image || images.himalayanCedarForest,
      paragraphs: String(doc.body || '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
      date: doc.date || '',
      sample: isSample(doc),
    }
  })
  if (!pieces.length) return
  articles.featured = pieces[0]
  articles.list = pieces.slice(1)
  articles.placeholder = pieces.some((p) => p.sample)
}

export function overlayVoices(voices) {
  if (!live?.testimonials) return
  const shown = live.testimonials.filter((t) => t.onHome !== false)
  if (!shown.length) return
  voices.items = shown.map((t) => ({ quote: t.quote, name: t.name, context: t.context || '' }))
  voices.placeholder = shown.some(isSample)
}

// "07:00" becomes "7:00 am"
const to12 = (time) => {
  const [h, m] = String(time || '').split(':').map(Number)
  if (Number.isNaN(h)) return time || ''
  return `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

export function overlayCalendar(calendar) {
  if (live?.settings?.bookingUrl) calendar.bookingUrl = live.settings.bookingUrl
  if (!live?.schedule) return
  const rows = live.schedule.filter((row) => row.onSite !== false)
  calendar.schedule.rows = rows.map((row) => ({ id: row.id, day: row.day, time: to12(row.time), title: row.title, format: row.format }))
  calendar.schedule.placeholder = rows.some(isSample)
}

export function overlaySite(site) {
  const profile = live?.profile
  if (!profile) return
  for (const key of ['email', 'whatsapp', 'instagram', 'address']) if (profile[key]) site[key] = profile[key]
  if (profile.name) site.person = profile.name
  if (profile.role) site.role = profile.role
}

export function overlayAbout(about) {
  if (live?.profile?.bio) about.intro.lede = live.profile.bio
}

// Policy text Kirti changed in the admin (the snapshot only carries edited ones)
export const livePolicies = live?.policies || null
export const livePoliciesUpdated = live?.policiesUpdated || ''
