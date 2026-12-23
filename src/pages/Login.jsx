import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash'
import PasswordStrength from '../components/ui/PasswordStrength'
import Wordmark from '../components/layout/Wordmark'
import { site } from '../content/site'
import { isEmail } from '../lib/forms'
import { validateNewPassword } from '../lib/password'
import { logoutBuyer, setBuyerAccount, useAccount, usePurchasedClasses } from '../lib/purchases'
import useTitle from '../lib/useTitle'
import { pages } from '../content/seo'

const fieldClass =
  'w-full rounded-[2px] border border-soma-sand bg-[#F2EFEB] px-4 py-2.5 sm:py-3 font-sans text-[0.875rem] text-soma-ink placeholder:text-soma-clay-deep/50 transition-colors focus:border-soma-moss focus:bg-white focus:outline-none'
const submitClass =
  'mt-5 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-[#233827] py-2.5 sm:py-3 font-sans text-[0.875rem] font-medium text-white shadow-sm transition-colors hover:bg-[#1a2b1a] disabled:cursor-wait disabled:opacity-70'
const labelClass = 'block font-sans text-[0.75rem] font-semibold tracking-[0.14em] text-soma-clay-deep uppercase'

// Email + password buyer sign-in (/login) and account creation (/signup): sets an HttpOnly
// session cookie (soma_buyer), unlocks purchased classes across devices, and enables checkout.
export default function Login({ initialMode = 'login' }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const account = useAccount()
  const { purchases } = usePurchasedClasses()
  const rawNext = params.get('next') || ''
  const nextPath = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : ''
  const mode = initialMode === 'signup' ? 'signup' : 'login'
  useTitle(mode === 'signup' ? pages.signup : pages.login)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [opened, setOpened] = useState(null)

  const clearFieldError = (key) => {
    if (fieldErrors[key] || error) {
      setFieldErrors((current) => ({ ...current, [key]: undefined }))
      setError('')
    }
  }

  const post = async (path, body) => {
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => {
      throw new Error(`We could not reach the website just now. Please try again, or write to ${site.email}.`)
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.ok === false) throw new Error(data.error || 'Something went wrong. Please try again.')
    return data
  }

  const submitAuth = async (e) => {
    e.preventDefault()
    const nextErrors = {}
    if (mode === 'signup' && !name.trim()) nextErrors.name = 'Please add your full name.'
    if (!isEmail(email)) nextErrors.email = 'Please enter a valid email address.'
    if (mode === 'signup') {
      const check = validateNewPassword(password)
      if (!check.ok) nextErrors.password = check.error
    } else if (!password) {
      nextErrors.password = 'Enter your password.'
    }
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setBusy(true)
    setError('')
    try {
      const endpoint = mode === 'signup' ? '/api/account/register' : '/api/account/login'
      const payload =
        mode === 'signup'
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password }
      const data = await post(endpoint, payload)
      const user = data.user || { email: data.email || email.trim().toLowerCase(), name: data.name || name.trim() }
      setBuyerAccount(user, data.orders || [])
      if (nextPath) {
        navigate(nextPath, { replace: true })
        return
      }
      setOpened(new Set((data.orders || []).flatMap((o) => o.classIds || [])).size)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const signedInView = account.authenticated && opened === null
  const switchHref = `${mode === 'signup' ? '/login' : '/signup'}${nextPath ? `?next=${encodeURIComponent(nextPath)}` : ''}`

  // Centred when it fits; on short or zoomed screens the page simply scrolls
  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-x-hidden bg-[#F7F5F0] px-4 pt-16 pb-10 text-soma-ink">
      {/* Back to the website, pinned top left so it never adds height */}
      <Link
        to="/"
        className="absolute top-2 left-2 flex min-h-11 items-center gap-1.5 px-2 font-sans text-xs text-soma-clay-deep transition-colors hover:text-soma-ink sm:top-4 sm:left-4"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M19 12H5M12 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>Field of Soma</span>
      </Link>

      {/* A large SOMA watermark down the right side */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[3%] sm:right-[5%] lg:right-[6%] top-1/2 -translate-y-1/2 select-none z-0"
      >
        <span className="block font-display text-[clamp(9rem,20vw,20rem)] font-bold tracking-[0.1em] text-[#1c1a17]/[0.05] [writing-mode:vertical-rl] uppercase leading-none select-none">
          SOMA
        </span>
      </div>

      <div className="relative z-10 w-full max-w-[420px] flex flex-col items-center">
        {/* The same wordmark as the site's top bar */}
        <Link to="/" aria-label="Field of Soma, home" className="flex min-h-11 items-center">
          <Wordmark className="text-[1.375rem] sm:text-[1.5rem]" />
        </Link>

        <div className="mt-5 w-full rounded-[4px] border border-soma-sand bg-white p-6 sm:p-8 shadow-[0_8px_30px_rgba(0,0,0,0.035)]">
          <h1 className="text-center font-display text-[1.65rem] sm:text-[1.75rem] font-normal text-soma-ink leading-tight">
            {signedInView ? 'Signed in' : mode === 'signup' ? 'Create your account' : 'Sign in'}
          </h1>
          <p className="mt-1 text-center font-sans text-[0.8125rem] leading-normal text-soma-clay-deep">
            {signedInView
              ? account.user?.email
              : 'Your purchased classes stay saved to your account across every device.'}
          </p>

          {signedInView ? (
            <div className="mt-6 rounded-[2px] border border-soma-sand bg-soma-paper p-5 text-center">
              <p className="font-display text-lg text-soma-moss">
                {account.user?.name ? `Welcome back, ${account.user.name.split(' ')[0]}` : 'Welcome back'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-soma-clay-deep">
                {purchases.length
                  ? `You have ${purchases.length} recorded ${purchases.length === 1 ? 'class' : 'classes'} in My Videos.`
                  : 'Your account is active and ready to save your purchased classes.'}
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <Link
                  to={nextPath || '/classes?tab=my-videos'}
                  className="inline-flex min-h-11 items-center justify-center rounded-[2px] bg-[#233827] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1a2b1a]"
                >
                  {nextPath === '/checkout' ? 'Continue to checkout →' : 'Go to My Videos →'}
                </Link>
                <button
                  type="button"
                  onClick={() => logoutBuyer()}
                  className="min-h-10 cursor-pointer text-xs text-soma-clay-deep hover:text-soma-ink"
                >
                  Log out
                </button>
              </div>
            </div>
          ) : opened !== null ? (
            <div role="status" className="mt-6 rounded-[2px] border border-soma-sand bg-soma-paper p-5 text-center">
              <p className="font-display text-lg text-soma-moss">
                {opened === 1 ? 'Your class is open' : opened ? `Your ${opened} classes are open` : 'You are signed in'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-soma-clay-deep">
                {opened ? 'You can watch on this device now.' : 'You can now buy classes and keep access across devices.'}
              </p>
              <Link
                to={opened ? '/classes?tab=my-videos' : '/classes'}
                className="mt-3 inline-flex min-h-11 items-center text-xs font-medium text-soma-ink underline underline-offset-4"
              >
                {opened ? 'Go to My Videos' : 'Browse classes'} &rarr;
              </Link>
            </div>
          ) : (
            <form key={mode} noValidate onSubmit={submitAuth} className="mt-5 space-y-3.5">
              {mode === 'signup' ? (
                <div>
                  <label htmlFor="login-name" className={`${labelClass} mb-1.5`}>
                    Full name
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value)
                      clearFieldError('name')
                    }}
                    placeholder="Your full name"
                    aria-invalid={fieldErrors.name ? true : undefined}
                    className={fieldClass}
                  />
                  {fieldErrors.name ? <p role="alert" className="mt-1 text-xs font-medium text-[#8E3519]">{fieldErrors.name}</p> : null}
                </div>
              ) : null}
              <div>
                <label htmlFor="email" className={`${labelClass} mb-1.5`}>
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    clearFieldError('email')
                  }}
                  placeholder="name@example.com"
                  aria-invalid={fieldErrors.email ? true : undefined}
                  className={fieldClass}
                />
                {fieldErrors.email ? <p role="alert" className="mt-1 text-xs font-medium text-[#8E3519]">{fieldErrors.email}</p> : null}
              </div>
              <div>
                <label htmlFor="password" className={`${labelClass} mb-1.5`}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      clearFieldError('password')
                    }}
                    placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                    aria-invalid={fieldErrors.password ? true : undefined}
                    className={`${fieldClass} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center text-soma-clay-deep transition-colors hover:text-soma-ink"
                  >
                    {showPassword ? <EyeSlashIcon size={18} aria-hidden="true" /> : <EyeIcon size={18} aria-hidden="true" />}
                  </button>
                </div>
                {fieldErrors.password ? <p role="alert" className="mt-1 text-xs font-medium text-[#8E3519]">{fieldErrors.password}</p> : null}
                {mode === 'signup' ? <PasswordStrength password={password} /> : null}
              </div>
              {error ? (
                <p role="alert" className="text-xs font-medium leading-relaxed text-[#8E3519]">
                  {error}
                </p>
              ) : null}
              <button type="submit" disabled={busy} className={submitClass}>
                <span>
                  {busy
                    ? mode === 'signup'
                      ? 'Creating account...'
                      : 'Signing in...'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Sign in'}
                </span>
                <span aria-hidden="true">&rarr;</span>
              </button>
            </form>
          )}

          <div className="mt-5 text-center">
            <p className="font-sans text-[0.8125rem] text-soma-clay-deep">
              {mode === 'signup' ? 'Already have an account? ' : 'New here? '}
              <Link to={switchHref} className="inline-flex min-h-11 items-center font-medium text-soma-ink underline-offset-4 hover:underline">
                {mode === 'signup' ? 'Log in' : 'Sign up'}
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
