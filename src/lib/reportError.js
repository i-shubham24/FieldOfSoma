// Sends errors from visitors' browsers to the website's own log (/api/client-errors), so
// problems on phones nobody here owns still show up in the admin. Quiet and best effort:
// at most five reports per page visit, never in development, and never anything typed
// into a form.
let sent = 0
const seen = new Set()

export function reportError(error, extra = '') {
  if (import.meta.env.DEV || typeof window === 'undefined' || sent >= 5) return
  const message = String(error?.message ?? error ?? 'Unknown error').slice(0, 500)
  // Browser extensions and stale tabs make noise that is not the site's fault
  if (!message || /ResizeObserver loop|Script error\.?$|extension:\/\//i.test(message)) return
  if (seen.has(message)) return
  seen.add(message)
  sent += 1
  const body = JSON.stringify({
    message: extra ? `${message} (${extra})` : message,
    stack: String(error?.stack ?? '').slice(0, 2000),
    url: window.location.pathname,
  })
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/client-errors', new Blob([body], { type: 'application/json' }))
      return
    }
  } catch {
    // fall through to fetch
  }
  fetch('/api/client-errors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
}

export function watchForErrors() {
  if (typeof window === 'undefined') return
  window.addEventListener('error', (event) => reportError(event.error || event.message))
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason, 'promise'))
}
