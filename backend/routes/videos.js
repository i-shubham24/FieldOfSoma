import {
  getIntegrationStatus,
  handleCreateUploadUrl,
  handleGetStreamUrl,
} from '../services/handlers.js'

function sendResult(reply, result) {
  const status = result?.status || (result?.ok === false ? 400 : 200)
  const payload = result && typeof result === 'object' ? { ...result } : { ok: true }
  delete payload.status
  reply.status(status)
  return payload
}

export default async function videosRoutes(fastify) {
  // Issued only after entitlement/purchase token verification (or admin authorization)
  fastify.post('/videos/stream-url', async (request, reply) => {
    const result = await handleGetStreamUrl(request.body, request.headers)
    return sendResult(reply, result)
  })

  // Admin-only presigned TUS upload parameters for Bunny.net Stream
  fastify.post('/videos/upload-url', async (request, reply) => {
    const result = await handleCreateUploadUrl(request.body, request.headers)
    return sendResult(reply, result)
  })

  // Non-secret integration readiness booleans for Admin Settings
  fastify.get('/integrations/status', async (request, reply) => {
    const result = getIntegrationStatus(request.headers)
    return sendResult(reply, result)
  })
}
