import { handlePaymentWebhook } from '../../backend/services/handlers.js'

// Disable automatic body parsing so HMAC-SHA256 verification checks the exact raw payload bytes
export const config = {
  api: {
    bodyParser: false,
  },
}

async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body
  const chunks = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' })
  }

  try {
    const rawBodyString = await readRawBody(req)
    const parsedBody = rawBodyString ? JSON.parse(rawBodyString) : {}
    const signature = req.headers['x-razorpay-signature'] || ''

    const result = await handlePaymentWebhook({
      rawBodyString,
      parsedBody,
      signature,
    })

    const status = result.status || (result.ok ? 200 : 400)
    const payload = { ...result }
    delete payload.status
    return res.status(status).json(payload)
  } catch (err) {
    console.error('[Razorpay Webhook Error]:', err?.message || err)
    return res.status(400).json({ ok: false, error: 'Invalid webhook payload' })
  }
}
