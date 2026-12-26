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

const { handleVerifyPaymentOrder, handleResendOrderReceipt } = await import('../backend/services/handlers.js')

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
})
