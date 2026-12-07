import { handleCreateUploadUrl } from '../../backend/services/handlers.js'
import { runVercelEndpoint } from '../../backend/services/vercelAdapter.js'

export default runVercelEndpoint((body, req) => handleCreateUploadUrl(body, req.headers), {
  methods: ['POST'],
})
