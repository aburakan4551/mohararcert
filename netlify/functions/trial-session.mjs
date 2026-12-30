import { json, refuse, isSameSite, readSession, closeSession, publicUser } from '../lib/trial.mjs'

// GET: who is signed in. DELETE: sign out.
export default async (req, context) => {
  const refused = refuse(context)
  if (refused) return refused
  if (req.method === 'DELETE' && isSameSite(req)) return json(200, { user: null }, { 'Set-Cookie': closeSession() })
  if (req.method !== 'GET') return json(403, { error: 'طلب غير مسموح' })

  const account = readSession(req)
  return json(200, { user: account ? publicUser(account) : null })
}

export const config = { path: '/api/trial/session' }
