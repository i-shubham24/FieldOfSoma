import crypto from 'node:crypto'
import { getCollection, isDbConnected } from '../config/db.js'
import { previewSecondsFor } from './records.js'

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{3,80}$/

export function getBunnyConfig() {
  const libraryId = (process.env.BUNNY_STREAM_LIBRARY_ID || '').trim()
  const apiKey = (process.env.BUNNY_STREAM_API_KEY || '').trim()
  const tokenKey = (process.env.BUNNY_STREAM_TOKEN_KEY || '').trim()
  const cdnHostname = (process.env.BUNNY_STREAM_CDN_HOST || '').trim()

  return {
    libraryId,
    apiKey,
    tokenKey,
    cdnHostname,
    playbackConfigured: Boolean(libraryId),
    uploadConfigured: Boolean(libraryId && apiKey),
    tokenAuthEnabled: Boolean(tokenKey),
  }
}

function parseEnvVideoMap() {
  const raw = (process.env.BUNNY_VIDEOS_JSON || '').trim()
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Resolves a Bunny.net Stream video GUID on the server so paid video IDs are never hardcoded
 * into public client bundles. Checks env overrides first, then MongoDB class records if online.
 */
export async function resolveBunnyVideoId({ classId, lessonId }) {
  const safeClass = String(classId || '').trim()
  const safeLesson = String(lessonId || '').trim()

  if (!SAFE_ID_PATTERN.test(safeClass)) return null

  const envMap = parseEnvVideoMap()
  const directMatch =
    (safeLesson && envMap[`${safeClass}:${safeLesson}`]) ||
    envMap[safeClass]

  if (directMatch && SAFE_ID_PATTERN.test(String(directMatch))) {
    return String(directMatch)
  }

  const envKeyBase = `BUNNY_VIDEO_${safeClass.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`
  const envSpecific = safeLesson
    ? process.env[`${envKeyBase}_${safeLesson.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`]
    : null
  const envClass = envSpecific || process.env[envKeyBase]
  if (envClass && SAFE_ID_PATTERN.test(envClass.trim())) {
    return envClass.trim()
  }

  if (isDbConnected()) {
    const col = getCollection('classes')
    if (col) {
      const doc = await col.findOne({ id: safeClass })
      if (doc) {
        if (safeLesson === '__preview__') {
          const previewGuid = doc.previewVideo?.bunnyVideoId
          if (previewGuid && SAFE_ID_PATTERN.test(String(previewGuid))) {
            return String(previewGuid)
          }
          const legacyPreview = Array.isArray(doc.lessons) ? doc.lessons.find((l) => l.preview) : null
          const legacyGuid = legacyPreview?.bunnyVideoId || legacyPreview?.video?.bunnyVideoId
          if (legacyGuid && SAFE_ID_PATTERN.test(String(legacyGuid))) {
            return String(legacyGuid)
          }
          if (previewSecondsFor(doc) > 0) {
            const singleGuid = doc.video?.bunnyVideoId || doc.bunnyVideoId
            if (singleGuid && SAFE_ID_PATTERN.test(String(singleGuid))) {
              return String(singleGuid)
            }
            const firstVideo = Array.isArray(doc.lessons) ? doc.lessons.find((l) => l.bunnyVideoId || l.video?.bunnyVideoId) : null
            const firstGuid = firstVideo?.bunnyVideoId || firstVideo?.video?.bunnyVideoId
            if (firstGuid && SAFE_ID_PATTERN.test(String(firstGuid))) {
              return String(firstGuid)
            }
          }
          return null
        }
        if (safeLesson && Array.isArray(doc.lessons)) {
          // The site names lessons "lesson-1"; the admin names them "<class>-lesson-1"
          const lesson = doc.lessons.find((l) => l.id === safeLesson || l.id === `${safeClass}-${safeLesson}`)
          const lessonGuid = lesson?.bunnyVideoId || lesson?.video?.bunnyVideoId
          if (lessonGuid && SAFE_ID_PATTERN.test(String(lessonGuid))) {
            return String(lessonGuid)
          }
        }
        const mainGuid = doc.video?.bunnyVideoId || doc.bunnyVideoId
        if (mainGuid && SAFE_ID_PATTERN.test(String(mainGuid))) {
          return String(mainGuid)
        }
        const firstLessonVideo = Array.isArray(doc.lessons) ? doc.lessons.find((l) => l.bunnyVideoId || l.video?.bunnyVideoId) : null
        const fallbackGuid = firstLessonVideo?.bunnyVideoId || firstLessonVideo?.video?.bunnyVideoId
        if (fallbackGuid && SAFE_ID_PATTERN.test(String(fallbackGuid))) {
          return String(fallbackGuid)
        }
      }
    }
  }

  return null
}

/**
 * Generates a short-lived Bunny.net Stream View Token Authentication embed URL:
 * token = SHA256_HEX(TokenSecurityKey + VideoID + ExpirationTimestamp)
 */
export function signBunnyEmbedUrl(videoId, { ttlSeconds = 14400, autoplay = true } = {}) {
  const { libraryId, tokenKey } = getBunnyConfig()
  if (!libraryId || !videoId || !SAFE_ID_PATTERN.test(String(videoId))) {
    return null
  }

  const base = `https://iframe.mediadelivery.net/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}`
  const params = new URLSearchParams({
    autoplay: autoplay ? 'true' : 'false',
    responsive: 'true',
  })

  if (tokenKey) {
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds
    const token = crypto
      .createHash('sha256')
      .update(`${tokenKey}${videoId}${expires}`)
      .digest('hex')
    params.set('token', token)
    params.set('expires', String(expires))
  }

  return `${base}?${params.toString()}`
}

/**
 * Generates an optional Bunny CDN HLS playlist URL (.m3u8) with CDN token authentication if CDN hostname is set.
 */
export function signBunnyHlsUrl(videoId, { ttlSeconds = 14400 } = {}) {
  const { cdnHostname, tokenKey } = getBunnyConfig()
  if (!cdnHostname || !videoId || !SAFE_ID_PATTERN.test(String(videoId))) {
    return null
  }

  const path = `/${videoId}/playlist.m3u8`
  if (!tokenKey) {
    return `https://${cdnHostname}${path}`
  }

  const expires = Math.floor(Date.now() / 1000) + ttlSeconds
  const hashable = `${tokenKey}${path}${expires}`
  const token = crypto
    .createHash('sha256')
    .update(hashable)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')

  return `https://${cdnHostname}${path}?token=${token}&expires=${expires}`
}

/**
 * Creates a video placeholder inside Bunny Stream and issues a presigned TUS upload signature
 * so admins can upload multi-GB HD recordings straight from the browser to Bunny edge servers
 * without ever exposing BUNNY_STREAM_API_KEY.
 * Formula: SHA256(LibraryId + StreamApiKey + ExpirationTimestamp + VideoId)
 */
export async function createBunnyTusUpload({ title, collectionId = '', ttlSeconds = 86400 }) {
  const { libraryId, apiKey, uploadConfigured } = getBunnyConfig()
  if (!uploadConfigured) {
    return {
      ok: false,
      configured: false,
      status: 503,
      error: 'Bunny Stream library credentials are not configured.',
    }
  }

  const safeTitle = String(title || 'Field of Soma Lesson').trim().slice(0, 180)
  const createRes = await fetch(`https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos`, {
    method: 'POST',
    headers: {
      AccessKey: apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      title: safeTitle,
      ...(collectionId ? { collectionId: String(collectionId).trim() } : {}),
    }),
  })

  const created = await createRes.json().catch(() => ({}))
  const videoId = created?.guid || created?.id
  if (!createRes.ok || !videoId) {
    return {
      ok: false,
      configured: true,
      status: createRes.status || 502,
      error: created?.Message || created?.message || 'Unable to register video in Bunny Stream library.',
    }
  }

  const expirationTime = Math.floor(Date.now() / 1000) + ttlSeconds
  const signature = crypto
    .createHash('sha256')
    .update(`${libraryId}${apiKey}${expirationTime}${videoId}`)
    .digest('hex')

  return {
    ok: true,
    configured: true,
    endpoint: 'https://video.bunnycdn.com/tusupload',
    libraryId,
    videoId,
    signature,
    expirationTime,
    embedPreviewUrl: signBunnyEmbedUrl(videoId, { autoplay: false }),
  }
}

