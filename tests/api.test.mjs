// API tests. They run the real app in memory (no port) against a throwaway database,
// field_of_soma_test, which is dropped at the end. Run with `npm test`.
//
// They need MongoDB: MONGODB_URI from .env.local, or a local mongod. Without one the
// database tests are skipped and only the checks that need no data run.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { after, before, describe, test } from 'node:test'

// Settings for the test run, fixed before the app reads its environment
process.env.MONGODB_DB_NAME = 'field_of_soma_test'
process.env.NODE_ENV = 'test'
process.env.ADMIN_EMAIL = 'admin@example.com'
process.env.ADMIN_EMAIL_CODE = 'off'
process.env.CAL_WEBHOOK_SECRET = 'cal-test-secret'
process.env.ENTITLEMENT_SECRET = 'entitlement-test-secret-entitlement-test-secret'
process.env.SMTP_USER = ''
process.env.SMTP_PASS = ''
process.env.BUTTONDOWN_API_KEY = ''
process.env.RAZORPAY_KEY_ID = ''
process.env.RAZORPAY_KEY_SECRET = ''
process.env.VERCEL_DEPLOY_HOOK_URL = ''
delete process.env.VERCEL

const { hashPassword } = await import('../backend/middleware/auth.js')
const PASSWORD = 'a-long-test-password'
process.env.ADMIN_PASSWORD_HASH = hashPassword(PASSWORD)
process.env.ADMIN_PASSWORD = ''

const { buildApp } = await import('../backend/app.js')
const db = await import('../backend/config/db.js')
const { createCode, checkCode } = await import('../backend/services/codes.js')

const ORIGIN = 'http://localhost:5173'
let app
let cookie = ''

// Connect before the tests are listed, so the database ones know whether to skip
await db.connectToDatabase()
const online = db.isDbConnected()

const call = (method, url, { body, headers = {}, ip } = {}) => {
  const isRaw = typeof body === 'string' || Buffer.isBuffer(body)
  return app.inject({
    method,
    url,
    remoteAddress: ip || '127.0.0.1',
    headers: { origin: ORIGIN, ...(body !== undefined && !isRaw ? { 'content-type': 'application/json' } : {}), ...headers },
    payload: body === undefined ? undefined : isRaw ? body : JSON.stringify(body),
  })
}

const asAdmin = (method, url, options = {}) => call(method, url, { ...options, headers: { cookie, ...(options.headers || {}) } })

before(async () => {
  if (online) await db.getDb().dropDatabase()
  app = await buildApp()
  await app.ready()
})

after(async () => {
  if (online) await db.getDb().dropDatabase()
  await app?.close()
  await db.closeDatabase()
})

describe('without data', () => {
  test('health answers', async () => {
    const res = await call('GET', '/api/health')
    assert.equal(res.statusCode, 200)
    const sched = await call('GET', '/api/schedule')
    assert.equal(sched.statusCode, 200)
    assert.deepEqual(JSON.parse(sched.body), [])
  })

  test('a change sent from another website is refused', async () => {
    const res = await call('POST', '/api/subscribe', { body: { email: 'a@example.com' }, headers: { origin: 'https://evil.example' } })
    assert.equal(res.statusCode, 403)
  })

  test('admin data needs a signed-in admin', async () => {
    const res = await call('GET', '/api/admin/data')
    assert.equal(res.statusCode, 401)
    const resend = await call('POST', '/api/admin/orders/SOMA_1/resend')
    assert.equal(resend.statusCode, 401)
    const audio = await call('POST', '/api/admin/audio', { body: Buffer.from('ID3' + '0'.repeat(12)), headers: { 'content-type': 'audio/mpeg' } })
    assert.equal(audio.statusCode, 401)
  })

  test('the old open order route is gone', async () => {
    const res = await call('POST', '/api/orders', { body: { id: 'X', status: 'Paid', classIds: ['a'] } })
    assert.equal(res.statusCode, 404)
  })

  test('security headers are set', async () => {
    const res = await call('GET', '/api/health')
    assert.equal(res.headers['x-frame-options'], 'DENY')
    assert.equal(res.headers['x-content-type-options'], 'nosniff')
  })

  test('a review must have 1 to 5 stars', async () => {
    const res = await call('POST', '/api/reviews', { body: { text: 'Lovely', stars: 999, classId: 'x' } })
    assert.equal(res.statusCode, 400)
  })

  test('a video link needs a paid order', async () => {
    const res = await call('POST', '/api/videos/stream-url', { body: { classId: 'neck-shoulder-freedom', lessonId: '1', accessToken: 'forged.token' } })
    assert.ok(res.statusCode >= 400, `expected a refusal, got ${res.statusCode}`)
  })
})

