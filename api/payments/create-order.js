import { handleCreatePaymentOrder } from '../../backend/services/handlers.js'
import { runVercelEndpoint } from '../../backend/services/vercelAdapter.js'

export default runVercelEndpoint((body) => handleCreatePaymentOrder(body), {
  methods: ['POST'],
})
