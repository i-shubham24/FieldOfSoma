// One-time setup for a new database (for example MongoDB Atlas before going live):
//   MONGODB_URI="mongodb+srv://..." npm run db:setup
// Creates the indexes and copies in the site's own content (classes, writing, testimonials,
// schedule, photos, profile and policies). It never adds sample people, orders or messages,
// and never overwrites anything already there.
import { closeDatabase, connectToDatabase, isDbConnected } from '../backend/config/db.js'
import { seedSiteContent } from '../backend/services/seed.js'

await connectToDatabase()
if (!isDbConnected()) {
  console.error('Could not reach the database. Check MONGODB_URI, and that Atlas allows this computer\'s IP address.')
  process.exit(1)
}
const report = await seedSiteContent()
console.log(report.length ? `Added ${report.join(', ')}.` : 'Nothing to add: the database already has the site content.')
await closeDatabase()
