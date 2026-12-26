import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { clearFiles, removeUnusedFiles } from './media'
import { DATA_VERSION, seedData, SITE_PHOTOS } from './sampleData'
import { newId } from './util'

// The admin's data. Every screen reads and changes it through useAdminData().
//
// LIVE (signed in, server reachable): the data comes from the database. After each change
// the store works out which records changed and saves only those, one by one
// (PUT /api/admin/records/...). It never sends the whole state, so a message or order that
// arrives while the admin is open is never overwritten. It also refreshes every minute.
//
// LOCAL (development preview without the backend): sample data kept in this browser.

const STORAGE_KEY = 'soma_admin_data'
const AdminData = createContext(null)

export const COLLECTIONS = ['messages', 'collaborations', 'orders', 'members', 'reviews', 'testimonials', 'promos', 'classes', 'schedule', 'sessions', 'writing', 'photos']
const VALUES = ['profile', 'settings', 'activity']
const SITE_COLLECTIONS = new Set(['classes', 'writing', 'testimonials', 'schedule', 'photos', 'reviews'])
const SITE_VALUES = new Set(['profile', 'settings'])
const REFRESH_MS = 60_000

/* Local preview storage */

// Version 3 dropped test orders, the team list and the test payment switch
function upgradeFrom2(saved) {
  const { team: _team, paymentMode: _mode, ...settings } = saved.settings
  return { ...saved, version: 3, orders: saved.orders.filter((o) => o.status !== 'Test'), settings }
}

// Version 4 adds real policy text for refund, privacy and terms of use
function upgradeTo4(saved) {
  const seed = seedData()
  const policies = {
    refund: saved.settings?.policies?.refund || seed.settings.policies.refund,
    privacy: saved.settings?.policies?.privacy || seed.settings.policies.privacy,
    terms: saved.settings?.policies?.terms || seed.settings.policies.terms,
  }
  return {
    ...saved,
    version: DATA_VERSION,
    settings: { ...saved.settings, policies, policiesUpdated: saved.settings?.policiesUpdated || seed.settings.policiesUpdated },
  }
}

function loadLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved?.version === DATA_VERSION) return saved.settings?.policies?.refund ? saved : upgradeTo4(saved)
    if (saved?.version === 3) return upgradeTo4(saved)
    if (saved?.version === 2) return upgradeTo4(upgradeFrom2(saved))
  } catch {
    // Nothing saved yet, or storage blocked
  }
  return seedData()
}

/* Server data */