describe('with the database', () => {
  test('a wrong password is refused', { skip: !online && 'no database' }, async () => {
    const res = await call('POST', '/api/auth/login', { body: { email: 'admin@example.com', password: 'wrong-password' }, ip: '10.0.0.1' })
    assert.equal(res.statusCode, 401)
  })

  test('the right password signs in with an HttpOnly cookie', { skip: !online && 'no database' }, async () => {
    const res = await call('POST', '/api/auth/login', { body: { email: 'admin@example.com', password: PASSWORD }, ip: '10.0.0.2' })
    assert.equal(res.statusCode, 200)
    const setCookie = [res.headers['set-cookie']].flat().join(';')
    assert.match(setCookie, /soma_admin=/)
    assert.match(setCookie, /HttpOnly/i)
    assert.match(setCookie, /SameSite=Strict/i)
    cookie = setCookie.split(';')[0]
    const me = await asAdmin('GET', '/api/auth/me')
    assert.equal(me.statusCode, 200)
  })

  test('saving one record keeps records the admin has not seen', { skip: !online && 'no database' }, async () => {
    // A visitor writes in while the admin has the page open
    const sent = await call('POST', '/api/send-email', { body: { name: 'Visitor', email: 'visitor@example.com', message: 'Hello there' }, ip: '10.0.0.3' })
    assert.equal(sent.statusCode, 200)
    // The admin saves an unrelated change
    const put = await asAdmin('PUT', '/api/admin/records/promos/P1', { body: { id: 'P1', code: 'HELLO', percent: 10 } })
    assert.equal(put.statusCode, 200)
    // Saving a fetched record back with its existing createdAt must not hit a MongoDB $set/$setOnInsert conflict
    const data = JSON.parse((await asAdmin('GET', '/api/admin/data')).body).data
    const savedPromo = data.promos.find((p) => p.id === 'P1')
    const putAgain = await asAdmin('PUT', '/api/admin/records/promos/P1', { body: { ...savedPromo, percent: 15 } })
    assert.equal(putAgain.statusCode, 200)
    assert.ok(data.messages.some((m) => m.email === 'visitor@example.com'), 'the visitor message is still there')
    assert.ok(data.promos.some((p) => p.id === 'P1'))
  })

  test('orders cannot be deleted, and payment fields cannot be edited', { skip: !online && 'no database' }, async () => {
    await db.getCollection('orders').insertOne({ id: 'SOMA-T1', status: 'Paid', total: 500, amount: 500, paymentId: 'pay_real', email: 'b@example.com', createdAt: new Date().toISOString() })
    const del = await asAdmin('DELETE', '/api/admin/records/orders/SOMA-T1')
    assert.equal(del.statusCode, 400)
    await asAdmin('PUT', '/api/admin/records/orders/SOMA-T1', { body: { id: 'SOMA-T1', total: 1, paymentId: 'pay_fake', note: 'called her' } })
    const order = await db.getCollection('orders').findOne({ id: 'SOMA-T1' })
    assert.equal(order.total, 500)
    assert.equal(order.paymentId, 'pay_real')
    assert.equal(order.note, 'called her')
  })

  test('only approved reviews are public, without emails', { skip: !online && 'no database' }, async () => {
    await db.getCollection('reviews').insertMany([
      { id: 'r1', status: 'Approved', stars: 5, text: 'Good', email: 'secret@example.com', classId: 'c' },
      { id: 'r2', status: 'Waiting', stars: 1, text: 'Hidden', classId: 'c' },
    ])
    const list = JSON.parse((await call('GET', '/api/reviews')).body)
    const reviews = list.reviews || list
    assert.equal(reviews.length, 1)
    assert.equal(reviews[0].email, undefined)
  })

  test('a Cal.com booking needs a valid signature', { skip: !online && 'no database' }, async () => {
    const raw = JSON.stringify({
      triggerEvent: 'BOOKING_CREATED',
      payload: { uid: 'abc123', startTime: '2026-12-09T04:30:00Z', title: 'Private session', attendees: [{ name: 'Asha', email: 'asha@example.com' }], location: 'integrations:daily' },
    })
    const bad = await call('POST', '/api/webhooks/cal', { body: raw, headers: { 'content-type': 'application/json', 'x-cal-signature-256': 'nope' } })
    assert.equal(bad.statusCode, 401)
    const signature = crypto.createHmac('sha256', 'cal-test-secret').update(raw).digest('hex')
    const good = await call('POST', '/api/webhooks/cal', { body: raw, headers: { 'content-type': 'application/json', 'x-cal-signature-256': signature } })
    assert.equal(good.statusCode, 200)
    const booking = await db.getCollection('bookings').findOne({ id: 'cal_abc123' })
    assert.equal(booking.status, 'Booked')
    assert.equal(booking.date, '2026-12-09')
    assert.equal(booking.time, '10:00')
  })

  test('Field Notes sign-ups are kept once each', { skip: !online && 'no database' }, async () => {
    for (const ip of ['10.0.1.1', '10.0.1.2']) {
      const res = await call('POST', '/api/subscribe', { body: { email: 'Reader@Example.com' }, ip })
      assert.equal(res.statusCode, 200)
    }
    assert.equal(await db.getCollection('subscribers').countDocuments({ email: 'reader@example.com' }), 1)
  })

  test('a free preview lesson plays for anyone; other lessons and draft classes stay locked', { skip: !online && 'no database' }, async () => {
    const classes = db.getCollection('classes')
    await classes.insertMany([
      { id: 'preview-test', status: 'Published', lessons: [{ id: 'lp1', preview: true }, { id: 'lp2', preview: false }] },
      { id: 'single-test', status: 'Published', video: { bunnyVideoId: 'paid-guid' }, previewVideo: { bunnyVideoId: 'preview-guid' } },
      { id: 'timed-preview-test', status: 'Published', priceValue: 700, video: { bunnyVideoId: 'timed-guid' }, previewSeconds: 60 },
      { id: 'single-no-preview', status: 'Published', video: { bunnyVideoId: 'paid-guid-2' }, previewVideo: null, previewSeconds: 0 },
      { id: 'demo-only-test', status: 'Published', video: { id: 'sample-demo', sample: true } },
      { id: 'draft-test', status: 'Draft', lessons: [{ id: 'ld1', preview: true }], previewVideo: { bunnyVideoId: 'draft-preview' } },
    ])
    const stream = (classId, lessonId) =>
      call('POST', '/api/videos/stream-url', { body: { classId, lessonId }, ip: '10.0.6.1' })

    assert.equal((await stream('preview-test', 'lp1')).statusCode, 200, 'preview lesson plays')
    assert.equal((await stream('preview-test', 'lp2')).statusCode, 401, 'paid lesson stays locked')
    assert.equal((await stream('preview-test', '')).statusCode, 401, 'no lesson named: locked')
    assert.equal((await stream('draft-test', 'ld1')).statusCode, 401, 'draft class stays locked')
    assert.equal((await stream('draft-test', '__preview__')).statusCode, 401, 'draft single-video preview stays locked')
    assert.equal((await stream('preview-test', 'nope')).statusCode, 401, 'unknown lesson stays locked')
    assert.equal((await stream('single-test', '__preview__')).statusCode, 200, 'single-video dedicated preview plays')
    const timed = await stream('timed-preview-test', '__preview__')
    assert.equal(timed.statusCode, 200, 'single video with preview timer plays')
    assert.equal(JSON.parse(timed.body).previewSeconds, 60)
    assert.equal((await stream('timed-preview-test', '')).statusCode, 401, 'timed class full video stays locked')
    assert.equal((await stream('single-test', '')).statusCode, 401, 'single-video main video stays locked without purchase')
    assert.equal((await stream('single-no-preview', '__preview__')).statusCode, 401, 'single video with 0s preview stays locked')

    const catalogRes = await call('GET', '/api/classes')
    assert.equal(catalogRes.statusCode, 200)
    const ids = JSON.parse(catalogRes.body).map((c) => c.id)
    assert.ok(ids.includes('timed-preview-test'), 'real Bunny class appears in public catalogue')
    assert.ok(!ids.includes('demo-only-test'), 'demo sample class is hidden from public catalogue')
  })

  test('a buyer code sets a session cookie and returns paid orders; payments require login', { skip: !online && 'no database' }, async () => {
    const anonCreate = await call('POST', '/api/payments/create-order', {
      body: { classIds: ['timed-preview-test'], currency: 'INR', name: 'Guest', email: 'guest@example.com' },
      ip: '10.0.2.9',
    })
    assert.equal(anonCreate.statusCode, 401, 'unauthenticated user cannot create payment order')

    const { challengeId, code } = await createCode({ purpose: 'buyer', email: 'b@example.com' })
    const wrong = code === '000000' ? '111111' : '000000'
    assert.equal((await checkCode({ challengeId, code: wrong, purpose: 'buyer' })).ok, false)
    assert.equal((await checkCode({ challengeId, code, purpose: 'admin' })).ok, false, 'an admin code is not a buyer code')
    const res = await call('POST', '/api/account/verify', { body: { challengeId, code, name: 'Buyer B' }, ip: '10.0.2.1' })
    assert.equal(res.statusCode, 200)
    const body = JSON.parse(res.body)
    assert.equal(body.orders.length, 1)
    assert.ok(body.orders[0].accessToken)
    const buyerCookie = String(res.headers['set-cookie'] || '').split(';')[0]
    assert.ok(buyerCookie.startsWith('soma_buyer='), 'buyer verify sets HttpOnly session cookie')

    const sessionRes = await call('GET', '/api/account/session', { headers: { cookie: buyerCookie } })
    assert.equal(sessionRes.statusCode, 200)
    const sessionBody = JSON.parse(sessionRes.body)
    assert.equal(sessionBody.authenticated, true)
    assert.equal(sessionBody.user.email, 'b@example.com')
    assert.equal(sessionBody.orders.length, 1)

    const again = await call('POST', '/api/account/verify', { body: { challengeId, code }, ip: '10.0.2.1' })
    assert.equal(again.statusCode, 401)
  })

  test('buyers can register and log in with email and password without SMTP, and passwordHash never leaks to admin', { skip: !online && 'no database' }, async () => {
    const weakShort = await call('POST', '/api/account/register', {
      body: { name: 'Shubham', email: 'buyer-pass@example.com', password: 'short' },
      ip: '10.0.2.10',
    })
    assert.equal(weakShort.statusCode, 400, 'rejects short password')

    const weakNoNum = await call('POST', '/api/account/register', {
      body: { name: 'Shubham', email: 'buyer-pass@example.com', password: 'NoNumbersHere' },
      ip: '10.0.2.11',
    })
    assert.equal(weakNoNum.statusCode, 400, 'rejects password without a number')

    const reg = await call('POST', '/api/account/register', {
      body: { name: 'Shubham', email: 'buyer-pass@example.com', password: 'SecretPass1' },
      ip: '10.0.2.12',
    })
    assert.equal(reg.statusCode, 200)
    const regBody = JSON.parse(reg.body)
    assert.equal(regBody.user.email, 'buyer-pass@example.com')
    assert.equal(regBody.user.name, 'Shubham')

    const dup = await call('POST', '/api/account/register', {
      body: { name: 'Shubham', email: 'buyer-pass@example.com', password: 'SecretPass1' },
      ip: '10.0.2.13',
    })
    assert.equal(dup.statusCode, 409)

    const badPass = await call('POST', '/api/account/login', {
      body: { email: 'buyer-pass@example.com', password: 'wrong-password' },
      ip: '10.0.2.14',
    })
    assert.equal(badPass.statusCode, 401)

    const goodLogin = await call('POST', '/api/account/login', {
      body: { email: 'buyer-pass@example.com', password: 'SecretPass1' },
      ip: '10.0.2.15',
    })
    assert.equal(goodLogin.statusCode, 200)
    const loginCookie = String(goodLogin.headers['set-cookie'] || '').split(';')[0]
    assert.ok(loginCookie.startsWith('soma_buyer='))

    const adminData = JSON.parse((await asAdmin('GET', '/api/admin/data')).body).data
    const storedMember = adminData.members.find((m) => m.email === 'buyer-pass@example.com')
    assert.ok(storedMember, 'member saved in admin members collection')
    assert.equal(storedMember.passwordHash, undefined, 'passwordHash is stripped from admin payload')

    const { signTokenPayload } = await import('../backend/services/razorpay.js')
    const intentToken = signTokenPayload({
      kind: 'intent',
      rzpOrderId: 'order_FailTest1',
      classIds: ['timed-preview-test'],
      currency: 'INR',
      total: 700,
    })
    const failRes = await call('POST', '/api/payments/failed', {
      headers: { cookie: loginCookie },
      body: {
        razorpay_order_id: 'order_FailTest1',
        razorpay_payment_id: 'pay_fail1',
        intentToken,
        method: 'upi',
        reason: 'Bank declined',
      },
      ip: '10.0.2.16',
    })
    assert.equal(failRes.statusCode, 200)
    const afterFail = JSON.parse((await asAdmin('GET', '/api/admin/data')).body).data
    const failedOrder = afterFail.orders.find((o) => o.razorpayOrderId === 'order_FailTest1')
    assert.ok(failedOrder, 'failed payment attempt saved to admin orders')
    assert.equal(failedOrder.status, 'Failed')
  })

  test('with no email set up, buyer sign-in says so', { skip: !online && 'no database' }, async () => {
    const res = await call('POST', '/api/account/request-code', { body: { email: 'nobody@example.com' }, ip: '10.0.3.1' })
    // With no email set up, sign-in says so plainly instead of pretending
    assert.equal(res.statusCode, 503)
  })

  test('the payment server prices classes itself', { skip: !online && 'no database' }, async () => {
    const res = await call('POST', '/api/payments/create-order', { body: { classIds: ['not-a-class'], currency: 'INR', name: 'A', email: 'a@example.com' }, ip: '10.0.4.1' })
    assert.ok(res.statusCode >= 400)
  })

  test('a forged X-Forwarded-For does not get round the sign-in limit', { skip: !online && 'no database' }, async () => {
    let limited = false
    for (let i = 0; i < 12; i += 1) {
      const res = await call('POST', '/api/auth/login', {
        body: { email: 'admin@example.com', password: 'guess' },
        headers: { 'x-forwarded-for': `203.0.113.${i}` },
        ip: '10.9.9.9',
      })
      if (res.statusCode === 429) limited = true
    }
    assert.ok(limited)
  })

  test('collaboration proposals save to collaborations and the inbox', { skip: !online && 'no database' }, async () => {
    const missing = await call('POST', '/api/collaborations', {
      body: { name: 'Asha', email: 'asha@example.com', kind: 'Retreat' },
      ip: '10.0.5.1',
    })
    assert.equal(missing.statusCode, 400)

    const ok = await call('POST', '/api/collaborations', {
      body: {
        name: 'Asha',
        email: 'asha@example.com',
        kind: 'Retreat',
        timeline: 'Rishikesh, March 2027',
        proposal: 'Five-day movement retreat overlooking the river.',
      },
      ip: '10.0.5.2',
    })
    assert.equal(ok.statusCode, 200)
    const body = JSON.parse(ok.body)
    assert.equal(body.savedToDb, true)

    const adminData = JSON.parse((await asAdmin('GET', '/api/admin/data')).body).data
    assert.ok(adminData.collaborations.some((c) => c.email === 'asha@example.com' && c.kind === 'Retreat'))
    assert.ok(adminData.messages.some((m) => m.email === 'asha@example.com' && m.kind === 'collaboration'))
  })

  test('raw photo uploads reach photo storage as an intact Buffer', { skip: !online && 'no database' }, async () => {
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])
    const res = await asAdmin('POST', '/api/admin/photos', {
      body: webp,
      headers: { 'content-type': 'image/webp' },
    })
    const body = JSON.parse(res.body)
    assert.notEqual(res.statusCode, 400, `Expected Buffer not to be mangled before storePhoto, got: ${body.error}`)
    assert.match(String(body.error || ''), /Photo storage is not set up yet/i)
  })

  test('bunny storage photo listing requires auth and formats storage files when configured', { skip: !online && 'no database' }, async () => {
    const unauth = await call('GET', '/api/admin/photos/bunny')
    assert.equal(unauth.statusCode, 401)

    const saved = {
      BUNNY_STORAGE_ZONE: process.env.BUNNY_STORAGE_ZONE,
      BUNNY_STORAGE_KEY: process.env.BUNNY_STORAGE_KEY,
      BUNNY_STORAGE_CDN_HOST: process.env.BUNNY_STORAGE_CDN_HOST,
    }
    const realFetch = globalThis.fetch
    process.env.BUNNY_STORAGE_ZONE = 'soma-zone'
    process.env.BUNNY_STORAGE_KEY = 'secret-key'
    process.env.BUNNY_STORAGE_CDN_HOST = 'soma-cdn.b-cdn.net'
    globalThis.fetch = async (url) => {
      const s = String(url)
      if (s.endsWith('/soma-zone/photos/')) {
        return new Response(
          JSON.stringify([
            { Path: '/soma-zone/photos/', ObjectName: 'sunrise-tai-chi.webp', Length: 12345, LastChanged: '2026-12-20T10:00:00Z', IsDirectory: false },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    try {
      const res = await asAdmin('GET', '/api/admin/photos/bunny')
      assert.equal(res.statusCode, 200)
      const body = JSON.parse(res.body)
      assert.equal(body.ok, true)
      assert.equal(body.photos.length, 1)
      assert.equal(body.photos[0].src, 'https://soma-cdn.b-cdn.net/photos/sunrise-tai-chi.webp')
      assert.equal(body.photos[0].name, 'sunrise-tai-chi')
    } finally {
      globalThis.fetch = realFetch
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
    }
  })

  test('schedule API hides hidden and past dated events, and booking requests create bookings', { skip: !online && 'no database' }, async () => {
    await asAdmin('PUT', '/api/admin/records/schedule/live-future', {
      body: { id: 'live-future', kind: 'date', date: '2099-05-01', time: '07:00', title: 'Sunrise Tai Chi', format: 'Online', onSite: true },
    })
    await asAdmin('PUT', '/api/admin/records/schedule/live-past', {
      body: { id: 'live-past', kind: 'date', date: '2020-01-01', time: '07:00', title: 'Past Session', format: 'Online', onSite: true },
    })
    await asAdmin('PUT', '/api/admin/records/schedule/live-hidden', {
      body: { id: 'live-hidden', kind: 'weekly', day: 'Monday', time: '08:00', title: 'Hidden Weekly', format: 'Online', onSite: false },
    })
    const schedRes = await call('GET', '/api/schedule')
    assert.equal(schedRes.statusCode, 200)
    const sched = JSON.parse(schedRes.body)
    assert.ok(sched.some((s) => s.id === 'live-future'))
    assert.ok(!sched.some((s) => s.id === 'live-past'))
    assert.ok(!sched.some((s) => s.id === 'live-hidden'))

    const reqRes = await call('POST', '/api/send-email', {
      body: { subject: 'Join a weekly class | Field of Soma', request: 'Join a weekly class', class: 'Sunrise Tai Chi', name: 'Meera', email: 'meera@example.com' },
      ip: '10.0.6.1',
    })
    assert.equal(reqRes.statusCode, 200)
    const adminData = JSON.parse((await asAdmin('GET', '/api/admin/data')).body).data
    assert.ok(adminData.sessions.some((s) => s.email === 'meera@example.com' && s.sessionType === 'Group' && s.status === 'Requested'))
  })
})
