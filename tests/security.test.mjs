// Security checks on the pieces that guard money, video access and the admin. They need no
// database or network. Run with `npm test` (all tests) or `npm run audit` (these, plus a
// scan of the built site for leaked secrets).
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

process.env.ENTITLEMENT_SECRET = 'entitlement-test-secret-entitlement-test-secret'
process.env.RAZORPAY_KEY_ID = 'rzp_test_key'
process.env.RAZORPAY_KEY_SECRET = 'razorpay-test-secret'
process.env.RAZORPAY_WEBHOOK_SECRET = 'razorpay-webhook-secret'
process.env.BUNNY_STREAM_LIBRARY_ID = '987654'
process.env.BUNNY_STREAM_TOKEN_KEY = 'bunny-token-key'
process.env.NODE_ENV = 'test'
delete process.env.VERCEL

const { sanitizePayload } = await import('../backend/middleware/sanitize.js')
const { hashPassword, passwordMode } = await import('../backend/middleware/auth.js')
const razorpay = await import('../backend/services/razorpay.js')
const { signBunnyEmbedUrl } = await import('../backend/services/bunny.js')
const { sniffAudio, sniffImage } = await import('../backend/services/photos.js')
const { bookingRecordFromRequest, catalogFromClasses, expandPurchasedClassIds, hasPublishedBunnyVideo } = await import('../backend/services/records.js')

const CATALOG = {
  'neck-shoulder-freedom': { title: 'Neck and Shoulder Freedom', priceInr: 600, priceUsd: 8 },
  'grounding-flow': { title: 'Grounding Flow', priceInr: 700, priceUsd: 9 },
  'not-priced': { title: 'Draft class', priceInr: 0 },
}

describe('prices come from the server', () => {
  test('the total is worked out from the catalogue, not the browser', () => {
    const result = razorpay.computeServerOrderTotal(['neck-shoulder-freedom', 'grounding-flow', 'grounding-flow'], 'INR', CATALOG)
    assert.equal(result.ok, true)
    assert.equal(result.total, 1300, 'duplicates count once')
    assert.equal(result.amountSubunits, 130000)
  })

  test('unknown, unpriced or empty selections are refused', () => {
    assert.equal(razorpay.computeServerOrderTotal(['made-up'], 'INR', CATALOG).ok, false)
    assert.equal(razorpay.computeServerOrderTotal(['not-priced'], 'INR', CATALOG).ok, false)
    assert.equal(razorpay.computeServerOrderTotal([], 'INR', CATALOG).ok, false)
    assert.equal(razorpay.computeServerOrderTotal('neck-shoulder-freedom', 'INR', CATALOG).ok, false)
  })

  test('long multi-class carts pack across Razorpay note chunks without truncating slugs', () => {
    const manyIds = Array.from({ length: 15 }, (_, i) => `very-long-class-slug-number-${String(i + 1).padStart(2, '0')}`)
    const notes = razorpay.packClassIdNotes(manyIds)
    assert.ok(notes.classIds.length <= 250)
    assert.ok(notes.classIds_1, 'overflow classIds split into secondary note field')
    assert.deepEqual(razorpay.readClassIdNotes(notes), manyIds)
  })

  test('bundles price as a bundle and expand to unlock all included classes', () => {
    const docs = [
      { id: 'c1', title: 'Class 1', status: 'Published', priceValue: 600, video: { bunnyVideoId: '11111111-1111-4111-8111-111111111111' } },
      { id: 'c2', title: 'Class 2', status: 'Published', priceValue: 700, video: { bunnyVideoId: '22222222-2222-4222-8222-222222222222' } },
      { id: 'b1', kind: 'bundle', title: 'Two Class Bundle', status: 'Published', priceValue: 1000, bundleClassIds: ['c1', 'c2'] },
      { id: 'b-short', kind: 'bundle', title: 'One Class Bundle', status: 'Published', priceValue: 500, bundleClassIds: ['c1'] },
    ]
    assert.equal(hasPublishedBunnyVideo(docs[2], docs), true)
    assert.equal(hasPublishedBunnyVideo(docs[3], docs), false)
    const catalog = catalogFromClasses(docs)
    assert.ok(catalog.b1)
    assert.equal(catalog['b-short'], undefined)
    const priced = razorpay.computeServerOrderTotal(['b1'], 'INR', catalog)
    assert.equal(priced.ok, true)
    assert.equal(priced.total, 1000)
    const expanded = expandPurchasedClassIds(priced.classIds, catalog)
    assert.deepEqual(expanded.classIds, ['c1', 'c2'])
    assert.deepEqual(expanded.bundleIds, ['b1'])
  })

  test('booking requests detect 1:1 vs group sessions', () => {
    const priv = bookingRecordFromRequest({ name: 'Asha', email: 'asha@example.com', request: 'Private session', practice: 'Tai Chi', format: 'Online' }, 10)
    assert.equal(priv.sessionType, '1:1')
    assert.equal(priv.status, 'Requested')
    const grp = bookingRecordFromRequest({ name: 'Rohan', email: 'rohan@example.com', request: 'Join a weekly class', class: 'Tai Chi, Wednesday 6:30 pm' }, 11)
    assert.equal(grp.sessionType, 'Group')
    assert.equal(grp.practice, 'Tai Chi, Wednesday 6:30 pm')
  })
})

