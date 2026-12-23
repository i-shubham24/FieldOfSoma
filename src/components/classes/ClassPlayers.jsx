import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { getAccessTokenForClass, getOrders } from '../../lib/purchases'
import useDialog from '../../lib/useDialog'

// Turns a Bunny Stream, YouTube, Vimeo or direct video link into something the page can play.
// Handles the shapes people copy from the address bar or a share button: mediadelivery.net/embed,
// youtu.be/ID?si=..., watch?si=...&v=ID, /shorts/, /live/, and private Vimeo links that carry a hash.
function embedFor(url) {
  if (!url) return null
  let link
  try {
    link = new URL(url)
  } catch {
    return { type: 'video', src: url }
  }
  const host = link.hostname.replace(/^(www|m)\./, '')

  if (host === 'iframe.mediadelivery.net' || host === 'player.mediadelivery.net') {
    return { type: 'iframe', src: url, provider: 'bunny' }
  }

  if (host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    const id =
      host === 'youtu.be'
        ? link.pathname.slice(1, 12)
        : link.searchParams.get('v') || link.pathname.match(/\/(?:embed|shorts|live|v)\/([\w-]{11})/)?.[1]
    if (id && /^[\w-]{11}$/.test(id)) return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}?rel=0`, provider: 'youtube' }
  }

  if (host.endsWith('vimeo.com')) {
    const match = link.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([\da-f]+))?/)
    if (match) {
      const hash = match[2] || link.searchParams.get('h')
      return { type: 'iframe', src: `https://player.vimeo.com/video/${match[1]}${hash ? `?h=${hash}` : ''}`, provider: 'vimeo' }
    }
  }

  return { type: 'video', src: url }
}

function Player({ url, course, waiting }) {
  const media = embedFor(url)

  if (media?.type === 'iframe') {
    return (
      <iframe
        src={media.src}
        title={course.title}
        allow="accelerometer; gyroscope; autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        className="absolute inset-0 h-full w-full border-0"
      />
    )
  }
  if (media?.type === 'video') {
    // eslint-disable-next-line jsx-a11y/media-has-caption
    return <video src={media.src} controls playsInline className="absolute inset-0 h-full w-full bg-black" />
  }

  // No link yet: say so plainly instead of showing a player that does nothing.
  return (
    <>
      <img
        src={course.image.src}
        alt=""
        className="absolute inset-0 h-full w-full object-cover opacity-40 blur-xs"
      />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center border border-white/40 bg-white/10 backdrop-blur-md">
          <PlayIcon size={28} weight="fill" className="text-white" aria-hidden="true" />
        </div>
        <p className="mt-5 font-display text-2xl text-white">The video is on its way</p>
        <p className="mt-2 max-w-[40ch] text-sm leading-relaxed font-light text-white/80">{waiting}</p>
      </div>
    </>
  )
}

function Shell({ label, onClose, children, className = '' }) {
  const ref = useRef(null)
  useDialog(ref, onClose)

  return (
    <motion.div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      data-lenis-prevent
      className={`fixed inset-0 z-[55] flex h-dvh flex-col overflow-y-auto overscroll-contain text-soma-paper outline-none ${className}`}
    >
      {children}
    </motion.div>
  )
}

const closeButton =
  'flex min-h-11 shrink-0 cursor-pointer items-center text-xs font-medium tracking-wider text-white/70 uppercase hover:text-white'

