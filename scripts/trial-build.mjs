// Vite plugin for the trial build: keeps real names, accounts, signature images and the browser database out of it.
// The build fails if any of them is still present.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const REPLACE = [
  ['منصور بن سالم الرشيدي', 'اسم المدير العام (تجريبي)'],
  ['أحمد بن محمد السويلم', 'اسم المساعد (تجريبي)'],
  ['أحمد بن مريح العنزي', 'اسم المساعد (تجريبي)'],
  ['محمد بن عبد الله العتيبي', 'مستفيد تجريبي'],
  ['سلمان الرويلي', 'منشئ تجريبي'],
  ['يوسف العنزي', 'مستخدم تجريبي'],
  ['@moh.gov.sa', '@trial.test']
]
const FORBIDDEN = [...REPLACE.map(([name]) => name), 'aalanazi142', 'توقيع تجريبي', 'ختم تجريبي']

export const trialBuild = () => {
  let outDir
  return {
    name: 'trial-build',
    enforce: 'pre',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir) },
    transform(code, id) {
      if (!/[\\/]src[\\/].*\.jsx?$/.test(id)) return null
      // The trial has no database in the browser: its engine and data stay on the server
      if (/providers[\\/]local\.provider\.js$/.test(id)) return { code: 'export const localProvider = null', map: null }
      const next = REPLACE.reduce((text, [from, to]) => text.replaceAll(from, to), code)
      return next === code ? null : { code: next, map: null }
    },
    closeBundle() {
      for (const entry of readdirSync(outDir, { recursive: true, withFileTypes: true })) {
        const file = path.join(entry.parentPath, entry.name)
        if (!entry.isFile() || !/\.(js|css|html)$/.test(file)) continue
        const text = readFileSync(file, 'utf8')
        const found = FORBIDDEN.find(item => text.includes(item))
        if (found) throw new Error(`Trial build stopped: "${found}" is still in ${path.relative(outDir, file)}`)
      }
    }
  }
}
