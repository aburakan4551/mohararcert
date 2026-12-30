import { json, refuse, isSameSite, readSession, publicUser, trialUsers } from '../lib/trial.mjs'
import { withEngine } from '../lib/engine.mjs'
import { actions } from '../lib/actions.mjs'
import { packWire, unpackWire } from '../../src/services/wire.js'

// The trial's data and approvals. The body names one action; see ../lib/actions.mjs.
export default async (req, context) => {
  const refused = refuse(context)
  if (refused) return refused
  if (req.method !== 'POST' || !isSameSite(req)) return json(403, { error: 'طلب غير مسموح' })

  let action, args
  try {
    const body = await req.json()
    action = body.action
    args = unpackWire(body)
  } catch { /* handled below */ }
  if (typeof action !== 'string' || !Array.isArray(args)) return json(400, { error: 'طلب غير صالح' })

  // Counts only, for the sign-in page
  if (action === 'certificates.stats') {
    return json(200, packWire(await withEngine(null, trialUsers(), engine => engine.certificates.stats())))
  }

  const account = readSession(req)
  if (!account) return json(403, { error: 'انتهت الجلسة. سجّل الدخول من جديد.', signedOut: true })
  const user = publicUser(account)
  const [roles, run] = Object.hasOwn(actions, action) ? actions[action] : []
  if (!run) return json(400, { error: 'طلب غير معروف' })
  if (!roles.includes(user.role)) return json(403, { error: 'ليست لديك صلاحية تنفيذ هذا الإجراء' })

  try {
    return json(200, packWire(await withEngine(user, trialUsers(), engine => run(engine, user, ...args))))
  } catch (error) {
    return json(422, { error: error?.message || 'تعذر تنفيذ الطلب' })
  }
}

export const config = { path: '/api/trial/data' }