// The free preview: dedicated preview clip ('__preview__'), legacy preview lesson, or static sample URL.
export function VideoPreviewModal({ course, lesson, onClose }) {
  const first = lesson || course.curriculum?.find((l) => l.previewable) || course.curriculum?.[0]
  const requestId = lesson?.id || (course.hasPreview ? '__preview__' : '') || (first?.previewable ? first.id : '')
  const [url, setUrl] = useState(course.previewUrl || '')

  useEffect(() => {
    if (course.previewUrl || !requestId) return undefined
    let cancelled = false
    fetch('/api/videos/stream-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: course.id, lessonId: requestId }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok && data?.streamUrl) setUrl(data.streamUrl)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [course.id, course.previewUrl, requestId])

  return (
    <Shell label={`${course.title}, free preview`} onClose={onClose} className="bg-black">
      <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-2 sm:px-6">
        <p className="truncate font-display text-sm italic">{course.title}: free preview</p>
        <button type="button" onClick={onClose} className={closeButton}>
          Close
        </button>
      </header>

      <div className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="relative aspect-video w-full max-w-5xl overflow-hidden border border-white/10 bg-black">
          <Player
            url={url}
            course={course}
            waiting="Kirti is recording this class. The free preview will appear here soon."
          />
        </div>
      </div>

      {course.previewLength || first ? (
        <footer className="border-t border-white/10 px-5 py-4 text-sm text-white/70 sm:px-6">
          {course.previewLength ? `Free preview (${course.previewLength})` : first?.title}
        </footer>
      ) : null}
    </Shell>
  )
}

function buildTimeline(course) {
  if (course.timeline?.length) return course.timeline
  let seconds = 0
  return (course.curriculum ?? []).map((lesson) => {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    const timestamp = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    const parsed = String(lesson.duration ?? '').split(':').map(Number).reduce((t, p) => t * 60 + (Number.isFinite(p) ? p : 0), 0)
    seconds += parsed
    return { id: lesson.id, timestamp, title: lesson.title, description: lesson.summary || '' }
  })
}

export function FullVideoPlayerModal({ course, onClose }) {
  const lessons = course.curriculum ?? []
  const timeline = buildTimeline(course)
  const isLegacyMulti = !course.timeline?.length && lessons.length > 1
  const [active, setActive] = useState(0)
  const current = isLegacyMulti ? lessons[active] : null
  const fallbackUrl = current?.videoUrl || course.videoUrl || ''
  const [streamUrl, setStreamUrl] = useState(fallbackUrl)
  const [loadingStream, setLoadingStream] = useState(true)

  useEffect(() => {
    let cancelled = false
    const staticFallback = current?.videoUrl || course.videoUrl || ''
    const accessToken = getAccessTokenForClass(course.id)
    const matchingOrder = getOrders().find(
      (order) => Array.isArray(order.classIds) && order.classIds.includes(course.id),
    )

    if (!accessToken && !matchingOrder) {
      setStreamUrl(staticFallback)
      setLoadingStream(false)
      return undefined
    }

    setLoadingStream(true)
    fetch('/api/videos/stream-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        classId: course.id,
        lessonId: current?.id || '',
        accessToken,
        orderId: matchingOrder?.id || '',
        email: matchingOrder?.email || '',
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return
        if (data?.ok && data?.streamUrl) {
          setStreamUrl(data.streamUrl)
        } else {
          setStreamUrl(staticFallback)
        }
      })
      .catch(() => {
        if (!cancelled) setStreamUrl(staticFallback)
      })
      .finally(() => {
        if (!cancelled) setLoadingStream(false)
      })

    return () => {
      cancelled = true
    }
  }, [course.id, course.videoUrl, current?.id, current?.videoUrl])

  return (
    <Shell label={`${course.title}, full class`} onClose={onClose} className="bg-stone-950">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-black/90 px-4 py-2 backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/classes?tab=my-videos" onClick={onClose} className={`${closeButton} gap-1.5`}>
            <ArrowLeftIcon size={14} aria-hidden="true" />
            <span>My Videos</span>
          </Link>
          <span className="text-white/20" aria-hidden="true">
            |
          </span>
          <span className="truncate font-display text-sm italic">{course.title}</span>
        </div>
        <button type="button" onClick={onClose} className={closeButton}>
          Close
        </button>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid items-start gap-8 lg:grid-cols-12">
          <div className={timeline.length > 0 ? 'space-y-4 lg:col-span-8' : 'mx-auto w-full max-w-5xl space-y-4 lg:col-span-12'}>
            <div className="relative aspect-video w-full overflow-hidden border border-white/10 bg-black">
              {loadingStream ? (
                <div className="flex h-full items-center justify-center text-sm font-light text-white/75">
                  Preparing your class stream...
                </div>
              ) : (
                <Player
                  url={streamUrl}
                  course={course}
                  waiting="You own this class. Kirti is finishing the recording, and it will play here as soon as it is uploaded."
                />
              )}
            </div>
            {current ? (
              <div className="space-y-2 border border-white/10 bg-white/5 p-6">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-2xl text-white">{current.title}</h3>
                  <span className="shrink-0 text-xs text-white/60 tabular-nums">{current.duration}</span>
                </div>
                {current.summary ? <p className="text-sm leading-relaxed font-light text-white/80">{current.summary}</p> : null}
              </div>
            ) : null}
          </div>

          {timeline.length > 0 ? (
            <div className="border border-white/10 bg-white/5 p-5 sm:p-6 lg:col-span-4">
              <h4 className="border-b border-white/10 pb-3 font-display text-lg text-white">
                Class timeline
              </h4>
              <ol className="mt-4 divide-y divide-white/10">
                {timeline.map((item, index) => (
                  <li key={item.id || index} className="py-3 first:pt-1 last:pb-1">
                    {isLegacyMulti ? (
                      <button
                        type="button"
                        aria-current={active === index ? 'true' : undefined}
                        onClick={() => setActive(index)}
                        className={`flex w-full cursor-pointer items-start gap-3 px-2 py-1.5 text-left transition-colors ${
                          active === index ? 'bg-white/10 text-white' : 'text-white/75 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0 text-xs text-white/60 tabular-nums">{item.timestamp}</span>
                        <span className="text-sm leading-snug">{item.title}</span>
                      </button>
                    ) : (
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 shrink-0 text-xs text-white/60 tabular-nums">{item.timestamp || '00:00'}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-snug text-white">{item.title}</p>
                          {item.description ? (
                            <p className="mt-1 text-xs leading-relaxed font-light text-white/65">{item.description}</p>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      </main>
    </Shell>
  )
}
