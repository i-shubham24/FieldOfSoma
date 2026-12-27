import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { useCart } from '../../lib/cart'
import { getAccessTokenForClass, getOrders } from '../../lib/purchases'
import useDialog from '../../lib/useDialog'

const PLAYERJS_SRC = 'https://assets.mediadelivery.net/playerjs/player-0.1.0.min.js'
let playerJsPromise = null

function loadPlayerJs() {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if (window.playerjs?.Player) return Promise.resolve(window.playerjs)
  playerJsPromise ??= new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = PLAYERJS_SRC
    script.async = true
    script.onload = () => resolve(window.playerjs || null)
    script.onerror = () => {
      playerJsPromise = null
      resolve(null)
    }
    document.head.appendChild(script)
  })
  return playerJsPromise
}

function parseTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.floor(value))
  const text = String(value ?? '').trim()
  if (!text) return 0
  const minMatch = text.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)$/i)
  if (minMatch) return Math.round(Number(minMatch[1]) * 60)
  const secMatch = text.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)$/i)
  if (secMatch) return Math.round(Number(secMatch[1]))
  if (/^\d+(?::\d+)+$/.test(text)) {
    return text.split(':').map(Number).reduce((total, part) => total * 60 + (Number.isFinite(part) ? part : 0), 0)
  }
  return 0
}

function formatClock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

// Turns a Bunny Stream, YouTube, Vimeo or direct video link into something the page can play.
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

const coverSrc = (course) => (course?.landscapeImage || course?.image)?.src || ''

function StreamLoading({ course, message = 'Loading player...' }) {
  return (
    <>
      <img src={coverSrc(course)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30 blur-xs" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
        <span
          aria-hidden="true"
          className="h-8 w-8 animate-spin border-2 border-white/25 border-t-white"
        />
        <p className="text-xs font-medium tracking-wider text-white/80 uppercase">{message}</p>
      </div>
    </>
  )
}

function Player({ url, course, waiting, maxSeconds = 0, onTimeUpdate, onLimitReached, onReadyPlayer }) {
  const media = embedFor(url)
  const iframeId = useId().replace(/:/g, '_')
  const iframeRef = useRef(null)
  const callbacksRef = useRef({ onTimeUpdate, onLimitReached, onReadyPlayer })
  callbacksRef.current = { onTimeUpdate, onLimitReached, onReadyPlayer }
  const limitTriggeredRef = useRef(false)

  useEffect(() => {
    limitTriggeredRef.current = false
  }, [url, maxSeconds])

  useEffect(() => {
    if (media?.provider !== 'bunny' || !media?.src) return undefined
    let disposed = false
    let playerInstance = null

    const postCmd = (method, value) => {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ context: 'player.js', version: '0.0.11', method, ...(value !== undefined ? { value } : {}) }),
          '*',
        )
      } catch {
        // ignore cross-window errors
      }
    }

    const handleProgress = (sec, controller) => {
      if (disposed || !Number.isFinite(sec)) return
      callbacksRef.current.onTimeUpdate?.(sec)
      if (maxSeconds > 0 && sec >= maxSeconds && !limitTriggeredRef.current) {
        limitTriggeredRef.current = true
        try {
          controller?.pause?.()
        } catch {
          // ignore
        }
        try {
          controller?.setCurrentTime?.(maxSeconds)
        } catch {
          // ignore
        }
        postCmd('pause')
        postCmd('setCurrentTime', maxSeconds)
        callbacksRef.current.onLimitReached?.()
      }
    }

    // Native Player.js postMessage fallback works even if external scripts are blocked
    const onMessage = (event) => {
      if (disposed || !String(event.origin || '').includes('mediadelivery.net')) return
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) return
      let msg
      try {
        msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
      } catch {
        return
      }
      if (!msg || msg.context !== 'player.js') return
      if (msg.event === 'ready') {
        postCmd('addEventListener', 'timeupdate')
        callbacksRef.current.onReadyPlayer?.({
          setCurrentTime: (s) => postCmd('setCurrentTime', s),
          pause: () => postCmd('pause'),
        })
      } else if (msg.event === 'timeupdate') {
        handleProgress(Number(msg.value?.seconds ?? msg.value ?? 0))
      }
    }
    window.addEventListener('message', onMessage)

    loadPlayerJs().then((playerjs) => {
      if (disposed || !playerjs?.Player || !iframeRef.current) return
      try {
        playerInstance = new playerjs.Player(iframeRef.current)
        playerInstance.on('ready', () => {
          if (disposed) return
          callbacksRef.current.onReadyPlayer?.(playerInstance)
        })
        playerInstance.on('timeupdate', (data) => {
          handleProgress(Number(data?.seconds ?? 0), playerInstance)
        })
      } catch {
        // postMessage listener above remains active as fallback
      }
    })

    return () => {
      disposed = true
      window.removeEventListener('message', onMessage)
      callbacksRef.current.onReadyPlayer?.(null)
      try {
        playerInstance?.off?.('timeupdate')
        playerInstance?.off?.('ready')
      } catch {
        // ignore
      }
    }
  }, [media?.provider, media?.src, maxSeconds])

  if (media?.type === 'iframe') {
    return (
      <iframe
        id={iframeId}
        ref={iframeRef}
        src={media.src}
        title={course.title}
        allow="accelerometer; gyroscope; autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        className="absolute inset-0 h-full w-full border-0"
      />
    )
  }
  if (media?.type === 'video') {
    return (
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video
        src={media.src}
        controls
        playsInline
        onTimeUpdate={(event) => {
          const video = event.currentTarget
          const sec = Number(video.currentTime || 0)
          callbacksRef.current.onTimeUpdate?.(sec)
          if (maxSeconds > 0 && sec >= maxSeconds && !limitTriggeredRef.current) {
            limitTriggeredRef.current = true
            video.pause()
            video.currentTime = maxSeconds
            callbacksRef.current.onLimitReached?.()
          }
        }}
        className="absolute inset-0 h-full w-full bg-black"
      />
    )
  }

  // No link yet: say so plainly only once loading has finished.
  return (
    <>
      <img
        src={coverSrc(course)}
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
      className={`fixed inset-0 z-[55] flex h-dvh max-h-dvh flex-col overflow-hidden overscroll-contain text-soma-paper outline-none ${className}`}
    >
      {children}
    </motion.div>
  )
}

