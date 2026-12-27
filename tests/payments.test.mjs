// Payment confirmation: the classes a buyer gets must come from the server or from
// Razorpay, never from the browser. Runs with no database (an unreachable one, on purpose).
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { describe, test } from 'node:test'

process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unreachable'
process.env.ENTITLEMENT_SECRET = 'entitlement-test-secret-entitlement-test-secret'
process.env.RAZORPAY_KEY_ID = 'rzp_test_key'
process.env.RAZORPAY_KEY_SECRET = 'razorpay-test-secret'
process.env.SMTP_USER = ''
process.env.SMTP_PASS = ''
process.env.NODE_ENV = 'test'
delete process.env.VERCEL

const { handleCreatePaymentOrder, handleGetStreamUrl, handleVerifyPaymentOrder, handleResendOrderReceipt } = await import('../backend/services/handlers.js')

const sign = (orderId, paymentId) =>
  crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex')

describe('payment confirmation', () => {
  test('without a signed intent, the classes come from Razorpay, not the browser', async () => {
    const realFetch = globalThis.fetch
    // Razorpay says this order was for one class at ₹600
    globalThis.fetch = async (url) => {
      assert.match(String(url), /\/v1\/orders\/order_Paid1$/)
      return new Response(
        JSON.stringify({ id: 'order_Paid1', amount: 60000, currency: 'INR', notes: { classIds: 'neck-shoulder-freedom' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    try {
      const result = await handleVerifyPaymentOrder({
        razorpay_order_id: 'order_Paid1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: sign('order_Paid1', 'pay_1'),
        // The browser asks for every class
        classIds: ['neck-shoulder-freedom', 'grounding-flow', 'spine-stories'],
        email: 'a@example.com',
        name: 'A',
      })
      assert.equal(result.ok, true)
      assert.deepEqual(result.order.classIds, ['neck-shoulder-freedom'])
      assert.equal(result.order.total, 600)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('if Razorpay cannot be reached and there is no intent, nothing is unlocked', async () => {
    const realFetch = globalThis.fetch
    globalThis.fetch = async () => new Response('{}', { status: 500 })
    try {
      const result = await handleVerifyPaymentOrder({
        razorpay_order_id: 'order_Paid2',
        razorpay_payment_id: 'pay_2',
        razorpay_signature: sign('order_Paid2', 'pay_2'),
        classIds: ['grounding-flow'],
        email: 'a@example.com',
      })
      assert.equal(result.ok, false)
      assert.equal(result.accessToken, undefined)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('resending order access refuses unpaid orders and missing email config', async () => {
    assert.equal((await handleResendOrderReceipt(null)).status, 404)
    assert.equal((await handleResendOrderReceipt({ id: 'SOMA_1', status: 'Failed', email: 'a@example.com' })).status, 400)
    assert.equal((await handleResendOrderReceipt({ id: 'SOMA_2', status: 'Paid', email: 'a@example.com' })).status, 503)
  })

  test('ignores client-manipulated price/total/amount when creating a Razorpay order', async () => {
    const realFetch = globalThis.fetch
    let sentBody = null
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), 'https://api.razorpay.com/v1/orders')
      sentBody = JSON.parse(init.body)
      return new Response(JSON.stringify({ id: 'order_TamperCheck', amount: sentBody.amount, currency: sentBody.currency }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    try {
      const created = await handleCreatePaymentOrder({
        classIds: ['neck-shoulder-freedom'],
        currency: 'INR',
        email: 'Buyer@Example.com',
        name: 'Buyer',
        // Attacker attempts to override price/amount/total/discount
        total: 1,
        amount: 100,
        price: 0,
        priceValue: 1,
      })
      assert.equal(created.ok, true)
      assert.equal(sentBody.amount, 60000, 'Razorpay receives canonical 600 INR = 60000 paise')
      assert.equal(sentBody.currency, 'INR')
      assert.equal(sentBody.notes.customerEmail, 'buyer@example.com')
      assert.equal(created.total, 600)
      assert.equal(created.amount, 60000)

      // Attacker cannot reuse another user's signed intentToken with a different buyer email
      const steal = await handleVerifyPaymentOrder({
        razorpay_order_id: 'order_TamperCheck',
        razorpay_payment_id: 'pay_steal',
        razorpay_signature: sign('order_TamperCheck', 'pay_steal'),
        intentToken: created.intentToken,
        email: 'attacker@evil.com',
        name: 'Attacker',
      })
      assert.equal(steal.ok, false)
      assert.equal(steal.status, 403)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('rejects forged signatures, mismatched order IDs, underpaid Razorpay orders, and currency swaps', async () => {
    const forged = await handleVerifyPaymentOrder({
      razorpay_order_id: 'order_Forged',
      razorpay_payment_id: 'pay_Forged',
      razorpay_signature: 'deadbeef',
      email: 'a@example.com',
    })
    assert.equal(forged.ok, false)
    assert.equal(forged.status, 401)

    const realFetch = globalThis.fetch
    // Underpaid Razorpay fallback order (1 INR instead of 600 INR)
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          id: 'order_Underpaid',
          amount: 100,
          amount_paid: 100,
          currency: 'INR',
          notes: { classIds: 'neck-shoulder-freedom', customerEmail: 'a@example.com' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    try {
      const underpaid = await handleVerifyPaymentOrder({
        razorpay_order_id: 'order_Underpaid',
        razorpay_payment_id: 'pay_Underpaid',
        razorpay_signature: sign('order_Underpaid', 'pay_Underpaid'),
        email: 'a@example.com',
      })
      assert.equal(underpaid.ok, false)
      assert.equal(underpaid.status, 402)
      assert.equal(underpaid.accessToken, undefined)
    } finally {
      globalThis.fetch = realFetch
    }

    // Wrong currency in Razorpay fallback order (trying to pay 9 INR claiming USD)
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          id: 'order_CurrencySwap',
          amount: 900,
          amount_paid: 900,
          currency: 'INR',
          notes: { classIds: 'neck-shoulder-freedom' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    try {
      const swapped = await handleVerifyPaymentOrder({
        razorpay_order_id: 'order_CurrencySwap',
        razorpay_payment_id: 'pay_CurrencySwap',
        razorpay_signature: sign('order_CurrencySwap', 'pay_CurrencySwap'),
        email: 'a@example.com',
      })
      assert.equal(swapped.ok, false)
      assert.equal(swapped.status, 402)
    } finally {
      globalThis.fetch = realFetch
    }
  })

  test('video stream refuses unauthenticated orderId+email without a signed token or buyer session', async () => {
    const blocked = await handleGetStreamUrl({
      classId: 'neck-shoulder-freedom',
      lessonId: '',
      orderId: 'SOMA_order_123',
      email: 'victim@example.com',
    })
    assert.equal(blocked.ok, false)
    assert.equal(blocked.status, 401)
  })
})
