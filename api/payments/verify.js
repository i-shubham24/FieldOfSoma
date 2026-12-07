import { handleVerifyPaymentOrder } from '../../backend/services/handlers.js'
import { runVercelEndpoint } from '../../backend/services/vercelAdapter.js'

export default runVercelEndpoint((body) => handleVerifyPaymentOrder(body), {
  methods: ['POST'],
})
