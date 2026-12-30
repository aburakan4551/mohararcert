// Creates the trial accounts and secrets (npm run trial-accounts -- <folder> [days]).
// Everything goes to a folder outside the project; no password is printed or kept in the repository.
import { randomInt, randomBytes, pbkdf2Sync } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROLES = [
  ['creator', 'CREATOR', 'منشئ المعاملات'],
  ['assistant', 'ASSISTANT_MANAGER', 'مساعد المدير العام'],
  ['manager', 'GENERAL_MANAGER', 'المدير العام'],
  ['admin', 'SUPER_ADMIN', 'مدير النظام']
]
const ITERATIONS = 600000
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const folder = process.argv[2] && path.resolve(process.argv[2])
const days = Number(process.argv[3] || 14)

const relative = folder && path.relative(root, folder)
if (!folder || !(days > 0) || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
  console.error('Usage: npm run trial-accounts -- <folder outside the project> [days]')
  process.exit(1)
}
if (existsSync(path.join(folder, 'netlify-secrets.env'))) {
  console.error('This folder already holds trial accounts. Choose another folder.')
  process.exit(1)
}

const end = new Date(Date.now() + days * 86400000)
const lastDay = [end.getFullYear(), end.getMonth() + 1, end.getDate()].map(n => String(n).padStart(2, '0')).join('-')
const pick = (length) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
const newPassword = () => [pick(5), pick(5), pick(5), pick(5)].join('-')
const write = (name, text) => writeFileSync(path.join(folder, name), text)

mkdirSync(folder, { recursive: true })
const accounts = ROLES.map(([key, role, label]) => {
  const username = `${key}-${pick(5).toLowerCase()}@trial.test`
  const password = newPassword()
  const salt = randomBytes(16)
  const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256')
  write(`${key}.txt`, `\uFEFFحساب تجريبي لمنصة الشهادات

الدور: ${label}
اسم المستخدم: ${username}
كلمة المرور: ${password}
صالح حتى: ${lastDay}

- الحساب شخصي ومؤقت، فلا تشاركه مع غيرك.
- استخدم أسماء وبيانات تجريبية فقط، ولا ترفع توقيعاً أو ختماً رسمياً.
- ما تُدخله يُحفظ في متصفحك فقط، ولا يظهر على أجهزة الآخرين.
`)
  return `${username};${role};${lastDay};${ITERATIONS}:${salt.toString('base64')}:${hash.toString('base64')}`
})

const sitePassword = newPassword()
write('preview-link.txt', `\uFEFFرابط معاينة منصة الشهادات

الرابط: (يُضاف بعد النشر)
عند فتح الرابط يطلب المتصفح:
اسم المستخدم: trial
كلمة المرور: ${sitePassword}

بعدها سجّل الدخول بحسابك الذي يصلك في رسالة منفصلة.
`)
write('netlify-secrets.env', [
  `TRIAL_ACCOUNTS=${accounts.join(',')}`,
  `TRIAL_SESSION_SECRET=${randomBytes(32).toString('hex')}`,
  `TRIAL_SITE_PASSWORD=${sitePassword}`
].join('\n') + '\n')
console.log(`${accounts.length} accounts, valid until ${lastDay}. Files written to ${folder}`)
