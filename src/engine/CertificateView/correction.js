/**
 * Correction of an approved certificate by the system administrator.
 * Produces a new official version of the printed content only. Signatures, approval history,
 * status and issue data are never part of a correction. The dialog preview and the storage
 * engine use this same function, so what is previewed is what is saved.
 */
import { isFrozen } from './approvedSnapshot.js';
import { templateFields, withFields } from '../DesignEngine/templateDesign.js';
import { getFieldMeta } from '../FieldEngine/FieldEngine.js';

export const CORRECTABLE = {
    prefix: 'اللقب',
    recipientName: 'اسم المستفيد',
    certificate_title: 'عنوان الشهادة',
    certificate_header_text: 'المقدمة',
    reasonText: 'نص الشكر والتقدير',
    certificate_closing_text: 'الخاتمة',
    event: 'المناسبة',
    date: 'التاريخ',
    serial: 'الرقم التسلسلي'
};
const SETTING_KEYS = ['certificate_header_text', 'certificate_closing_text'];
const REQUIRED = ['recipientName', 'certificate_title', 'reasonText', 'serial'];
const FORM_MAPPING = { recipientName: 'recipientName', reasonText: 'reasonText', eventName: 'event', issueDate: 'date', certificateNumber: 'serial' };
const STYLE_LABELS = { color: 'اللون', fontFamily: 'الخط', fontWeight: 'السماكة', fontSize: 'الحجم', align: 'المحاذاة', underline: 'التسطير' };
// height, minFontSize and width follow the size and alignment (see styleField)
const STYLE_KEYS = [...Object.keys(STYLE_LABELS), 'underlineColor', 'lineHeight', 'height', 'minFontSize', 'width'];
const FORM_TEXT_TYPES = ['text', 'textarea', 'date', 'number', 'select'];

/** Everything a correction may replace, and therefore everything a version must keep. */
const CONTENT_KEYS = ['recipientName', 'rawName', 'prefix', 'reasonText', 'event', 'date', 'serial', 'formValues', 'frozenTemplate', 'approvedSnapshot'];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const designTemplate = (cert) => cert.frozenTemplate || cert.approvedSnapshot?.template;

export const readCorrectable = (cert) => {
    const { context, settings } = cert.approvedSnapshot;
    const shown = { ...cert, ...context };
    return {
        prefix: shown.prefix || '',
        recipientName: shown.recipientName || '',
        certificate_title: context.certificate_title || '',
        certificate_header_text: settings.certificate_header_text || '',
        reasonText: shown.reasonText || shown.event || '',
        certificate_closing_text: settings.certificate_closing_text || '',
        event: shown.event || '',
        date: shown.date || '',
        serial: String(shown.serial || '')
    };
};

/** Extra printed form inputs that are not one of the fields above. */
export const readFormInputs = (cert) => (cert.formFields || [])
    .filter(f => FORM_TEXT_TYPES.includes(f.type) && !FORM_MAPPING[f.certificateMapping] && !f.dynamicType)
    .map(f => ({ name: f.name, label: f.label || f.name, value: cert.formValues?.[f.name] ?? '' }));

export const readStyles = (cert) => templateFields(designTemplate(cert));

export const currentRevision = (cert) => (cert.corrections?.length || 0) + 1;

/**
 * @param {object} input { values, formValues, styles } – only what differs is applied
 * @returns {{cert: object, changes: Array<{label, from, to}>}}
 */
