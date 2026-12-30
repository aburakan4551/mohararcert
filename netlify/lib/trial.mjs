// Server side of the managers' trial. Runs only on Netlify, never in the browser.
//
// Secrets (Netlify environment variables, Deploy Previews only, see .env.example):
//   TRIAL_ACCOUNTS        username;ROLE;last day;iterations:salt:hash   (comma separated)
//   TRIAL_SESSION_SECRET  key that signs the session cookie
import { createHmac, pbkdf2 as pbkdf2Callback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const pbkdf2 = promisify(pbkdf2Callback)
const COOKIE = '__Host-trial'
const SESSION_HOURS = 8

// The ids are the ones notifications are addressed to
const PROFILES = {
  CREATOR: { id: 'usr-1', name: 'منشئ المعاملات (تجريبي)' },
  ASSISTANT_MANAGER: { id: 'usr-2', name: 'مساعد المدير العام (تجريبي)' },
  GENERAL_MANAGER: { id: 'usr-3', name: 'المدير العام (تجريبي)' },
  SUPER_ADMIN: { id: 'usr-4', name: 'مدير النظام (تجريبي)' }
}

const accounts = () => (process.env.TRIAL_ACCOUNTS || '').split(',').map(entry => {
  const [username, role, lastDay, hash] = entry.trim().split(';')
  const expires = Date.parse(`${lastDay}T23:59:59+03:00`)
  return { username, role, hash, expires }
}).filter(a => a.username && PROFILES[a.role] && a.hash && a.expires)

const secret = () => {
  const value = process.env.TRIAL_SESSION_SECRET || ''
  return value.length >= 32 ? value : null
}

const safeEqual = (a, b) => a.length === b.length && timingSafeEqual(a, b)

// Never answer 401 here: the browser would drop the link password of preview-gate.js and ask again
export const json = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers }
})

/** A response when the trial may not run here, or null. Everything but a Deploy Preview is refused. */
export const refuse = (context) => {
  if (context?.deploy?.context !== 'deploy-preview') return json(404, { error: 'Not found' })
  if (!accounts().length || !secret()) return json(503, { error: 'لم تُضبط حسابات التجربة على الخادم' })
  return null
}

/** Only pages of this same site may sign in or out. */
export const isSameSite = (req) => {
  try {
    return new URL(req.headers.get('origin')).host === new URL(req.url).host
  } catch {
    return false
  }
}

const DUMMY = `600000:${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`

/** The account, or null. An unknown name costs the same time as a wrong password. */
export const checkPassword = async (username, password) => {
  const account = accounts().find(a => a.username === username)
  const [iterations, salt, expected] = (account?.hash || DUMMY).split(':')
  const hash = await pbkdf2(password, Buffer.from(salt, 'base64'), Number(iterations), 32, 'sha256')
  return safeEqual(hash, Buffer.from(expected, 'base64')) && account ? account : null
}

export const isExpired = (account) => Date.now() > account.expires

// The password hash is part of the signature: changing a password ends its open sessions
const sign = (payload, account) => createHmac('sha256', secret()).update(`${payload}.${account.hash}`).digest()

const cookie = (value, seconds) => `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`

export const openSession = (account) => {
  const until = Math.min(Date.now() + SESSION_HOURS * 3600000, account.expires)
  const payload = Buffer.from(JSON.stringify({ u: account.username, exp: until })).toString('base64url')
  return cookie(`${payload}.${sign(payload, account).toString('base64url')}`, Math.floor((until - Date.now()) / 1000))
}

export const closeSession = () => cookie('', 0)

/** The signed-in account. Its role always comes from the server's list, never from the request. */
export const readSession = (req) => {
  const value = (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
  const [payload, signature] = (value || '').split('.')
  if (!payload || !signature) return null
  try {
    const { u, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString())
    const account = accounts().find(a => a.username === u)
    if (!account || !safeEqual(sign(payload, account), Buffer.from(signature, 'base64url'))) return null
    return Date.now() < exp && !isExpired(account) ? account : null
  } catch {
    return null
  }
}

/** All trial people, for the engine on the server only. */
export const trialUsers = () => accounts().map(publicUser)

/** What the browser may know: the signed-in person only. */
export const publicUser = ({ username, role }) => ({ ...PROFILES[role], email: username, role })