describe('payments cannot be faked', () => {
  test('a payment signature must match the secret', () => {
    const signature = crypto.createHmac('sha256', 'razorpay-test-secret').update('order_1|pay_1').digest('hex')
    assert.equal(razorpay.verifyRazorpayPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature }), true)
    assert.equal(razorpay.verifyRazorpayPaymentSignature({ orderId: 'order_1', paymentId: 'pay_2', signature }), false)
    assert.equal(razorpay.verifyRazorpayPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: 'forged' }), false)
  })

  test('a webhook must be signed', () => {
    const body = JSON.stringify({ event: 'payment.captured' })
    const good = crypto.createHmac('sha256', 'razorpay-webhook-secret').update(body).digest('hex')
    assert.equal(razorpay.verifyRazorpayWebhookSignature(body, good).ok, true)
    assert.equal(razorpay.verifyRazorpayWebhookSignature(body, 'forged').ok, false)
    assert.equal(razorpay.verifyRazorpayWebhookSignature(`${body} `, good).ok, false)
  })
})

describe('video access', () => {
  const token = razorpay.issueEntitlementToken({ orderId: 'SOMA-1', paymentId: 'pay_1', email: 'a@example.com', classIds: ['neck-shoulder-freedom'], total: 600 })

  test('a token opens only the classes it was issued for', () => {
    assert.equal(razorpay.verifyEntitlementToken(token, 'neck-shoulder-freedom').valid, true)
    assert.equal(razorpay.verifyEntitlementToken(token, 'grounding-flow').valid, false)
  })

  test('a changed token is refused', () => {
    const [body, sig] = token.split('.')
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString())
    payload.classIds.push('grounding-flow')
    const forged = `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${sig}`
    assert.equal(razorpay.verifyEntitlementToken(forged, 'grounding-flow').valid, false)
    assert.equal(razorpay.verifyEntitlementToken(`${token}x`, 'neck-shoulder-freedom').valid, false)
  })

  test('video IDs cannot walk the file system, and links are signed', () => {
    assert.equal(signBunnyEmbedUrl('../../etc/passwd'), null)
    const url = signBunnyEmbedUrl('abc12345-6789-4def-8123-456789abcdef')
    assert.ok(url.startsWith('https://iframe.mediadelivery.net/embed/987654/'))
    assert.match(url, /token=/)
    assert.match(url, /expires=/)
  })
})

describe('input', () => {
  test('database operators and prototype keys are stripped', () => {
    const clean = sanitizePayload(JSON.parse('{"name":"Asha","$where":"1","__proto__":{"admin":true},"nested":{"$gt":"","ok":"yes"}}'))
    assert.equal(clean.$where, undefined)
    assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false)
    assert.equal(clean.nested.$gt, undefined)
    assert.equal(clean.nested.ok, 'yes')
    assert.equal({}.admin, undefined)
    const buf = Buffer.from([1, 2, 3])
    assert.equal(Buffer.isBuffer(sanitizePayload(buf)), true)
  })

  test('only real photos are accepted', () => {
    assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpg')
    assert.equal(sniffImage(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])), 'webp')
    assert.equal(sniffImage(Buffer.from('<?php echo "hi"; ?>')), null)
  })

  test('only real audio files are accepted', () => {
    assert.equal(sniffAudio(Buffer.concat([Buffer.from('ID3'), Buffer.alloc(12)])), 'mp3')
    assert.equal(sniffAudio(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE')])), 'wav')
    assert.equal(sniffAudio(Buffer.from('<?php echo "hi"; ?>')), null)
  })
})

describe('admin sign-in', () => {
  test('a stored password hash is salted', () => {
    const a = hashPassword('same password')
    const b = hashPassword('same password')
    assert.notEqual(a, b)
    assert.match(a, /^[0-9a-f]{32}:[0-9a-f]{128}$/)
  })

  test('production never accepts a plain password', () => {
    const saved = { ...process.env }
    process.env.NODE_ENV = 'production'
    process.env.ADMIN_PASSWORD = 'plain-text'
    process.env.ADMIN_PASSWORD_HASH = ''
    assert.equal(passwordMode(), '')
    Object.assign(process.env, saved)
  })

  test('no password is written into the code', () => {
    const auth = readFileSync(new URL('../backend/middleware/auth.js', import.meta.url), 'utf8')
    assert.doesNotMatch(auth, /fieldofsoma20\d\d/i)
  })
})

// After `npm run build`: no secret value ended up in the files sent to browsers. (Their
// names may appear: the admin's Settings page says which ones to add.)
describe('built site', () => {
  const dist = new URL('../dist/assets/', import.meta.url)
  const built = existsSync(dist)
  test('no server secret is in the browser code', { skip: !built && 'run npm run build first' }, () => {
    const names = ['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'MONGODB_URI', 'SMTP_PASS', 'ENTITLEMENT_SECRET', 'BUNNY_STREAM_API_KEY', 'BUNNY_STORAGE_KEY', 'ADMIN_PASSWORD', 'CAL_WEBHOOK_SECRET', 'BUTTONDOWN_API_KEY']
    const values = names.map((name) => process.env[name]).filter((value) => value && value.length >= 8)
    for (const file of readdirSync(dist).filter((f) => f.endsWith('.js'))) {
      const text = readFileSync(new URL(file, dist), 'utf8')
      for (const value of values) assert.equal(text.includes(value), false, `a secret value appears in ${file}`)
      assert.doesNotMatch(text, /mongodb(\+srv)?:\/\//, `a database address appears in ${file}`)
    }
  })
})
