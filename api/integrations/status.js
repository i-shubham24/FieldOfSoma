import { getIntegrationStatus } from '../../backend/services/handlers.js'
import { runVercelEndpoint } from '../../backend/services/vercelAdapter.js'

export default runVercelEndpoint((_body, req) => getIntegrationStatus(req.headers), {
  methods: ['GET'],
  skipOriginCheck: true,
})
