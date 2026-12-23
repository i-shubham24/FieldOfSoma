// Puts what Kirti published in the admin over the site's built-in content.
//
// At build time scripts/content-snapshot.mjs copies the published classes, writing,
// testimonials, schedule, profile and policies from the database into live.js. Each content
// file then calls one of these functions on itself, so every page and the prerendered SEO
// tags show the published version. With no snapshot (live = null) nothing changes.
//
// `sample` marks content that is still the demo the site launched with. While any of it is
// on a page, that page keeps its "Draft" note, and demo ratings are never shown to Google.
import { useEffect, useState } from 'react'
import { images } from './images.js'
import { live } from './live.js'

const PRACTICE_IDS = { 'Somatic Movement Therapy': 'somatics', 'Tai Chi': 'tai-chi', 'Creative Movement': 'creative-movement' }
const CLASSES_EVENT = 'soma_classes_changed'

const rupees = (value) => `₹${Number(value).toLocaleString('en-IN')}`
const isSample = (doc) => doc?.sample !== false

function parsePreviewSeconds(doc) {
  if (doc?.previewSeconds !== undefined && doc?.previewSeconds !== null && doc.previewSeconds !== '') {
    return Math.max(0, Math.floor(Number(doc.previewSeconds) || 0))
  }
  const text = String(doc?.previewLength ?? '').trim()
  const minMatch = text.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)$/i)
  if (minMatch) return Math.round(Number(minMatch[1]) * 60)
  const secMatch = text.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)$/i)
  if (secMatch) return Math.round(Number(secMatch[1]))
  if (/^\d+(?::\d+)+$/.test(text)) {
    return text.split(':').map(Number).reduce((t, p) => t * 60 + (Number.isFinite(p) ? p : 0), 0)
  }
  return 0
}

export function formatPreviewTimerLabel(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  if (!s) return ''
  if (s < 60) return `${s} sec`
  if (s % 60 === 0) return `${s / 60} min`
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function photoFor(id) {
  if (!id) return null
  if (images[id]) return images[id]
  if (String(id).startsWith('http://') || String(id).startsWith('https://')) {
    return { src: String(id), alt: '' }
  }
  const photo = (live?.photos || []).find((p) => p.id === id)
  return photo?.src ? { src: photo.src, alt: photo.alt || '' } : null
}

const monthYear = (iso) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

function mapLiveClass(doc, base = {}, reviews = []) {
  const sample = isSample(doc)
  const own = reviews.filter((r) => r.classId === doc.id && Number(r.stars) > 0)
  const rating = own.length ? Math.round((own.reduce((t, r) => t + Number(r.stars), 0) / own.length) * 10) / 10 : null
  const price = Number(doc.priceValue) || 0
  const original = Number(doc.originalValue) || 0
  const previewSeconds = parsePreviewSeconds(doc)
  const previewLength = doc.previewLength || formatPreviewTimerLabel(previewSeconds)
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
    rating: rating ?? null,
    ratingCount: own.length,
    studentsCount: null,
    lastUpdated: monthYear(doc.updatedAt) || base.lastUpdated || '',
    image: photoFor(doc.imageId) || (doc.image?.src ? doc.image : null) || base.image || images.kirtiContemplationLeaves,
    overview: doc.overview?.length ? doc.overview : base.overview || [],
    whatYouWillLearn: doc.whatYouWillLearn?.length ? doc.whatYouWillLearn : base.whatYouWillLearn || [],
    requirements: doc.requirements?.length ? doc.requirements : base.requirements || [],
    includes: [],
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
    previewSeconds,
    hasPreview: Boolean(previewSeconds > 0 || doc.previewVideo || base.previewUrl || (doc.lessons || []).some((l) => l.preview)),
    previewLength: previewSeconds > 0 ? previewLength : '',
    videoUrl: '',
    sample,
  }
}

export function overlayClasses(classes) {
  if (!Array.isArray(live?.classes)) {
    classes.items = []
    classes.placeholder = false
    return
  }
  const reviews = live.reviews || []
  const items = live.classes.map((doc) => {
    const base = classes.items.find((item) => item.id === doc.id) || {}
    return mapLiveClass(doc, base, reviews)
  })
  classes.items.splice(0, classes.items.length, ...items)
  classes.placeholder = false
}

let fetchedLiveOnce = false
let fetchingLive = null

export async function refreshLiveClasses(classes) {
  if (typeof window === 'undefined') return classes.items
  if (fetchingLive) return fetchingLive
  fetchingLive = (async () => {
    try {
      const res = await fetch('/api/classes')
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return classes.items
      const docs = await res.json()
      if (!Array.isArray(docs)) return classes.items
      const reviews = live?.reviews || []
      const items = docs.map((doc) => {
        const base = classes.items.find((item) => item.id === doc.id) || {}
        return mapLiveClass(doc, base, reviews)
      })
      classes.items.splice(0, classes.items.length, ...items)
      classes.placeholder = false
      window.dispatchEvent(new Event(CLASSES_EVENT))
      return items
    } catch {
      return classes.items
    } finally {
      fetchedLiveOnce = true
      fetchingLive = null
    }
  })()
  return fetchingLive
}

export function useLiveClasses(classes) {
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1)
    window.addEventListener(CLASSES_EVENT, onChange)
    if (!fetchedLiveOnce) {
      refreshLiveClasses(classes)
    }
    return () => window.removeEventListener(CLASSES_EVENT, onChange)
  }, [classes])

  void tick
  return classes.items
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
