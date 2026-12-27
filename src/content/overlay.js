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
const SCHEDULE_EVENT = 'soma_schedule_changed'
const ARTICLES_EVENT = 'soma_articles_changed'
const SETTINGS_EVENT = 'soma_settings_changed'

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
  const isBundle = doc.kind === 'bundle'
  const bundleClassIds = isBundle && Array.isArray(doc.bundleClassIds) ? doc.bundleClassIds.filter(Boolean) : []
  const own = reviews.filter((r) => r.classId === doc.id && Number(r.stars) > 0)
  const rating = own.length ? Math.round((own.reduce((t, r) => t + Number(r.stars), 0) / own.length) * 10) / 10 : null
  const price = Number(doc.priceValue) || 0
  const original = Number(doc.originalValue) || 0
  const previewSeconds = isBundle ? 0 : parsePreviewSeconds(doc)
  const previewLength = isBundle ? '' : doc.previewLength || formatPreviewTimerLabel(previewSeconds)
  const portraitImage = photoFor(doc.imageId) || (doc.image?.src ? doc.image : null) || base.image || images.kirtiContemplationLeaves
  const landscapeImage = photoFor(doc.landscapeImageId) || (doc.landscapeImage?.src ? doc.landscapeImage : null) || base.landscapeImage || portraitImage
  return {
    ...base,
    id: doc.id,
    kind: isBundle ? 'bundle' : 'class',
    bundleClassIds,
    practiceName: doc.practiceName || base.practiceName || (isBundle ? 'All practices' : ''),
    practice: PRACTICE_IDS[doc.practiceName] || base.practice || (isBundle ? 'bundle' : 'somatics'),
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
    image: portraitImage,
    landscapeImage,
    overview: doc.overview?.length ? doc.overview : base.overview || [],
    whatYouWillLearn: doc.whatYouWillLearn?.length ? doc.whatYouWillLearn : base.whatYouWillLearn || [],
    requirements: doc.requirements?.length ? doc.requirements : base.requirements || [],
    includes: [],
    curriculum: isBundle
      ? []
      : (doc.lessons || []).map((lesson, index) => {
          const id = String(lesson.id || `lesson-${index + 1}`).replace(`${doc.id}-`, '')
          const was = (base.curriculum || []).find((l) => l.id === id) || {}
          return { ...was, id, title: lesson.title || was.title, duration: lesson.length || was.duration || '', previewable: Boolean(lesson.preview) }
        }),
    timeline: isBundle
      ? []
      : Array.isArray(doc.timeline)
        ? doc.timeline.map((ch, index) => ({
            id: ch.id || `ch-${index + 1}`,
            timestamp: ch.timestamp || '',
            title: ch.title || '',
            description: ch.description || '',
          }))
        : [],
    previewUrl: isBundle ? '' : base.previewUrl || '',
    previewSeconds,
    hasPreview: isBundle ? false : Boolean(previewSeconds > 0 || doc.previewVideo || base.previewUrl || (doc.lessons || []).some((l) => l.preview)),
    previewLength: !isBundle && previewSeconds > 0 ? previewLength : '',
    videoUrl: '',
    seoTitle: doc.seoTitle || base.seoTitle || '',
    seoDescription: doc.seoDescription || base.seoDescription || '',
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

function mapWritingDocs(docs, articles) {
  const pieces = docs.map((doc) => {
    const base = [articles.featured, ...articles.list].find((a) => a.id === doc.id) || {}
    return {
      ...base,
      id: doc.id,
      topic: doc.topic || base.topic || '',
      title: doc.title,
      excerpt: doc.excerpt || '',
      image: photoFor(doc.imageId) || (doc.image?.src ? doc.image : null) || base.image || images.himalayanCedarForest,
      paragraphs: String(doc.body || '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
      date: doc.date || '',
      seoTitle: doc.seoTitle || base.seoTitle || '',
      seoDescription: doc.seoDescription || base.seoDescription || '',
      sample: isSample(doc),
    }
  })
  if (!pieces.length) return
  articles.featured = pieces[0]
  articles.list = pieces.slice(1)
  articles.placeholder = pieces.some((p) => p.sample)
}

export function overlayArticles(articles) {
  if (!live?.writing) return
  mapWritingDocs(live.writing, articles)
}

let fetchedArticlesOnce = false
let fetchingArticles = null

export async function refreshLiveArticles(articles) {
  if (typeof window === 'undefined') return articles
  if (fetchingArticles) return fetchingArticles
  fetchingArticles = (async () => {
    try {
      const res = await fetch('/api/writing')
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return articles
      const docs = await res.json()
      if (!Array.isArray(docs) || !docs.length) return articles
      mapWritingDocs(docs, articles)
      window.dispatchEvent(new Event(ARTICLES_EVENT))
      return articles
    } catch {
      return articles
    } finally {
      fetchedArticlesOnce = true
      fetchingArticles = null
    }
  })()
  return fetchingArticles
}

export function useLiveArticles(articles) {
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1)
    window.addEventListener(ARTICLES_EVENT, onChange)
    if (!fetchedArticlesOnce) {
      refreshLiveArticles(articles)
    }
    return () => window.removeEventListener(ARTICLES_EVENT, onChange)
  }, [articles])

  void tick
  return { ...articles, loading: !fetchedArticlesOnce }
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