// "Just now", "3:05 pm", "Yesterday", "Tue" or "4 Nov", like the sample inbox
function shortWhen(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const minutes = (now - date) / 60000
  if (minutes < 2) return 'Just now'
  const sameDay = date.toDateString() === now.toDateString()
  if (sameDay) return date.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toLowerCase()}`)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  if (minutes < 6 * 24 * 60) return date.toLocaleDateString('en-GB', { weekday: 'short' })
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function normalize(server) {
  const seed = seedData()
  const data = { version: DATA_VERSION, profile: server.profile ?? seed.profile, settings: server.settings ?? seed.settings, activity: server.activity ?? [] }
  for (const name of COLLECTIONS) data[name] = Array.isArray(server[name]) ? server[name] : []
  const withWhen = (item) => (item.createdAt ? { ...item, when: shortWhen(item.createdAt) } : item)
  // Older or hand-made records may lack fields the screens rely on
  const KINDS = ['message', 'session', 'collaboration', 'class', 'notes']
  data.messages = data.messages.map((m) =>
    withWhen({ ...m, kind: KINDS.includes(m.kind) ? m.kind : 'message', details: Array.isArray(m.details) ? m.details : [], status: m.status || 'New', note: m.note ?? '', received: m.received || '' }),
  )
  data.collaborations = data.collaborations.map(withWhen)
  data.classes = data.classes.map((c) => {
    const lessons = Array.isArray(c.lessons) ? c.lessons : []
    const legacyVideo = lessons.find((l) => l.video)?.video ?? null
    const video = c.video ?? legacyVideo
    const legacyPreview = lessons.find((l) => l.preview && l.video && l.video.id !== video?.id)?.video ?? null
    const isBundle = c.kind === 'bundle'
    return {
      ...c,
      kind: isBundle ? 'bundle' : 'class',
      bundleClassIds: isBundle && Array.isArray(c.bundleClassIds) ? c.bundleClassIds.filter(Boolean) : [],
      video,
      previewVideo: c.previewVideo ?? legacyPreview,
      previewSeconds: c.previewSeconds ?? '',
      previewLength: c.previewLength ?? '',
      timeline: Array.isArray(c.timeline) ? c.timeline : [],
      lessons,
      overview: c.overview ?? [],
      whatYouWillLearn: c.whatYouWillLearn ?? [],
      requirements: c.requirements ?? [],
    }
  })
  data.schedule = data.schedule.map((row) => ({
    ...row,
    kind: row.kind === 'date' || row.date ? 'date' : 'weekly',
    date: row.date ?? '',
    endTime: row.endTime ?? '',
    practice: row.practice ?? '',
    sessionType: row.sessionType ?? 'Group',
    where: row.where ?? '',
    notes: row.notes ?? '',
    onSite: row.onSite !== false,
  }))
  data.sessions = data.sessions.map((s) => ({
    ...s,
    sessionType: s.sessionType ?? '1:1',
    note: s.note ?? '',
    preferred: s.preferred ?? '',
    requested: s.requested ?? '',
    format: s.format ?? '',
  }))
  // Server-made orders carry total/paymentId; the screens read amount/payId
  data.orders = data.orders.map((o) => ({ ...o, amount: o.amount ?? o.total ?? 0, payId: o.payId ?? o.paymentId ?? '', items: o.items ?? [], promo: o.promo ?? '', discount: o.discount ?? 0 }))
  return data
}

// The changes between what the server has and what the screens now show
function diff(before, after) {
  const ops = []
  for (const name of COLLECTIONS) {
    const was = before[name] || []
    const now = after[name] || []
    if (was === now) continue
    const old = new Map(was.map((item) => [String(item.id), item]))
    const kept = new Set()
    for (const item of now) {
      const key = String(item.id)
      kept.add(key)
      if (old.get(key) !== item) ops.push({ type: 'put', name, id: key, item })
    }
    for (const key of old.keys()) if (!kept.has(key)) ops.push({ type: 'delete', name, id: key })
  }
  for (const key of VALUES) if (before[key] !== after[key]) ops.push({ type: 'value', key, value: after[key] })
  return ops
}

// The server's copy after one saved change
function applyOp(snapshot, op) {
  if (op.type === 'value') return { ...snapshot, [op.key]: op.value }
  const list = snapshot[op.name] || []
  if (op.type === 'delete') return { ...snapshot, [op.name]: list.filter((item) => String(item.id) !== op.id) }
  const exists = list.some((item) => String(item.id) === op.id)
  return { ...snapshot, [op.name]: exists ? list.map((item) => (String(item.id) === op.id ? op.item : item)) : [op.item, ...list] }
}

async function sendOp(op) {
  const json = { 'Content-Type': 'application/json' }
  const enc = encodeURIComponent
  const item = op.item
  const request =
    op.type === 'value'
      ? fetch(`/api/admin/values/${op.key}`, { method: 'PUT', headers: json, body: JSON.stringify({ value: op.value }) })
      : op.type === 'delete'
        ? fetch(`/api/admin/records/${op.name}/${enc(op.id)}`, { method: 'DELETE' })
        : fetch(`/api/admin/records/${op.name}/${enc(op.id)}`, { method: 'PUT', headers: json, body: JSON.stringify(item) })
  const res = await request
  if (res.status === 401) throw Object.assign(new Error('signed-out'), { signedOut: true })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || 'Could not save.')
  }
}

// Every saved file a record still points to: class videos, previews, and uploaded photos.
function usedFileIds(data) {
  const ids = []
  data.classes.forEach((c) => {
    if (c.video && !c.video.sample) ids.push(c.video.id)
    if (c.previewVideo && !c.previewVideo.sample) ids.push(c.previewVideo.id)
    ;(c.lessons || []).forEach((lesson) => lesson.video && !lesson.video.sample && ids.push(lesson.video.id))
  })
  data.photos.forEach((photo) => photo.mediaId && ids.push(photo.mediaId))
  return ids
}

/**
 * mode: 'live' (server data) or 'local' (development preview). In live mode `initial` is
 * the server's data from the first load.
 */
export function AdminDataProvider({ mode = 'local', initial = null, initialSite = null, onSignedOut = () => {}, children }) {
  const live = mode === 'live'
  const [data, setData] = useState(() => (live && initial ? normalize(initial) : loadLocal()))
  const [saveState, setSaveState] = useState('saved')
  const [saveError, setSaveError] = useState('')
  const [site, setSite] = useState(initialSite || { contentChangedAt: null, publishedAt: null })
  const latest = useRef(data)
  const synced = useRef(data)
  const flushing = useRef(false)

  latest.current = data

  const flush = useCallback(async () => {
    if (!live || flushing.current) return
    flushing.current = true
    try {
      let ops = diff(synced.current, latest.current)
      while (ops.length) {
        setSaveState('saving')
        for (const op of ops) {
          await sendOp(op)
          synced.current = applyOp(synced.current, op)
          if (SITE_COLLECTIONS.has(op.name) || SITE_VALUES.has(op.key)) setSite((s) => ({ ...s, contentChangedAt: new Date().toISOString() }))
        }
        // Anything changed while those were saving goes next
        ops = diff(synced.current, latest.current)
      }
      setSaveState('saved')
      setSaveError('')
    } catch (error) {
      if (error.signedOut) onSignedOut()
      setSaveState('failed')
      setSaveError(error.message)
    } finally {
      flushing.current = false
    }
  }, [live, onSignedOut])

  // Resolves once every change made so far is saved (or after about ten seconds)
  const whenSaved = useCallback(async () => {
    if (!live) return true
    for (let i = 0; i < 40; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (!flushing.current && !diff(synced.current, latest.current).length) return true
    }
    return false
  }, [live])

  const refresh = useCallback(async () => {
    if (!live || flushing.current || diff(synced.current, latest.current).length) return
    try {
      const res = await fetch('/api/admin/data')
      if (res.status === 401) return onSignedOut()
      const body = await res.json()
      if (!res.ok || !body.ok) return
      // Something may have been edited while the request was out: try again next time
      if (diff(synced.current, latest.current).length) return
      const next = normalize(body.data)
      synced.current = next
      setData(next)
      setSite(body.site)
    } catch {
      // Offline for a moment: the next refresh tries again
    }
  }, [live, onSignedOut])

  // Live: save shortly after each change, and retry a failed save
  useEffect(() => {
    if (!live) return undefined
    const timer = setTimeout(flush, 500)
    return () => clearTimeout(timer)
  }, [data, live, flush])

  useEffect(() => {
    if (!live || saveState !== 'failed') return undefined
    const timer = setTimeout(flush, 10_000)
    return () => clearTimeout(timer)
  }, [live, saveState, flush])

  // Live: new messages and orders arrive by themselves
  useEffect(() => {
    if (!live) return undefined
    const timer = setInterval(refresh, REFRESH_MS)
    const onFocus = () => refresh()
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [live, refresh])

  // Don't close the tab with changes that are not saved yet
  useEffect(() => {
    if (!live) return undefined
    const onLeave = (event) => {
      if (diff(synced.current, latest.current).length) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [live])

  // Local preview: keep it in this browser, and follow other tabs
  useEffect(() => {
    if (live) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      setSaveState('saved')
    } catch {
      setSaveState('failed')
    }
  }, [data, live])

  useEffect(() => {
    if (live) return undefined
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return
      try {
        const next = JSON.parse(event.newValue)
        if (next?.version === DATA_VERSION) setData(next)
      } catch {
        // Ignore a half-written value
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [live])

  // Tidy files left behind by replaced videos or uploads that were never saved
  useEffect(() => {
    removeUnusedFiles(usedFileIds(latest.current))
  }, [])

  const publish = useCallback(async () => {
    await flush()
    const res = await fetch('/api/admin/publish', { method: 'POST' })
    const body = await res.json().catch(() => ({}))
    if (!res.ok || !body.ok) throw new Error(body.error || 'The website could not be updated.')
    setSite((s) => ({ ...s, publishedAt: body.publishedAt }))
    return body
  }, [flush])

  const api = useMemo(() => {
    const change = (fn) => setData((current) => fn(current))

    return {
      data,
      mode,
      live,
      saveState,
      saveError,
      saveFailed: saveState === 'failed',
      site,
      unpublished: Boolean(site.contentChangedAt && (!site.publishedAt || site.contentChangedAt > site.publishedAt)),
      publish,
      refresh,
      whenSaved,
      // Change fields on one item: patch('orders', 'SOMA-1', { status: 'Refunded' })
      patch: (collection, id, changes) =>
        change((d) => ({
          ...d,
          [collection]: d[collection].map((item) =>
            item.id === id ? { ...item, ...(typeof changes === 'function' ? changes(item) : changes) } : item,
          ),
        })),
      add: (collection, item, { atEnd = false } = {}) =>
        change((d) => ({ ...d, [collection]: atEnd ? [...d[collection], item] : [item, ...d[collection]] })),
      remove: (collection, id) => change((d) => ({ ...d, [collection]: d[collection].filter((item) => item.id !== id) })),
      // Replace a whole value: setValue('profile', {...}) or setValue('schedule', (rows) => [...])
      setValue: (key, value) => change((d) => ({ ...d, [key]: typeof value === 'function' ? value(d[key]) : value })),
      // A short line for the activity list in Settings
      log: (text) =>
        change((d) => ({ ...d, activity: [{ id: newId('a'), text, at: Date.now() }, ...(d.activity || [])].slice(0, 60) })),
      // Sample data can only be reset in the local preview
      reset: async () => {
        if (live) return
        await clearFiles().catch(() => {})
        setData(seedData())
      },
    }
  }, [data, mode, live, saveState, saveError, site, publish, refresh, whenSaved])

  return <AdminData.Provider value={api}>{children}</AdminData.Provider>
}

export function useAdminData() {
  const api = useContext(AdminData)
  if (!api) throw new Error('useAdminData must be used inside AdminDataProvider')
  return api
}

// For small parts that may also show outside the admin's data (it returns null there)
export const useOptionalAdminData = () => useContext(AdminData)

// Handy lookups used on several screens
export const findPhoto = (data, id) =>
  data.photos.find((p) => p.id === id) ?? SITE_PHOTOS.find((p) => p.id === id) ?? null
export const classTitle = (data, id) => data.classes.find((c) => c.id === id)?.title ?? id
export const classHasVideo = (c, allClasses = []) => {
  if (!c) return false
  if (c.kind === 'bundle') {
    const ids = Array.isArray(c.bundleClassIds) ? c.bundleClassIds.filter(Boolean) : []
    if (ids.length < 2) return false
    if (!allClasses.length) return true
    return ids.every((id) => {
      const child = allClasses.find((item) => item.id === id)
      return child && child.kind !== 'bundle' && Boolean(child.video || (child.lessons || []).some((lesson) => lesson.video))
    })
  }
  return Boolean(c.video || (c.lessons || []).some((lesson) => lesson.video))
}
export const lessonsMissingVideo = (c, allClasses = []) => (classHasVideo(c, allClasses) ? 0 : 1)
