// Local backend: `npm run backend` serves the same app as the Vercel function, on port 3001.
// Vite (npm run dev) forwards /api to it.
import { getApp } from './app.js'
import { connectToDatabase, isDbConnected } from './config/db.js'
import { smtpConfigured } from './mailer.js'
import { passwordMode } from './middleware/auth.js'
import { seedDatabaseIfEmpty } from './services/seed.js'

const PORT = Number(process.env.PORT) || 3001
const HOST = process.env.HOST || '127.0.0.1'

try {
  await connectToDatabase()
  await seedDatabaseIfEmpty()
  const app = await getApp()
  await app.listen({ port: PORT, host: HOST })
  console.log(`
Field of Soma backend on http://localhost:${PORT}
  Database: ${isDbConnected() ? 'connected' : 'offline'}
  Email:    ${smtpConfigured() ? 'configured' : 'missing SMTP_USER / SMTP_PASS'}
  Sign-in:  ${passwordMode() || 'not set up (add ADMIN_PASSWORD to .env.local)'}
`)
} catch (err) {
  console.error(err)
  process.exit(1)
}