function todayKolkata() {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date())
        .map((p) => [p.type, p.value]),
    )
    return `${parts.year}-${parts.month}-${parts.day}`
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function formatScheduleRows(rawRows = []) {
  const today = todayKolkata()
  const visible = rawRows.filter((row) => row.onSite !== false)
  const weekly = []
  const events = []
  for (const row of visible) {
    const isDated = row.kind === 'date' || Boolean(row.date)
    const formatted = {
      id: row.id,
      kind: isDated ? 'date' : 'weekly',
      date: row.date || '',
      day: row.day || '',
      time: to12(row.time),
      title: row.title || '',
      practice: row.practice || '',
      sessionType: row.sessionType || 'Group',
      format: row.format || 'Online',
      where: row.where || '',
      notes: row.notes || '',
      sample: isSample(row),
    }
    if (isDated) {
      if (!formatted.date || formatted.date >= today) events.push(formatted)
    } else {
      weekly.push(formatted)
    }
  }
  events.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
  return { weekly, events }
}

export function overlayCalendar(calendar) {
  if (live?.settings?.bookingUrl) calendar.bookingUrl = live.settings.bookingUrl
  if (!live?.schedule) {
    calendar.schedule.events = calendar.schedule.events || []
    return
  }
  const { weekly, events } = formatScheduleRows(live.schedule)
  calendar.schedule.rows = weekly
  calendar.schedule.events = events
  calendar.schedule.placeholder = weekly.some((r) => r.sample) && !events.length
}

let fetchedScheduleOnce = false
let fetchingSchedule = null

export async function refreshLiveSchedule(calendar) {
  if (typeof window === 'undefined') return calendar.schedule
  if (fetchingSchedule) return fetchingSchedule
  fetchingSchedule = (async () => {
    try {
      const res = await fetch('/api/schedule')
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return calendar.schedule
      const docs = await res.json()
      if (!Array.isArray(docs)) return calendar.schedule
      const { weekly, events } = formatScheduleRows(docs)
      calendar.schedule.rows = weekly
      calendar.schedule.events = events
      calendar.schedule.placeholder = false
      window.dispatchEvent(new Event(SCHEDULE_EVENT))
      return calendar.schedule
    } catch {
      return calendar.schedule
    } finally {
      fetchedScheduleOnce = true
      fetchingSchedule = null
    }
  })()
  return fetchingSchedule
}

export function useLiveSchedule(calendar) {
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1)
    window.addEventListener(SCHEDULE_EVENT, onChange)
    if (!fetchedScheduleOnce) {
      refreshLiveSchedule(calendar)
    }
    return () => window.removeEventListener(SCHEDULE_EVENT, onChange)
  }, [calendar])

  void tick
  return calendar.schedule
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

// Policy text & practice audio Kirti changed in the admin
export const livePolicies = live?.policies || null
export const livePoliciesUpdated = live?.policiesUpdated || ''
export const livePracticeAudio = live?.settings?.practiceAudio || null

let liveSettingsState = {
  profile: live?.profile || null,
  settings: live?.settings || null,
}
let fetchedSettingsOnce = false
let fetchingSettings = null

export async function refreshLiveSettings() {
  if (typeof window === 'undefined') return liveSettingsState
  if (fetchingSettings) return fetchingSettings
  fetchingSettings = (async () => {
    try {
      const res = await fetch('/api/settings')
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return liveSettingsState
      const json = await res.json()
      if (!json || (json.profile === undefined && json.settings === undefined)) return liveSettingsState
      liveSettingsState = {
        profile: json.profile ?? liveSettingsState.profile,
        settings: json.settings ?? liveSettingsState.settings,
      }
      window.dispatchEvent(new Event(SETTINGS_EVENT))
      return liveSettingsState
    } catch {
      return liveSettingsState
    } finally {
      fetchedSettingsOnce = true
      fetchingSettings = null
    }
  })()
  return fetchingSettings
}

export function useLiveSettings() {
  const [state, setState] = useState(liveSettingsState)

  useEffect(() => {
    const onChange = () => setState({ ...liveSettingsState })
    window.addEventListener(SETTINGS_EVENT, onChange)
    if (!fetchedSettingsOnce) {
      refreshLiveSettings()
    }
    return () => window.removeEventListener(SETTINGS_EVENT, onChange)
  }, [])

  return state
}
