import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
// eslint-disable-next-line no-unused-vars -- used by the paused code notice below
import { LockIcon } from '@phosphor-icons/react/dist/csr/Lock'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash'
import Wordmark from '../../components/layout/Wordmark'
import { images } from '../../content/images'
import { previewAllowed, startPreview } from '../session'
import useAdminTitle from '../useAdminTitle'
import { button, field, label } from '../ui'

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  return { res, data }
}

export default function Login() {
  useAdminTitle('Sign in')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error, setError] = useState(params.get('expired') ? 'You were signed out. Please sign in again.' : '')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  // After the password: the 6-digit code emailed to Kirti
  const [challenge, setChallenge] = useState(null)
  const [offline, setOffline] = useState(false)

  const finish = () => navigate('/admin', { replace: true })

  const onPassword = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const email = form['admin-email'].value.trim()
    const password = form['admin-password'].value
    if (!email || !password) return setError('Enter your email and password.')
    setBusy(true)
    setError('')
    try {
      const { res, data } = await post('/api/auth/login', { email, password })
      if (res.ok && data.step === 'code') return setChallenge({ id: data.challengeId, sentTo: data.sentTo })
      if (res.ok && data.ok) return finish()
      setError(data.error || 'Sign-in did not work. Please try again.')
    } catch {
      setOffline(true)
      setError('The server could not be reached. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const onCode = async (event) => {
    event.preventDefault()
    const code = event.currentTarget['admin-code'].value.replace(/\s/g, '')
    setBusy(true)
    setError('')
    try {
      const { res, data } = await post('/api/auth/verify-code', { challengeId: challenge.id, code })
      if (res.ok && data.ok) return finish()
      setError(data.error || 'That code did not work.')
    } catch {
      setError('The server could not be reached. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const openPreview = () => {
    startPreview()
    finish()
  }

  return (
    <div className="flex min-h-dvh flex-wrap bg-soma-paper font-sans text-soma-ink">
      <div className="relative min-h-[260px] flex-[1_1_420px] overflow-hidden bg-soma-ink">
        <img
          src={images.kirtiAtmosphericMovement.src}
          srcSet={images.kirtiAtmosphericMovement.srcSet}
          sizes="50vw"
          alt={images.kirtiAtmosphericMovement.alt}
          className="photo absolute inset-0 h-full w-full object-cover object-[center_30%]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent from-40% to-soma-ink/75" />
        <div className="absolute inset-x-8 bottom-8 text-soma-paper sm:inset-x-12 sm:bottom-12">
          <p className="max-w-[18ch] font-display text-[clamp(1.5rem,2.6vw,1.875rem)] leading-tight italic">
            Our bodies are inherently an intelligent ecosystem.
          </p>
          <p className="mt-3 text-[0.8125rem] tracking-[0.16em] text-soma-paper/85 uppercase">Field of Soma admin</p>
        </div>
      </div>

      <div className="flex flex-[1_1_480px] items-center justify-center px-6 py-12">
        <div className="flex w-full max-w-[380px] flex-col gap-7">
          <a href="/" className="flex min-h-11 items-center self-start">
            <Wordmark className="text-[1.25rem]" />
          </a>
          <div>
            <h1 className="font-display text-[2.5rem] leading-tight font-normal">Welcome back</h1>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-[#5E5045]">
              Sign in to look after your classes, messages and website.
            </p>
          </div>

          {challenge ? (
            <form onSubmit={onCode} className="flex flex-col gap-5" noValidate>
              <p className="text-[0.9375rem] leading-relaxed text-[#4A4038]">
                We sent a 6-digit code to {challenge.sentTo}. It works for 10 minutes.
              </p>
              <div className="flex flex-col gap-2">
                <label htmlFor="admin-code" className={label}>
                  Code from the email
                </label>
                <input
                  id="admin-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]*"
                  maxLength={7}
                  autoFocus
                  className={`${field} h-12 text-[1.25rem] tracking-[0.3em]`}
                />
              </div>
              {error ? <ErrorNote>{error}</ErrorNote> : null}
              <button type="submit" disabled={busy} className={`${button.primary} h-12 w-full`}>
                {busy ? 'Checking...' : 'Sign in'}
              </button>
              <button type="button" onClick={() => { setChallenge(null); setError('') }} className="min-h-11 self-start text-[0.875rem] text-soma-clay-deep underline underline-offset-4">
                Start again
              </button>
            </form>
          ) : (
            <form onSubmit={onPassword} className="flex flex-col gap-5" noValidate>
              <div className="flex flex-col gap-2">
                <label htmlFor="admin-email" className={label}>
                  Email
                </label>
                <input id="admin-email" type="email" autoComplete="username" className={`${field} h-12`} />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="admin-password" className={label}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Your password"
                    className={`${field} h-12 pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-soma-clay-deep transition-colors hover:text-soma-ink"
                  >
                    {showPassword ? <EyeSlashIcon size={20} aria-hidden="true" /> : <EyeIcon size={20} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              {error ? <ErrorNote>{error}</ErrorNote> : null}
              <button type="submit" disabled={busy} className={`${button.primary} h-12 w-full`}>
                {busy ? 'Signing in...' : 'Sign in'}
              </button>
              {previewAllowed && offline ? (
                <button type="button" onClick={openPreview} className={`${button.outline} h-12 w-full`}>
                  Open the sample admin (development only)
                </button>
              ) : null}
            </form>
          )}

          {/* PAUSED with the emailed code (backend/routes/auth.js). Bring back when the code is on again.
          <div className="flex gap-3 rounded-[2px] border border-[#E4DCCF] bg-soma-linen px-4 py-3.5 text-[0.8125rem] leading-relaxed text-[#4A4038]">
            <LockIcon size={18} className="mt-0.5 shrink-0 text-soma-moss" aria-hidden="true" />
            <span>
              Only you can sign in. After your password, we email you a 6-digit code, so your password alone is never
              enough.
            </span>
          </div>
          */}
        </div>
      </div>
    </div>
  )
}

function ErrorNote({ children }) {
  return (
    <p className="rounded-[2px] border border-red-200 bg-red-50 p-2.5 text-[0.8125rem] text-red-800" role="alert">
      {children}
    </p>
  )
}
