import { sendSimpleEmail, smtpConfigured } from '../mailer.js'
import {
  adminEmail,
  createAdminSession,
  destroyAdminSession,
  getAdminSession,
  isProduction,
  passwordMode,
  verifyAdminCredentials,
} from '../middleware/auth.js'
import { clientIp, createRateLimiter, hitLimit } from '../middleware/rateLimit.js'
import { checkCode, createCode } from '../services/codes.js'

const loginLimiter = createRateLimiter({ bucket: 'auth_login', maxRequests: 8, windowMs: 60_000 })
const codeLimiter = createRateLimiter({ bucket: 'auth_code', maxRequests: 10, windowMs: 60_000 })

// PAUSED (Dec 2026): sign-in is email + password only until SMTP is set up on Vercel.
// To bring the emailed 6-digit code back, delete the line below and uncomment the one after it.
// Everything else (sending the code, /auth/verify-code, the code screen) is still in place.
export const emailCodeOn = () => false
// export const emailCodeOn = () => process.env.ADMIN_EMAIL_CODE !== 'off' && smtpConfigured()

export default async function authRoutes(fastify) {
  fastify.post('/auth/login', { preHandler: loginLimiter }, async (request, reply) => {
    const { email, password } = request.body || {}

    if (!passwordMode()) {
      reply.status(503)
      return {
        ok: false,
        error: isProduction()
          ? 'Sign-in is not set up yet. Add ADMIN_PASSWORD_HASH in Vercel.'
          : 'Sign-in is not set up yet. Add ADMIN_PASSWORD to .env.local and restart the backend.',
      }
    }
    if (!email || !password) {
      reply.status(400)
      return { ok: false, error: 'Enter your email and password.' }
    }

    // A second, slower limit per account, whatever address the tries come from
    const perAccount = await hitLimit('auth_account', adminEmail(), { maxRequests: 20, windowMs: 3_600_000 })
    if (!perAccount.allowed) {
      reply.status(429)
      return { ok: false, error: 'Too many sign-in tries. Please wait an hour, or reset the password.' }
    }

    if (!verifyAdminCredentials(email, password)) {
      request.log.warn({ ip: clientIp(request) }, 'Admin sign-in failed')
      reply.status(401)
      return { ok: false, error: 'That email and password do not match.' }
    }

    if (emailCodeOn()) {
      const { challengeId, code, minutes } = await createCode({ purpose: 'admin', email: adminEmail() })
      try {
        await sendSimpleEmail({
          to: adminEmail(),
          subject: `Your Field of Soma sign-in code: ${code}`,
          heading: 'Your sign-in code',
          paragraphs: [
            `Your code is ${code}. It works for ${minutes} minutes.`,
            'If you did not just try to sign in, someone may know your password. Please change it.',
          ],
        })
      } catch (err) {
        request.log.error(err, 'Could not send admin sign-in code')
        reply.status(503)
        return { ok: false, error: 'We could not email your sign-in code. Please try again in a minute.' }
      }
      return { ok: true, step: 'code', challengeId, sentTo: maskEmail(adminEmail()) }
    }

    await createAdminSession(reply, adminEmail())
    return { ok: true, step: 'done', user: { email: adminEmail(), role: 'admin' } }
  })

  fastify.post('/auth/verify-code', { preHandler: codeLimiter }, async (request, reply) => {
    const { challengeId, code } = request.body || {}
    const result = await checkCode({ challengeId, code, purpose: 'admin' })
    if (!result.ok) {
      reply.status(401)
      return result
    }
    await createAdminSession(reply, result.email)
    return { ok: true, step: 'done', user: { email: result.email, role: 'admin' } }
  })

  fastify.get('/auth/me', async (request, reply) => {
    const session = await getAdminSession(request)
    if (!session) {
      reply.status(401)
      return { ok: false, error: 'Not signed in.' }
    }
    return { ok: true, user: { email: session.email, role: 'admin' }, expiresAt: session.expiresAt }
  })

  fastify.post('/auth/logout', async (request, reply) => {
    await destroyAdminSession(request, reply)
    return { ok: true }
  })
}

function maskEmail(email) {
  const [user, domain] = email.split('@')
  return `${user.slice(0, 2)}${'•'.repeat(Math.max(1, user.length - 2))}@${domain}`
}
