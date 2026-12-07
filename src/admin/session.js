// Admin sign-in, as the browser sees it.
//
// The real session is an HttpOnly cookie set by the server (/api/auth/login), which page
// scripts cannot read or steal. The browser sends it with every /api request on its own,
// so nothing here stores a token.
//
// Local preview: when `npm run dev` runs without the backend, the admin can still open on
// sample data kept in this browser, to work on the screens. That preview never exists in
// a production build.

const PREVIEW_KEY = 'soma_admin_preview'

export const previewAllowed = import.meta.env.DEV

// 'signed-in', 'signed-out' or 'offline' (the server could not be reached)
export async function checkSession() {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' })
    if (res.ok) return 'signed-in'
    if (res.status === 401) return 'signed-out'
    return 'offline'
  } catch {
    return 'offline'
  }
}

export async function signOut() {
  stopPreview()
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {})
}

export function isPreview() {
  if (!previewAllowed) return false
  try {
    return sessionStorage.getItem(PREVIEW_KEY) === '1'
  } catch {
    return false
  }
}

export function startPreview() {
  if (!previewAllowed) return
  try {
    sessionStorage.setItem(PREVIEW_KEY, '1')
  } catch {
    // Storage blocked: the preview simply will not stick
  }
}

export function stopPreview() {
  try {
    sessionStorage.removeItem(PREVIEW_KEY)
  } catch {
    // ignore
  }
}

// Kept so older calls still work: the cookie now does this job
export const getAdminAuthHeaders = () => ({})

export const adminEnabled = true
