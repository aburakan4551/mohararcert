/** Text styling of a template. Pure functions: a template or version in storage is never mutated. */
import { getFieldMeta } from '../FieldEngine/FieldEngine.js';
import { findCertificateFont } from '../../config/certificateFonts.js';
import { MINISTRY_TEMPLATE_BACKGROUND } from '../../config/ministryCertificateTemplate.js';

/** The Director General's approved model: it can be copied into a custom design, not restyled. */
export const isProtectedTemplate = (tpl) =>
    ['tpl-1', 'tpl-moh-landscape'].includes(tpl?.id) && tpl.backgroundUrl === MINISTRY_TEMPLATE_BACKGROUND;

export const templateFields = (tpl) => tpl?.pages?.[0]?.fields || tpl?.fields || [];

export const withFields = (tpl, fields) => ({
    ...tpl,
    fields,
    ...(tpl.pages?.length ? { pages: tpl.pages.map((p, i) => (i === 0 ? { ...p, fields } : p)) } : null)
});

/** Payload of an independent template with the same design; listed last so defaults do not move. */
export const copyTemplate = (tpl, name, userId, fields = templateFields(tpl)) => {
    const { id, isOfficial, isDefault, versionHistory, version, updatedAt, createdAt, ...source } = JSON.parse(JSON.stringify(tpl));
    return { ...withFields(source, JSON.parse(JSON.stringify(fields))), name, basedOn: id, createdBy: userId, append: true };
};

export const isTextField = (field) => ['text', 'textarea'].includes(getFieldMeta(field.fieldId)?.type) && !field.hidden;

const alignmentGroup = (field) => (field.flow ? 'body' : field.fieldId.startsWith('general_manager') ? 'manager' : field._uid);

/** Applies {color, fontFamily, fontWeight, fontSize, align, lineHeight, underline, underlineColor} to one field. */
export const styleField = (fields, uid, changes) => fields.map(field => {
    if (field._uid !== uid) return field;
    const next = { ...field, ...changes };

    if (changes.fontSize && field.fontSize && changes.fontSize !== field.fontSize) {
        // The auto-fit box follows the chosen size; otherwise it would shrink the text back
        const ratio = changes.fontSize / field.fontSize;
        if (field.height) next.height = Math.round(field.height * ratio * 10) / 10;
        if (field.minFontSize) next.minFontSize = Math.round(field.minFontSize * ratio * 10) / 10;
    }
    if (changes.fontWeight && !changes.fontFamily) {
        // The approved face only exists in bold; its family has both weights
        const font = findCertificateFont(field.fontFamily);
        if (font) next.fontFamily = font.value;
    }
    if (changes.align && changes.align !== 'center') {
        // Lines of one block must share the same right and left edges
        const block = fields.filter(f => isTextField(f) && alignmentGroup(f) === alignmentGroup(field));
        next.width = Math.max(...block.map(f => f.width || 0)) || field.width;
    }
    return next;
});

export const resetField = (fields, uid, original) => {
    const source = original.find(f => f._uid === uid);
    return source ? fields.map(f => (f._uid === uid ? { ...source } : f)) : fields;
};

/** Contrast with the white paper (WCAG ratio, 1–21). */
export const contrastOnWhite = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 21;
    const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};