export const applyCorrection = (cert, input = {}) => {
    if (!isFrozen(cert)) throw new Error('الشهادة لا تحمل نسخة معتمدة يمكن تصحيحها');
    const changes = [];
    const next = { ...cert };
    const context = { ...cert.approvedSnapshot.context };
    const settings = { ...cert.approvedSnapshot.settings };
    const before = readCorrectable(cert);

    Object.entries(CORRECTABLE).forEach(([key, label]) => {
        const raw = input.values?.[key];
        if (raw === undefined) return;
        const value = String(raw).trim();
        if (value === String(before[key]).trim()) return;
        if (!value && REQUIRED.includes(key)) throw new Error(`لا يمكن ترك «${label}» فارغاً`);
        changes.push({ label, from: before[key], to: value });
        if (SETTING_KEYS.includes(key)) settings[key] = value;
        else {
            context[key] = value;
            if (key !== 'certificate_title') next[key] = value;
            if (key === 'recipientName') next.rawName = value;
        }
    });
    if (!context.reasonText && context.event !== before.event) {
        // No separate text was stored, so the old event name is what is printed: keep it
        context.reasonText = next.reasonText = before.reasonText;
    }
    if (context.prefix && !(settings.official_titles || []).includes(context.prefix)) {
        // Lets the approved layout recognise a title that did not exist when it was approved
        settings.official_titles = [...(settings.official_titles || []), context.prefix];
    }

    // Values typed in forms are printed from formValues: keep them in step
    if (cert.formFields?.length) {
        const formValues = { ...cert.formValues };
        cert.formFields.forEach(f => {
            const key = FORM_MAPPING[f.certificateMapping];
            if (key && !same(before[key], next[key]) && next[key] !== undefined && formValues[f.name] !== undefined && changes.some(c => c.label === CORRECTABLE[key])) formValues[f.name] = next[key];
        });
        readFormInputs(cert).forEach(({ name, label, value }) => {
            const to = input.formValues?.[name];
            if (to === undefined || String(to) === String(value)) return;
            changes.push({ label, from: String(value), to: String(to) });
            formValues[name] = to;
        });
        next.formValues = formValues;
    }

    let snapshot = { ...cert.approvedSnapshot, context, settings };
    if (input.styles) {
        const template = designTemplate(cert);
        const fields = templateFields(template).map(field => {
            const wanted = input.styles.find(s => s._uid === field._uid);
            if (!wanted) return field;
            const styled = { ...field };
            STYLE_KEYS.forEach(k => { if (wanted[k] !== undefined && !same(wanted[k], field[k])) styled[k] = wanted[k]; });
            const name = getFieldMeta(field.fieldId)?.label || field.fieldId;
            Object.entries(STYLE_LABELS).forEach(([k, label]) => {
                if (!same(styled[k], field[k])) changes.push({ label: `تنسيق ${name} — ${label}`, from: String(field[k] ?? ''), to: String(styled[k]) });
            });
            return styled;
        });
        if (!same(fields, templateFields(template))) {
            // The certificate's own copy; the locked model and other certificates are separate
            const styledTemplate = withFields(template, fields);
            if (cert.frozenTemplate) next.frozenTemplate = styledTemplate;
            else snapshot = { ...snapshot, template: styledTemplate };
        }
    }
    next.approvedSnapshot = snapshot;
    return { cert: next, changes };
};

const contentOf = (cert) => Object.fromEntries(CONTENT_KEYS.filter(k => cert[k] !== undefined).map(k => [k, cert[k]]));

const withContent = (cert, content) => {
    const next = { ...cert };
    CONTENT_KEYS.forEach(k => { delete next[k]; });
    return { ...next, ...content };
};

/** Appends the version being replaced, with who changed what, to the certificate. */
export const recordCorrection = (original, corrected, { user, reason, changes, restoredFrom }) => {
    const at = new Date().toISOString();
    return {
        ...corrected,
        updatedAt: at,
        corrections: [...(original.corrections || []), {
            revision: currentRevision(original) + 1,
            at,
            by: { id: user.id, name: user.name, role: user.role },
            reason: String(reason || '').trim(),
            ...(restoredFrom ? { restoredFrom } : null),
            changes,
            previous: contentOf(original)
        }]
    };
};

/** The certificate as it was in a given version (1 = as approved by the Director General). */
export const getRevision = (cert, revision) => {
    if (revision === currentRevision(cert)) return cert;
    const entry = cert.corrections?.[revision - 1];
    if (!entry) throw new Error('النسخة المطلوبة غير موجودة');
    return withContent(cert, entry.previous);
};

export const diffRevisions = (from, to) => {
    const a = readCorrectable(from), b = readCorrectable(to);
    const changes = Object.entries(CORRECTABLE).filter(([k]) => a[k] !== b[k]).map(([k, label]) => ({ label, from: a[k], to: b[k] }));
    const target = readFormInputs(to);
    readFormInputs(from).forEach((f, i) => { if (!same(f.value, target[i]?.value)) changes.push({ label: f.label, from: String(f.value), to: String(target[i]?.value ?? '') }); });
    if (!same(readStyles(from), readStyles(to))) changes.push({ label: 'التنسيق', from: 'التنسيق الحالي', to: 'تنسيق النسخة المستعادة' });
    return changes;
};
