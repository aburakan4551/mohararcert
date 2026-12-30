// Every request a browser may make, who may make it, and what is taken from it.
// The acting person always comes from the signed session. Anything not listed is refused.
import { IMAGE_SETTINGS, withoutEngineKeys } from '../../src/engine/ApprovalEngine/visibility.js'

const ANYONE = ['CREATOR', 'ASSISTANT_MANAGER', 'GENERAL_MANAGER', 'SUPER_ADMIN']
const PREPARERS = ['CREATOR', 'SUPER_ADMIN']
const SETTINGS_EDITORS = ['ASSISTANT_MANAGER', 'GENERAL_MANAGER', 'SUPER_ADMIN']
const ADMIN = ['SUPER_ADMIN']
const MAX_BATCH = 500

// Written by the engine together with the act they record
const ENGINE_LOGS = [
  'APPROVE_CERTIFICATE', 'REJECT_CERTIFICATE', 'RETURN_FOR_EDIT', 'SNAPSHOT_GENERATED', 'ISSUE_CERTIFICATE', 'CORRECT_APPROVED',
  'RESTORE_REVISION', 'SIGNATURE_IMAGE', 'ADMIN_ONLY_BLOCKED', 'OUTPUT_BLOCKED', 'EXPORT_PDF', 'PRINT_CERTIFICATE',
  'TEMPLATE_LOCK_BLOCKED', 'TEMPLATE_LOCK_RESTORED'
]

const text = (value, max = 2000) => (typeof value === 'string' ? value.slice(0, max) : '')
const id = (value) => {
  if (typeof value !== 'string' || !value || value.length > 120) throw new Error('طلب غير صالح')
  return value
}
const object = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('طلب غير صالح')
  return value
}
const list = (value, check) => {
  if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) throw new Error('طلب غير صالح')
  return value.map(check)
}

const newCertificate = (value, user) => {
  const { id: ignored, frozenTemplate, formFields, status, ...certificate } = withoutEngineKeys(object(value))
  return { ...certificate, createdBy: user.id, creatorName: user.name }
}

export const actions = {
  'certificates.getAll': [ANYONE, (e) => e.certificates.getAll()],
  'certificates.getById': [ANYONE, (e, user, certId) => e.certificates.getById(id(certId))],
  'certificates.create': [ANYONE, async (e, user, value) => {
    const certificate = newCertificate(value, user)
    if (certificate.formId && !(await e.forms.getById(id(certificate.formId)))) throw new Error('النموذج غير موجود')
    if (!certificate.formId && !PREPARERS.includes(user.role)) throw new Error('ليست لديك صلاحية إنشاء الشهادات')
    return e.certificates.create(certificate)
  }],
  'certificates.createMany': [PREPARERS, (e, user, values, options) =>
    e.certificates.createMany(list(values, v => ({ ...newCertificate(v, user), formId: undefined })), { submit: options?.submit === true }, user)],
  'certificates.update': [ANYONE, (e, user, certId, value) => e.certificates.update(id(certId), object(value))],
  'certificates.delete': [ANYONE, (e, user, certId) => e.certificates.delete(id(certId))],
  'certificates.transitionWorkflow': [ANYONE, (e, user, certId, stage, comments) => e.certificates.transitionWorkflow(id(certId), id(stage), user, text(comments))],
  'certificates.transitionMany': [ANYONE, (e, user, ids, stage, comments) => e.certificates.transitionMany(list(ids, id), id(stage), user, text(comments))],
  'certificates.issue': [ANYONE, (e, user, certId) => e.certificates.issue(id(certId), user)],
  'certificates.issueMany': [ANYONE, (e, user, ids) => e.certificates.issueMany(list(ids, id), user)],
  'certificates.authorizeOutput': [ANYONE, (e, user, ids, kind) => e.certificates.authorizeOutput(list(ids, id), id(kind), user)],
  'certificates.correct': [ADMIN, (e, user, certId, input, options) => e.certificates.correct(id(certId), object(input), options || {})],
  'certificates.restoreRevision': [ADMIN, (e, user, certId, revision, options) => e.certificates.restoreRevision(id(certId), Number(revision), options || {})],

  'templates.getAll': [ANYONE, (e) => e.templates.getAll()],
  'templates.getById': [ANYONE, (e, user, tplId) => e.templates.getById(id(tplId))],
  'templates.create': [ADMIN, (e, user, value) => e.templates.create(object(value))],
  'templates.update': [ADMIN, (e, user, tplId, value) => e.templates.update(id(tplId), object(value))],
  'templates.delete': [ADMIN, (e, user, tplId) => e.templates.delete(id(tplId))],
  'templates.rollback': [ADMIN, (e, user, tplId, version) => e.templates.rollback(id(tplId), Number(version))],

  'forms.getAll': [ANYONE, (e) => e.forms.getAll()],
  'forms.getById': [ANYONE, (e, user, formId) => e.forms.getById(id(formId))],
  'forms.create': [ANYONE, (e, user, value) => e.forms.create(object(value))],
  'forms.update': [ANYONE, (e, user, formId, value) => e.forms.update(id(formId), object(value))],
  'forms.delete': [ANYONE, (e, user, formId) => e.forms.delete(id(formId))],
  'forms.recover': [ANYONE, (e, user, formId) => e.forms.recover(id(formId))],
  'forms.incrementUsage': [ANYONE, (e, user, formId) => e.forms.incrementUsage(id(formId))],

  'assets.getAll': [ANYONE, (e) => e.assets.getAll()],
  'assets.getById': [ANYONE, (e, user, assetId) => e.assets.getById(id(assetId))],
  'assets.create': [ADMIN, (e, user, value) => e.assets.create(object(value))],
  'assets.update': [ADMIN, (e, user, assetId, value) => e.assets.update(id(assetId), object(value))],
  'assets.delete': [ADMIN, (e, user, assetId) => e.assets.delete(id(assetId))],

  'settings.get': [ANYONE, (e) => e.settings.get()],
  'settings.getImages': [ADMIN, (e) => e.settings.getImages()],
  'settings.update': [SETTINGS_EDITORS, (e, user, value) => {
    const settings = { ...object(value) }
    if (user.role !== 'SUPER_ADMIN') [...IMAGE_SETTINGS, 'rbacSettings'].forEach(key => { delete settings[key] })
    return e.settings.update(settings)
  }],

  'audit.getAll': [ADMIN, (e) => e.audit.getAll()],
  'audit.log': [ANYONE, (e, user, action, details, targetId) => {
    if (ENGINE_LOGS.includes(action)) throw new Error('هذا السجل يكتبه الخادم فقط')
    return e.audit.log(text(action, 60), user, text(details), text(targetId, 120)).then(() => true)
  }],

  'notifications.getMine': [ANYONE, (e, user) => e.notifications.getByUserId(user.id)],
  'notifications.markAsRead': [ANYONE, async (e, user, notificationId) => {
    const mine = await e.notifications.getByUserId(user.id)
    return mine.some(n => n.id === notificationId) ? e.notifications.markAsRead(notificationId) : false
  }],
  'notifications.markAllAsRead': [ANYONE, (e, user) => e.notifications.markAllAsRead(user.id)]
}
