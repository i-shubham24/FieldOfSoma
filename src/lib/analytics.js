// Visitor counts, without cookies or personal data: Vercel Web Analytics. Switch it on in
// the Vercel project (Analytics tab), then set VITE_ANALYTICS=vercel and redeploy.
// The script is served from the site's own address, so nothing else needs to be allowed.
export function loadAnalytics() {
  if (import.meta.env.DEV || import.meta.env.VITE_ANALYTICS !== 'vercel' || typeof document === 'undefined') return
  // The admin is Kirti's own page, not a visit
  if (window.location.pathname.startsWith('/admin')) return
  window.va =
    window.va ||
    function queue(...args) {
      ;(window.vaq = window.vaq || []).push(args)
    }
  const script = document.createElement('script')
  script.defer = true
  script.src = '/_vercel/insights/script.js'
  document.head.appendChild(script)
}