// Bunny Stream's numbers for where a video is in its processing
const BUNNY_STATUS = { 0: 'created', 1: 'uploaded', 2: 'processing', 3: 'transcoding', 4: 'ready', 5: 'error', 6: 'failed' }

/**
 * Lists the videos already in the Stream library, newest first, so the admin can link one
 * that was uploaded in Bunny's own dashboard to a lesson. The API key stays on the server.
 */
export async function listBunnyVideos({ search = '', page = 1 } = {}) {
  const { libraryId, apiKey, cdnHostname, uploadConfigured } = getBunnyConfig()
  if (!uploadConfigured) {
    return { ok: false, configured: false, status: 503, error: 'Bunny Stream is not set up yet.' }
  }

  const query = new URLSearchParams({
    page: String(Math.max(1, Math.min(1000, Number(page) || 1))),
    itemsPerPage: '50',
    orderBy: 'date',
  })
  const term = String(search || '').trim().slice(0, 100)
  if (term) query.set('search', term)

  const res = await fetch(`https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos?${query}`, {
    headers: { AccessKey: apiKey, Accept: 'application/json' },
  }).catch(() => null)
  const body = res ? await res.json().catch(() => ({})) : {}
  if (!res?.ok || !Array.isArray(body?.items)) {
    return { ok: false, configured: true, status: 502, error: 'Bunny did not send the video list. Please try again.' }
  }

  const videos = body.items
    .filter((item) => item?.guid && SAFE_ID_PATTERN.test(String(item.guid)))
    .map((item) => ({
      videoId: String(item.guid),
      title: String(item.title || 'Untitled video').slice(0, 180),
      duration: Number(item.length) || 0,
      width: Number(item.width) || 0,
      height: Number(item.height) || 0,
      size: Number(item.storageSize) || 0,
      uploadedAt: item.dateUploaded || '',
      status: BUNNY_STATUS[item.status] || 'processing',
      thumbnailUrl:
        cdnHostname && item.thumbnailFileName
          ? `https://${cdnHostname}/${encodeURIComponent(item.guid)}/${encodeURIComponent(item.thumbnailFileName)}`
          : '',
      embedPreviewUrl: signBunnyEmbedUrl(String(item.guid), { autoplay: false }),
    }))

  return {
    ok: true,
    configured: true,
    libraryId,
    videos,
    total: Number(body.totalItems) || videos.length,
    page: Number(body.currentPage) || 1,
    perPage: Number(body.itemsPerPage) || 50,
  }
}
