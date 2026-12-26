// Photos Kirti uploads in the admin are stored in a Bunny.net Storage zone and served
// from its CDN, so they can appear on the public site. Set:
//   BUNNY_STORAGE_ZONE      the storage zone name
//   BUNNY_STORAGE_KEY       the zone's password (FTP & API access)
//   BUNNY_STORAGE_HOST      optional region host, e.g. sg.storage.bunnycdn.com (default storage.bunnycdn.com)
//   BUNNY_STORAGE_CDN_HOST  the pull zone host linked to it, e.g. fieldofsoma-media.b-cdn.net
import crypto from 'node:crypto'

const MAX_BYTES = 8 * 1024 * 1024

export const bunnyStorageConfigured = () =>
  Boolean(process.env.BUNNY_STORAGE_ZONE && process.env.BUNNY_STORAGE_KEY && process.env.BUNNY_STORAGE_CDN_HOST)

// Reads the first bytes to know what the file really is, whatever its name says
export function sniffImage(buffer) {
  if (!buffer || buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg'
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp'
  return null
}

export async function storePhoto(buffer) {
  if (!bunnyStorageConfigured()) return { ok: false, status: 503, error: 'Photo storage is not set up yet.' }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return { ok: false, status: 400, error: 'No photo was sent.' }
  if (buffer.length > MAX_BYTES) return { ok: false, status: 413, error: 'This photo is too large.' }
  const ext = sniffImage(buffer)
  if (!ext) return { ok: false, status: 415, error: 'This file is not a JPG, PNG or WebP photo.' }

  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${ext}`
  const host = process.env.BUNNY_STORAGE_HOST || 'storage.bunnycdn.com'
  const zone = encodeURIComponent(process.env.BUNNY_STORAGE_ZONE)
  const response = await fetch(`https://${host}/${zone}/photos/${name}`, {
    method: 'PUT',
    headers: { AccessKey: process.env.BUNNY_STORAGE_KEY, 'Content-Type': 'application/octet-stream' },
    body: buffer,
  })
  if (!response.ok) return { ok: false, status: 502, error: 'The photo could not be saved to storage.' }

  const cdn = process.env.BUNNY_STORAGE_CDN_HOST.replace(/^https?:\/\//, '').replace(/\/$/, '')
  return { ok: true, src: `https://${cdn}/photos/${name}`, path: `photos/${name}`, bytes: buffer.length }
}

const MAX_AUDIO_BYTES = 15 * 1024 * 1024

export function sniffAudio(buffer) {
  if (!buffer || buffer.length < 12) return null
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') return 'mp3'
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return 'mp3'
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WAVE') return 'wav'
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'm4a'
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') return 'ogg'
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'webm'
  return null
}

export async function storeAudio(buffer) {
  if (!bunnyStorageConfigured()) return { ok: false, status: 503, error: 'Media storage is not set up yet. Add BUNNY_STORAGE_* keys or paste an audio URL.' }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return { ok: false, status: 400, error: 'No audio file was sent.' }
  if (buffer.length > MAX_AUDIO_BYTES) return { ok: false, status: 413, error: 'This audio file is too large (15 MB max).' }
  const ext = sniffAudio(buffer)
  if (!ext) return { ok: false, status: 415, error: 'This file is not an MP3, WAV, M4A, OGG or WebM audio file.' }

  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${ext}`
  const host = process.env.BUNNY_STORAGE_HOST || 'storage.bunnycdn.com'
  const zone = encodeURIComponent(process.env.BUNNY_STORAGE_ZONE)
  const response = await fetch(`https://${host}/${zone}/audio/${name}`, {
    method: 'PUT',
    headers: { AccessKey: process.env.BUNNY_STORAGE_KEY, 'Content-Type': 'application/octet-stream' },
    body: buffer,
  })
  if (!response.ok) return { ok: false, status: 502, error: 'The audio file could not be saved to storage.' }

  const cdn = process.env.BUNNY_STORAGE_CDN_HOST.replace(/^https?:\/\//, '').replace(/\/$/, '')
  return { ok: true, src: `https://${cdn}/audio/${name}`, path: `audio/${name}`, bytes: buffer.length }
}

const IMAGE_FILE = /\.(webp|jpe?g|png|avif|gif)$/i

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function listStorageFolder({ host, zone, key, prefix }) {
  const path = prefix ? `${encodeURIComponent(zone)}/${prefix.replace(/^\/+|\/+$/g, '')}/` : `${encodeURIComponent(zone)}/`
  const res = await fetch(`https://${host}/${path}`, {
    headers: { AccessKey: key, Accept: 'application/json' },
  }).catch(() => null)
  if (!res?.ok) return { ok: false, status: res?.status || 502, items: [] }
  const items = await res.json().catch(() => null)
  return { ok: true, status: 200, items: Array.isArray(items) ? items : [] }
}

/**
 * Lists images already stored in the Bunny Storage zone (both root and /photos/),
 * newest first, so the admin can pick photos uploaded via Bunny dashboard or earlier builds.
 */
export async function listBunnyPhotos() {
  if (!bunnyStorageConfigured()) {
    return { ok: false, configured: false, status: 503, error: 'Photo storage is not set up yet.' }
  }

  const host = process.env.BUNNY_STORAGE_HOST || 'storage.bunnycdn.com'
  const zone = process.env.BUNNY_STORAGE_ZONE.trim()
  const key = process.env.BUNNY_STORAGE_KEY
  const cdn = process.env.BUNNY_STORAGE_CDN_HOST.replace(/^https?:\/\//, '').replace(/\/$/, '')

  const [photosFolder, rootFolder] = await Promise.all([
    listStorageFolder({ host, zone, key, prefix: 'photos' }),
    listStorageFolder({ host, zone, key, prefix: '' }),
  ])

  if (!photosFolder.ok && !rootFolder.ok) {
    return { ok: false, configured: true, status: 502, error: 'Could not read your Bunny storage folder. Please try again.' }
  }

  const zonePrefix = new RegExp(`^/${escapeRegex(zone)}/?`)
  const seenSrc = new Set()
  const listed = []

  for (const entry of [...photosFolder.items, ...rootFolder.items]) {
    if (!entry || entry.IsDirectory) continue
    const fileName = String(entry.ObjectName || '').trim()
    if (!fileName || !IMAGE_FILE.test(fileName)) continue

    const rawDir = String(entry.Path || '').replace(zonePrefix, '').replace(/^\/+|\/+$/g, '')
    const dirSegments = rawDir
      ? rawDir
          .split('/')
          .filter(Boolean)
          .map((seg) => encodeURIComponent(seg))
      : []
    const relativePath = [...dirSegments, encodeURIComponent(fileName)].join('/')
    const src = `https://${cdn}/${relativePath}`
    if (seenSrc.has(src)) continue
    seenSrc.add(src)

    const stamp = Date.parse(entry.LastChanged || entry.DateCreated || '') || 0
    listed.push({
      id: `bunny_${crypto.createHash('sha1').update(relativePath).digest('hex').slice(0, 12)}`,
      source: 'upload',
      name: fileName.replace(/\.[^.]+$/, ''),
      src,
      alt: '',
      size: Number(entry.Length) || 0,
      addedAt: stamp,
      storagePath: rawDir ? `${rawDir}/${fileName}` : fileName,
    })
  }

  listed.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
  return { ok: true, configured: true, photos: listed }
}
