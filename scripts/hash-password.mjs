// Prints the VITE_LOGIN_PASSWORD_HASH line for a password typed at the prompt (npm run hash-password).
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'

const ITERATIONS = 600000
const rl = createInterface({ input: process.stdin, output: process.stderr })
const password = await rl.question('Password: ')
rl.close()

if (password.length < 12) {
  console.error('Use at least 12 characters: the hash is public in the built site.')
  process.exit(1)
}

const salt = randomBytes(16)
const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256')
console.log(`VITE_LOGIN_PASSWORD_HASH=${ITERATIONS}:${salt.toString('base64')}:${hash.toString('base64')}`)
