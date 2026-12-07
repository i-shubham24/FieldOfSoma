// Makes the value for ADMIN_PASSWORD_HASH, so the password itself is never stored anywhere:
//   npm run admin:password
// Type the password when asked (it is not shown), then paste the printed line into
// Vercel → Settings → Environment Variables as ADMIN_PASSWORD_HASH.
import readline from 'node:readline'
import { hashPassword } from '../backend/middleware/auth.js'

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
const ask = (question) =>
  new Promise((resolve) => {
    // Hide what is typed
    rl._writeToOutput = (text) => rl.output.write(text.includes(question) ? text : '')
    rl.question(question, (answer) => {
      rl.output.write('\n')
      resolve(answer)
    })
  })

const first = await ask('New admin password: ')
const second = await ask('Type it again: ')
rl.close()

if (first !== second) {
  console.error('The two passwords are different. Nothing was made.')
  process.exit(1)
}
if (first.length < 12) {
  console.error('Please use at least 12 characters. A short sentence works well.')
  process.exit(1)
}
console.log(`\nADMIN_PASSWORD_HASH=${hashPassword(first)}\n`)
