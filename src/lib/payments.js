import { site } from '../content/site'

// Payments go through Razorpay Checkout (UPI, Indian & international cards, net banking, wallets)
// with authoritative server-side order creation and cryptographic signature verification.
// Set VITE_RAZORPAY_KEY_ID in Vercel (plus server-side RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)
// to activate live payments. Without VITE_RAZORPAY_KEY_ID, checkout runs a labelled test mode.
const KEY = import.meta.env.VITE_RAZORPAY_KEY_ID
const MULTICURRENCY = import.meta.env.VITE_RAZORPAY_MULTICURRENCY === 'true'
const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'
const LOAD_TIMEOUT = 15000

export const paymentsLive = Boolean(KEY)
export const multiCurrencyEnabled = MULTICURRENCY

let loading = null

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true)
  loading ??= new Promise((resolve) => {
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timer)
      loading = null
      script.remove()
      resolve(false)
    }
    const timer = setTimeout(fail, LOAD_TIMEOUT)
    script.src = SCRIPT
    script.onload = () => {
      clearTimeout(timer)
      resolve(Boolean(window.Razorpay))
    }
    script.onerror = fail
    document.body.appendChild(script)
  })
  return loading
}

export const newOrderId = () => `SOMA-${Date.now().toString(36).toUpperCase()}`

async function createServerOrder({ classIds, currency, name, email }) {
  const res = await fetch('/api/payments/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ classIds, currency, name, email }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.ok || !data?.orderId) {
    throw new Error(data?.error || 'Could not initialize secure Razorpay order.')
  }
  return data
}

async function verifyServerPayment({
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  intentToken,
  classIds,
  currency,
  name,
  email,
}) {
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      intentToken,
      classIds,
      currency,
      name,
      email,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Payment verification failed. Contact support if charged.')
  }
  return data
}

// Resolves { ok: true, paymentId, orderId, accessToken, total, currency, mode } or { ok: false, reason }.
export async function pay({ classIds = [], currency = 'INR', name, email, method, description }) {
  if (!KEY) {
    await new Promise((resolve) => setTimeout(resolve, 1200))
    return { ok: true, paymentId: `test_${Date.now().toString(36)}`, mode: 'test' }
  }

  let serverOrder
  try {
    serverOrder = await createServerOrder({ classIds, currency, name, email })
  } catch (err) {
    return { ok: false, reason: err?.message || 'Unable to start secure payment session.' }
  }

  const loaded = await loadRazorpay()
  if (!loaded) return { ok: false, reason: 'Could not reach the payment service. Please try again.' }

  return new Promise((resolve) => {
    let settled = false
    let lastFailure = ''
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    try {
      const checkout = new window.Razorpay({
        key: serverOrder.keyId || KEY,
        order_id: serverOrder.orderId,
        amount: serverOrder.amount,
        currency: serverOrder.currency,
        name: site.name,
        description,
        prefill: { name, email, ...(method ? { method } : {}) },
        theme: { color: '#465942' },
        handler: async (response) => {
          try {
            const verified = await verifyServerPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              intentToken: serverOrder.intentToken,
              classIds,
              currency: serverOrder.currency,
              name,
              email,
            })
            finish({
              ok: true,
              orderId: verified.order?.id || serverOrder.orderId,
              classIds: verified.order?.classIds,
              paymentId: response.razorpay_payment_id,
              accessToken: verified.accessToken,
              total: verified.order?.total,
              currency: verified.order?.currency || serverOrder.currency,
              mode: 'razorpay',
            })
          } catch (err) {
            finish({
              ok: false,
              reason: err?.message || 'Payment verification failed. Please keep your payment ID and contact support.',
            })
          }
        },
        modal: { ondismiss: () => finish({ ok: false, reason: lastFailure || 'Payment was cancelled.' }) },
      })
      checkout.on('payment.failed', (response) => {
        lastFailure = response.error?.description || 'The payment did not go through.'
        fetch('/api/payments/failed', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            razorpay_order_id: response.error?.metadata?.order_id || serverOrder.orderId,
            razorpay_payment_id: response.error?.metadata?.payment_id || '',
            intentToken: serverOrder.intentToken,
            method,
            reason: lastFailure,
            name,
            email,
          }),
        }).catch(() => {})
      })
      checkout.open()
    } catch {
      finish({ ok: false, reason: 'The payment window could not open. Please try again.' })
    }
  })
}
