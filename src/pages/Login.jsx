import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import Wordmark from '../components/layout/Wordmark'
import { site } from '../content/site'
import { logoutBuyer, setBuyerAccount, useAccount, usePurchasedClasses } from '../lib/purchases'
import useTitle from '../lib/useTitle'
import { pages } from '../content/seo'

const fieldClass =
  'w-full rounded-[2px] border border-soma-sand bg-[#F2EFEB] px-4 py-2.5 sm:py-3 font-sans text-[0.875rem] text-soma-ink placeholder:text-soma-clay-deep/50 transition-colors focus:border-soma-moss focus:bg-white focus:outline-none'
const submitClass =
  'mt-5 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[2px] bg-[#233827] py-2.5 sm:py-3 font-sans text-[0.875rem] font-medium text-white shadow-sm transition-colors hover:bg-[#1a2b1a] disabled:cursor-wait disabled:opacity-70'
const labelClass = 'block font-sans text-[0.75rem] font-semibold tracking-[0.14em] text-soma-clay-deep uppercase'

// Passwordless email OTP sign-in: sets an HttpOnly session cookie (soma_buyer), unlocks any
// purchased classes on this device, and unlocks checkout.
export default function Login() {
  useTitle(pages.login)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const account = useAccount()
  const { purchases } = usePurchasedClasses()
  const rawNext = params.get('next') || ''
  const nextPath = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : ''

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [opened, setOpened] = useState(null)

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

  const askForCode = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await post('/api/account/request-code', { email: email.trim() })
      setChallengeId(data.challengeId)
      setCode('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const checkCode = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await post('/api/account/verify', { challengeId, code: code.trim(), name: name.trim() })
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

  const startAgain = () => {
    setChallengeId('')
    setCode('')
    setError('')
  }

  const signedInView = account.authenticated && opened === null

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
            {signedInView ? 'Signed in' : 'Sign in to Field of Soma'}
          </h1>
          <p className="mt-1 text-center font-sans text-[0.8125rem] leading-normal text-soma-clay-deep">
            {signedInView
              ? account.user?.email
              : challengeId
                ? `We sent a 6-digit code to ${email.trim()}.`
                : 'Enter your email to get a 6-digit sign-in code. Your purchases stay saved to your account.'}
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
          ) : challengeId ? (
            <form onSubmit={checkCode} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="code" className={`${labelClass} mb-1.5`}>
                  Code
                </label>
                <input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="6 digits"
                  className={`${fieldClass} tracking-[0.3em]`}
                />
              </div>
              {error ? (
                <p role="alert" className="text-xs font-medium leading-relaxed text-soma-clay-deep">
                  {error}
                </p>
              ) : null}
              <button type="submit" disabled={busy} className={submitClass}>
                <span>{busy ? 'Checking...' : 'Open my classes'}</span>
              </button>
              <button
                type="button"
                onClick={startAgain}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center font-sans text-[0.8125rem] text-soma-clay-deep transition-colors hover:text-soma-ink"
              >
                Use a different email, or send a new code
              </button>
            </form>
          ) : (
            <form onSubmit={askForCode} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="login-name" className={`${labelClass} mb-1.5`}>
                  Full name <span className="font-normal lowercase text-soma-clay-deep/70">(for new accounts)</span>
                </label>
                <input
                  id="login-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className={fieldClass}
                />
              </div>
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
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className={fieldClass}
                />
              </div>
              {error ? (
                <p role="alert" className="text-xs font-medium leading-relaxed text-soma-clay-deep">
                  {error}
                </p>
              ) : null}
              <button type="submit" disabled={busy} className={submitClass}>
                <span>{busy ? 'Sending...' : 'Send me a code'}</span>
                <span aria-hidden="true">&rarr;</span>
              </button>
            </form>
          )}

          <div className="mt-5 text-center">
            <p className="font-sans text-[0.8125rem] text-soma-clay-deep">
              New here?{' '}
              <Link to="/classes" className="inline-flex min-h-11 items-center font-medium text-soma-ink underline-offset-4 hover:underline">
                See the classes
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
