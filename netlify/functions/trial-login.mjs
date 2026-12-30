import { json, refuse, isSameSite, checkPassword, isExpired, openSession, publicUser } from '../lib/trial.mjs'

export default async (req, context) => {
  const refused = refuse(context)
  if (refused) return refused
  if (req.method !== 'POST' || !isSameSite(req)) return json(403, { error: 'طلب غير مسموح' })

  let username, password
  try {
    const text = await req.text()
    if (text.length <= 1000) ({ username, password } = JSON.parse(text))
  } catch { /* handled below */ }
  if (typeof username !== 'string' || typeof password !== 'string') return json(400, { error: 'طلب غير صالح' })

  const account = await checkPassword(username.trim().toLowerCase(), password)
  if (!account) return json(403, { error: 'اسم المستخدم أو كلمة المرور غير صحيحة' })
  if (isExpired(account)) return json(403, { error: 'انتهت صلاحية هذا الحساب التجريبي' })
  return json(200, { user: publicUser(account) }, { 'Set-Cookie': openSession(account) })
}

export const config = {
  path: '/api/trial/login',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] }
}