const closeButton =
  'flex min-h-10 shrink-0 cursor-pointer items-center text-xs font-medium tracking-wider text-white/75 uppercase hover:text-white'

// The free preview: fetches one signed Bunny stream and pauses at the admin-configured timer.
export function VideoPreviewModal({ course, lesson, onClose }) {
  const navigate = useNavigate()
  const cart = useCart()
  const first = lesson || course.curriculum?.find((l) => l.previewable) || course.curriculum?.[0]
  const requestId = lesson?.id || (course.hasPreview ? '__preview__' : '') || (first?.previewable ? first.id : '')

  const [url, setUrl] = useState(course.previewUrl || '')
  const [loading, setLoading] = useState(() => !course.previewUrl && Boolean(requestId))
  const [serverSeconds, setServerSeconds] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [previewEnded, setPreviewEnded] = useState(false)
  const [replayKey, setReplayKey] = useState(0)

  const limitSeconds = Number(serverSeconds || course.previewSeconds || parseTimestamp(course.previewLength) || 0)

  useEffect(() => {
    if (course.previewUrl || !requestId) {
      setLoading(false)
      return undefined
    }
    let cancelled = false
    setLoading(true)
    fetch('/api/videos/stream-url', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: course.id, lessonId: requestId }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return
        if (data?.ok && data?.streamUrl) setUrl(data.streamUrl)
        if (Number(data?.previewSeconds) > 0) setServerSeconds(Number(data.previewSeconds))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [course.id, course.previewUrl, requestId])

  const buyClass = () => {
    cart.add(course.id)
    onClose()
    navigate('/checkout')
  }

  const replayPreview = () => {
    setElapsed(0)
    setPreviewEnded(false)
    setReplayKey((k) => k + 1)
  }

  return (
    <Shell label={`${course.title}, free preview`} onClose={onClose} className="bg-black">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 px-4 py-1.5 sm:px-6">
        <p className="truncate font-display text-sm italic">{course.title}: free preview</p>
        <button type="button" onClick={onClose} className={closeButton}>
          Close
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-hidden p-3 sm:p-5">
        <div style={{ containerType: 'size' }} className="flex h-full w-full items-center justify-center">
          <div
            style={{ width: 'min(100cqw, 1024px, calc(100cqh * 16 / 9))' }}
            className="relative aspect-video max-h-full overflow-hidden border border-white/10 bg-black"
          >
            {loading ? (
              <StreamLoading course={course} message="Loading preview..." />
            ) : previewEnded ? (
              <>
                <img src={coverSrc(course)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25 blur-sm" />
                <div className="relative z-10 flex h-full flex-col items-center justify-center bg-black/70 px-6 py-6 text-center backdrop-blur-xs">
                  <div className="flex h-12 w-12 items-center justify-center border border-white/30 bg-white/10">
                    <LockSimpleIcon size={22} className="text-white" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-[0.75rem] font-medium tracking-[0.16em] text-white/70 uppercase">
                    {limitSeconds > 0 ? `${formatClock(limitSeconds)} free preview ended` : 'Preview ended'}
                  </p>
                  <h3 className="mt-2 font-display text-[clamp(1.375rem,3vw,2rem)] leading-tight text-white">
                    Continue the full class
                  </h3>
                  <p className="mt-2 max-w-[44ch] text-xs leading-relaxed font-light text-white/80 sm:text-sm">
                    Purchase <span className="font-normal text-white">{course.title}</span> to unlock the full{' '}
                    {course.duration ? `${course.duration} ` : ''}recording and keep it in My Videos.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={buyClass}
                      className="cursor-pointer bg-soma-moss px-6 py-3 text-xs font-medium tracking-wider text-soma-paper uppercase transition-colors hover:bg-soma-moss-light sm:text-sm sm:normal-case sm:tracking-normal"
                    >
                      Buy full class ({course.price})
                    </button>
                    <button
                      type="button"
                      onClick={replayPreview}
                      className="inline-flex cursor-pointer items-center gap-1.5 border border-white/30 px-4 py-3 text-xs font-medium text-white/85 transition-colors hover:border-white hover:text-white"
                    >
                      <ArrowCounterClockwiseIcon size={14} aria-hidden="true" />
                      <span>Watch preview again</span>
                    </button>
                  </div>
                </div>
              </>
            ) : !course.hasPreview && !course.previewUrl ? (
              <>
                <img src={coverSrc(course)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30 blur-xs" />
                <div className="relative z-10 flex h-full flex-col items-center justify-center bg-black/65 px-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center border border-white/30 bg-white/10">
                    <LockSimpleIcon size={22} className="text-white" aria-hidden="true" />
                  </div>
                  <p className="mt-4 font-display text-2xl text-white">Full recording on purchase</p>
                  <p className="mt-2 max-w-[40ch] text-sm leading-relaxed font-light text-white/80">
                    Sign in and purchase this class to stream the full recording in My Videos.
                  </p>
                  <button
                    type="button"
                    onClick={buyClass}
                    className="mt-5 cursor-pointer bg-soma-moss px-6 py-3 text-sm font-medium text-soma-paper transition-colors hover:bg-soma-moss-light"
                  >
                    Buy class ({course.price})
                  </button>
                </div>
              </>
            ) : (
              <Player
                key={replayKey}
                url={url}
                course={course}
                maxSeconds={limitSeconds}
                onTimeUpdate={(sec) => setElapsed(sec)}
                onLimitReached={() => setPreviewEnded(true)}
                waiting="Kirti is finishing the recording for this class. Check back shortly."
              />
            )}
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-white/10 px-4 py-2 text-xs text-white/75 sm:px-6">
        <span className="tabular-nums">
          {limitSeconds > 0
            ? `Free preview: ${formatClock(Math.min(limitSeconds, elapsed))} / ${formatClock(limitSeconds)}`
            : course.previewLength
              ? `Free preview (${course.previewLength})`
              : 'Free preview'}
        </span>
        <button
          type="button"
          onClick={buyClass}
          className="cursor-pointer font-medium text-white underline-offset-4 hover:underline"
        >
          Buy full class ({course.price}) &rarr;
        </button>
      </footer>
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
    const parsed = parseTimestamp(lesson.duration)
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
  const playerRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    const staticFallback = current?.videoUrl || course.videoUrl || ''
    const accessToken = getAccessTokenForClass(course.id)
    const matchingOrder = getOrders().find(
      (order) => Array.isArray(order.classIds) && order.classIds.includes(course.id),
    )

    setLoadingStream(true)
    fetch('/api/videos/stream-url', {
      method: 'POST',
      credentials: 'same-origin',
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

  const seekToTimestamp = (timestamp) => {
    const secs = parseTimestamp(timestamp)
    try {
      playerRef.current?.setCurrentTime?.(secs)
    } catch {
      // ignore if player not ready
    }
  }

  return (
    <Shell label={`${course.title}, full class`} onClose={onClose} className="bg-stone-950">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black/90 px-4 py-1.5 backdrop-blur-md sm:px-6">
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

      <main className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col overflow-y-auto px-4 py-3 sm:px-6 sm:py-4 lg:overflow-hidden lg:px-8">
        <div className="flex min-h-0 flex-1 flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6">
          <div className={timeline.length > 0 ? 'flex min-h-0 flex-col gap-3 lg:col-span-8' : 'flex min-h-0 flex-1 flex-col gap-3 lg:col-span-12'}>
            <div className="min-h-[220px] flex-1">
              <div style={{ containerType: 'size' }} className="flex h-full w-full items-center justify-center">
                <div
                  style={{ width: `min(100cqw, ${timeline.length > 0 ? '100cqw' : '1120px'}, calc(100cqh * 16 / 9))` }}
                  className="relative aspect-video max-h-full overflow-hidden border border-white/10 bg-black"
                >
                  {loadingStream ? (
                    <StreamLoading course={course} message="Loading class..." />
                  ) : (
                    <Player
                      url={streamUrl}
                      course={course}
                      onReadyPlayer={(player) => {
                        playerRef.current = player
                      }}
                      waiting="You own this class. Kirti is finishing the recording, and it will play here as soon as it is uploaded."
                    />
                  )}
                </div>
              </div>
            </div>
            {current ? (
              <div className="shrink-0 space-y-1.5 border border-white/10 bg-white/5 p-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-xl text-white">{current.title}</h3>
                  <span className="shrink-0 text-xs text-white/60 tabular-nums">{current.duration}</span>
                </div>
                {current.summary ? <p className="text-xs leading-relaxed font-light text-white/80 sm:text-sm">{current.summary}</p> : null}
              </div>
            ) : null}
          </div>

          {timeline.length > 0 ? (
            <div className="flex min-h-0 flex-col border border-white/10 bg-white/5 p-4 sm:p-5 lg:col-span-4">
              <h4 className="shrink-0 border-b border-white/10 pb-3 font-display text-lg text-white">
                Class timeline
              </h4>
              <ol className="mt-3 min-h-0 flex-1 divide-y divide-white/10 overflow-y-auto pr-1">
                {timeline.map((item, index) => (
                  <li key={item.id || index} className="py-2.5 first:pt-1 last:pb-1">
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
                      <button
                        type="button"
                        onClick={() => seekToTimestamp(item.timestamp)}
                        className="flex w-full cursor-pointer items-start gap-3 px-1.5 py-1 text-left transition-colors hover:bg-white/5"
                      >
                        <span className="mt-0.5 shrink-0 text-xs font-medium text-soma-paper/75 tabular-nums">{item.timestamp || '00:00'}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-snug text-white">{item.title}</p>
                          {item.description ? (
                            <p className="mt-1 text-xs leading-relaxed font-light text-white/65">{item.description}</p>
                          ) : null}
                        </div>
                      </button>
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
