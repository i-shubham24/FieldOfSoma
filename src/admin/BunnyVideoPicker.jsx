import { useEffect, useMemo, useState } from 'react'
import { FilmSlateIcon } from '@phosphor-icons/react/dist/csr/FilmSlate'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { useOptionalAdminData } from './store'
import { button, field, Modal } from './ui'
import { formatBytes, formatDate, formatDuration, newId } from './util'

const STATUS_NOTE = {
  ready: '',
  created: 'Upload not finished in Bunny',
  uploaded: 'Bunny is still processing it',
  processing: 'Bunny is still processing it',
  transcoding: 'Bunny is still processing it',
  error: 'Bunny could not process this video',
  failed: 'The upload to Bunny failed',
}
const UNUSABLE = new Set(['created', 'error', 'failed'])

// The lesson record the admin keeps, the same shape as an upload made from the admin
export function lessonVideoFromBunny(item, libraryId) {
  return {
    id: newId('vid_'),
    provider: 'bunny',
    bunnyVideoId: item.videoId,
    bunnyLibraryId: libraryId,
    embedPreviewUrl: item.embedPreviewUrl || '',
    thumbnailUrl: item.thumbnailUrl || '',
    name: item.title,
    size: item.size,
    duration: item.duration,
    width: item.width,
    height: item.height,
    hasPoster: false,
    linkedFromBunny: true,
    uploadedAt: Date.parse(item.uploadedAt) || Date.now(),
  }
}

function Thumbnail({ src }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    return <img src={src} alt="" onError={() => setBroken(true)} className="h-12 w-20 shrink-0 rounded-[2px] bg-soma-ink object-cover" />
  }
  return (
    <span aria-hidden="true" className="flex h-12 w-20 shrink-0 items-center justify-center rounded-[2px] bg-[#E6DED1] text-soma-clay-deep">
      <FilmSlateIcon size={20} weight="light" />
    </span>
  )
}

// Lists the videos in the Bunny library so one can be linked to a lesson without uploading it again
export default function BunnyVideoPicker({ lessonName, onPick, onClose }) {
  const admin = useOptionalAdminData()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [state, setState] = useState({ loading: true, error: '', videos: [], libraryId: '', total: 0, perPage: 50 })

  // Where each Bunny video is already used, so the same one is not linked twice by mistake
  const usedIn = useMemo(() => {
    const map = new Map()
    for (const course of admin?.data?.classes ?? []) {
      const mainId = course.video?.bunnyVideoId
      if (mainId && !map.has(mainId)) map.set(mainId, course.title || 'Untitled class')
      const previewId = course.previewVideo?.bunnyVideoId
      if (previewId && !map.has(previewId)) map.set(previewId, `${course.title || 'Untitled class'} (preview)`)
      for (const lesson of course.lessons ?? []) {
        const id = lesson.video?.bunnyVideoId
        if (id && !map.has(id)) map.set(id, `${course.title || 'Untitled class'}: ${lesson.title || 'untitled chapter'}`)
      }
    }
    return map
  }, [admin?.data?.classes])

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    let cancelled = false
    setState((current) => ({ ...current, loading: true, error: '' }))
    const params = new URLSearchParams({ page: String(page) })
    if (query) params.set('search', query)
    fetch(`/api/admin/videos/bunny?${params}`, { credentials: 'same-origin' })
      .then((res) => res.json().catch(() => ({})))
      .then((data) => {
        if (cancelled) return
        if (!data?.ok) {
          setState((current) => ({ ...current, loading: false, error: data?.error || 'Could not reach Bunny. Please try again.' }))
          return
        }
        setState({ loading: false, error: '', videos: data.videos, libraryId: data.libraryId, total: data.total, perPage: data.perPage })
      })
      .catch(() => {
        if (!cancelled) setState((current) => ({ ...current, loading: false, error: 'Could not reach Bunny. Please try again.' }))
      })
    return () => {
      cancelled = true
    }
  }, [query, page])

  const pages = Math.max(1, Math.ceil(state.total / state.perPage))

  return (
    <Modal title="Choose a video from Bunny" onClose={onClose} wide>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-[0.875rem] leading-relaxed text-[#3D362F]">
          Videos already in your Bunny library, newest first. Choose one to use it for <span className="font-medium">{lessonName}</span>.
        </p>
        <label className="relative block">
          <span className="sr-only">Search videos by title</span>
          <MagnifyingGlassIcon size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-soma-clay-deep" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by title"
            className={`${field} h-11 w-full pl-9`}
          />
        </label>

        {state.error ? (
          <p role="alert" className="text-[0.875rem] font-medium text-[#8E3519]">
            {state.error}
          </p>
        ) : state.loading && !state.videos.length ? (
          <p className="text-[0.875rem] text-soma-clay-deep">Loading videos from Bunny…</p>
        ) : !state.videos.length ? (
          <p className="text-[0.875rem] text-soma-clay-deep">{query ? 'No video has that title.' : 'The Bunny library has no videos yet.'}</p>
        ) : (
          <ul className={`flex max-h-[55vh] flex-col gap-2 overflow-y-auto ${state.loading ? 'opacity-60' : ''}`} data-lenis-prevent>
            {state.videos.map((item) => {
              const note = STATUS_NOTE[item.status] ?? ''
              const unusable = UNUSABLE.has(item.status)
              const used = usedIn.get(item.videoId)
              return (
                <li key={item.videoId} className="flex flex-col gap-3 rounded-[2px] border border-[#E4DCCF] bg-white/60 p-2.5 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Thumbnail src={item.thumbnailUrl} />
                    <div className="min-w-0">
                      <p className="truncate text-[0.875rem] font-medium">{item.title}</p>
                      <p className="text-[0.75rem] text-soma-clay-deep tabular-nums">
                        {[
                          formatDuration(item.duration),
                          item.size ? formatBytes(item.size) : '',
                          item.height ? `${item.height}p` : '',
                          item.uploadedAt ? `added ${formatDate(item.uploadedAt.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}` : '',
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                      {note ? <p className={`text-[0.75rem] font-medium ${unusable ? 'text-[#8E3519]' : 'text-[#8A5A14]'}`}>{note}</p> : null}
                      {used ? <p className="text-[0.75rem] text-soma-moss">Already used in {used}</p> : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={unusable}
                    onClick={() => onPick(lessonVideoFromBunny(item, state.libraryId))}
                    className={`${button.primary} min-h-9 shrink-0 px-3 text-[0.8125rem] disabled:cursor-not-allowed disabled:opacity-50`}
                    aria-label={`Use ${item.title} for ${lessonName}`}
                  >
                    Use this video
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {pages > 1 ? (
          <div className="flex items-center justify-between gap-3 text-[0.8125rem]">
            <button type="button" disabled={page <= 1 || state.loading} onClick={() => setPage((p) => p - 1)} className={`${button.outline} min-h-9 px-3 disabled:opacity-50`}>
              Newer
            </button>
            <span className="tabular-nums text-soma-clay-deep">
              Page {page} of {pages}
            </span>
            <button type="button" disabled={page >= pages || state.loading} onClick={() => setPage((p) => p + 1)} className={`${button.outline} min-h-9 px-3 disabled:opacity-50`}>
              Older
            </button>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
