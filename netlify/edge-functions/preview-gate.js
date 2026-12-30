// Password for the whole preview site: runs on Netlify before any page, file or function is served.
// The production site passes through untouched. Without a configured password a preview stays closed.
const USERNAME = 'trial'

const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

const sameText = async (a, b) => {
  const [x, y] = await Promise.all([digest(a), digest(b)])
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0
}

export default async (request, context) => {
  if (['production', 'dev'].includes(context.deploy.context)) return

  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }
  const password = Netlify.env.get('TRIAL_SITE_PASSWORD') || ''
  if (password.length < 12) return new Response('المعاينة مغلقة: لم تُضبط كلمة مرور الرابط', { status: 503, headers })

  const expected = `Basic ${btoa(`${USERNAME}:${password}`)}`
  if (await sameText(request.headers.get('authorization') || '', expected)) return

  return new Response('هذه المعاينة محمية بكلمة مرور', {
    status: 401,
    headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Preview", charset="UTF-8"' }
  })
}

export const config = { path: '/*', onError: 'fail' }
