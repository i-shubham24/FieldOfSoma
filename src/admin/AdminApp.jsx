import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import AdminLayout from './AdminLayout'
import Bookings from './pages/Bookings'
import ClassEditor from './pages/ClassEditor'
import ClassList from './pages/ClassList'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import Orders from './pages/Orders'
import Reviews from './pages/Reviews'
import Settings from './pages/Settings'
import WritingEditor from './pages/WritingEditor'
import WritingList from './pages/WritingList'
import { checkSession, isPreview, previewAllowed } from './session'
import { AdminDataProvider } from './store'
import { button } from './ui'

function Waiting({ children }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-soma-paper px-6 font-sans text-soma-ink">
      <div className="max-w-sm text-center">{children}</div>
    </div>
  )
}

// Shows the admin only to a signed-in admin, with the data already loaded from the server
function RequireAdmin({ children }) {
  const navigate = useNavigate()
  const [state, setState] = useState({ status: 'checking' })

  const load = useCallback(async () => {
    setState({ status: 'checking' })
    const session = await checkSession()
    if (session === 'signed-out') return setState({ status: 'signed-out' })
    if (session === 'offline') return setState({ status: previewAllowed && isPreview() ? 'local' : 'offline' })
    try {
      const res = await fetch('/api/admin/data')
      if (res.status === 401) return setState({ status: 'signed-out' })
      const body = await res.json()
      if (!res.ok || !body.ok) throw new Error(body.error || 'The data could not be loaded.')
      setState({ status: 'live', data: body.data, site: body.site })
    } catch (error) {
      setState({ status: 'offline', error: error.message })
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const onSignedOut = useCallback(() => navigate('/admin/login?expired=1', { replace: true }), [navigate])

  if (state.status === 'checking') {
    return (
      <Waiting>
        <p className="text-[0.9375rem] text-soma-clay-deep" role="status">
          Opening the admin…
        </p>
      </Waiting>
    )
  }
  if (state.status === 'signed-out') return <Navigate to="/admin/login" replace />
  if (state.status === 'offline') {
    return (
      <Waiting>
        <h1 className="font-display text-[1.75rem]">Can't reach the server</h1>
        <p className="mt-2 text-[0.9375rem] leading-relaxed text-[#5E5045]">
          {state.error || 'Check your internet connection and try again.'} Nothing has been lost.
        </p>
        <button type="button" onClick={load} className={`${button.primary} mt-6 h-11`}>
          Try again
        </button>
      </Waiting>
    )
  }

  return (
    <AdminDataProvider mode={state.status} initial={state.data} initialSite={state.site} onSignedOut={onSignedOut}>
      {children}
    </AdminDataProvider>
  )
}

// The admin lives at /admin, in its own layout: no site header, smooth scroll or ambient sound.
export default function AdminApp() {
  return (
    <Routes>
      <Route path="login" element={<Login />} />
      <Route
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="inbox" element={<Inbox />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="classes" element={<ClassList />} />
        <Route path="classes/:id" element={<ClassEditor />} />
        <Route path="reviews" element={<Reviews />} />
        <Route path="orders" element={<Orders />} />
        <Route path="writing" element={<WritingList />} />
        <Route path="writing/:id" element={<WritingEditor />} />
        <Route path="profile" element={<Navigate to="/admin/settings" replace />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
