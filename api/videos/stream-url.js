import { handleGetStreamUrl } from '../../backend/services/handlers.js'
import { runVercelEndpoint } from '../../backend/services/vercelAdapter.js'

export default runVercelEndpoint((body, req) => handleGetStreamUrl(body, req.headers), {
  methods: ['POST'],
})
