/**
 * Look of one form field, stored on the field itself as `appearance`:
 *   { label, value, placeholder, help: { font, size, color, weight, align, lineHeight, underline },
 *     box: { background, opacity, borderColor, borderWidth, radius, paddingX, paddingY } }
 * Only what the designer changed is stored. A field without `appearance` looks exactly as it did before
 * this feature existed. Pure functions: names, bindings and values are never touched.
 */
import { FORM_FONTS } from '../../config/certificateFonts.js';

const DYNAMIC_TYPES = ['signer_name', 'signer_title', 'approver_name', 'approver_title', 'signature_1', 'signature_2', 'signature_3', 'official_stamp'];

export const TEXT_PARTS = ['label', 'value', 'placeholder', 'help'];
export const WEIGHTS = [400, 500, 700];
export const ALIGNS = ['right', 'center', 'left'];

/** Accepted range of every number: [min, max, step]. */
export const LIMITS = {
    size: [6, 72, 1],
    lineHeight: [0.8, 3, 0.1],
    opacity: [0, 100, 5],
    borderWidth: [0, 12, 1],
    radius: [0, 60, 1],
    paddingX: [0, 60, 1],
    paddingY: [0, 40, 1]
};
export const MIN_WIDTH = 80;
export const MIN_HEIGHT = 30;

export const isDynamicField = (field) => DYNAMIC_TYPES.includes(field.dynamicType || field.name);
export const isImageField = (field) => ['signature', 'stamp', 'image'].includes(field.type);

/** Texts the field really has: none for a signature, one for a bound name, four for an input. */
export const textPartsOf = (field) => {
    if (!isDynamicField(field)) return TEXT_PARTS;
    return isImageField(field) ? [] : ['value'];
};

const HEX = /^#[0-9a-f]{6}$/i;
/** '#abc', 'ABC' or 'aabbcc' → '#aabbcc'; null when it is not a colour. */
export const parseHex = (text) => {
    const raw = String(text ?? '').trim().replace(/^#/, '').toLowerCase();
    const full = /^[0-9a-f]{3}$/.test(raw) ? [...raw].map(c => c + c).join('') : raw;
    return HEX.test(`#${full}`) ? `#${full}` : null;
};

export const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));

const VALID = {
    font: v => (FORM_FONTS.some(f => f.id === v) ? v : undefined),
    weight: v => (WEIGHTS.includes(v) ? v : undefined),
    align: v => (ALIGNS.includes(v) ? v : undefined),
    underline: v => (typeof v === 'boolean' ? v : undefined)
};
['color', 'background', 'borderColor'].forEach(k => { VALID[k] = v => (HEX.test(v) ? v : undefined); });
Object.keys(LIMITS).forEach(k => { VALID[k] = v => (Number.isFinite(v) ? clamp(v, LIMITS[k]) : undefined); });

const KEYS = {
    text: ['font', 'size', 'color', 'weight', 'align', 'lineHeight', 'underline'],
    box: ['background', 'opacity', 'borderColor', 'borderWidth', 'radius', 'paddingX', 'paddingY']
};

/** Stored changes of one part ('box' or a text part); anything invalid is ignored. */
export const overridesOf = (field, part) => {
    const stored = field.appearance?.[part] || {};
    const entries = KEYS[part === 'box' ? 'box' : 'text']
        .map(k => [k, stored[k] === undefined ? undefined : VALID[k](stored[k])])
        .filter(([, v]) => v !== undefined);
    return Object.fromEntries(entries);
};

export const isCustomized = (field, part) => (part ? [part] : [...TEXT_PARTS, 'box']).some(p => Object.keys(overridesOf(field, p)).length > 0);

/** The look every field had before it could be formatted (what the controls show, and what reset returns to). */
export const defaultsOf = (field, part) => {
    if (part === 'box') {
        return isDynamicField(field)
            ? { background: '#ffffff', opacity: 0, borderColor: '#94a3b8', borderWidth: 0, radius: 0, paddingX: 0, paddingY: 0 }
            : { background: '#ffffff', opacity: 88, borderColor: '#c3e9d5', borderWidth: 1, radius: 6, paddingX: 10, paddingY: 4 };
    }
    const text = { font: 'cairo', weight: 700, align: 'right', underline: false, lineHeight: 1.5, size: 13, color: '#0f172a' };
    if (part === 'label') return { ...text, size: 12 };
    if (part === 'help') return { ...text, size: 10, weight: 400, color: '#475569' };
    if (part === 'placeholder' && !['date', 'select'].includes(field.type)) return { ...text, color: '#878b94' };
    return isDynamicField(field) ? { ...text, color: '#1e293b' } : text;
};

export const effectiveOf = (field, part) => {
    const own = overridesOf(field, part);
    const all = { ...defaultsOf(field, part), ...own };
    // A chosen colour is meant to be seen as chosen
    if (part === 'box' && own.background && own.opacity === undefined) all.opacity = 100;
    return all;
};

// ── Changes ──────────────────────────────────────────────────────────

const withPart = (field, part, values) => {
    const { [part]: ignored, ...others } = field.appearance || {};
    const { appearance, ...plain } = field;
    const next = Object.keys(values).length ? { ...others, [part]: values } : others;
    return Object.keys(next).length ? { ...plain, appearance: next } : plain;
};

export const setPart = (field, part, changes) => withPart(field, part, { ...overridesOf(field, part), ...changes });
export const resetPart = (field, part) => withPart(field, part, {});
export const resetAppearance = ({ appearance, ...field }) => field;

/**
 * Gives other fields the look of one field. Texts a field does not have are skipped.
 * @param {object} what { text, box, size, dynamic, ids } – ids limits it to these fields
 */
export const applyToFields = (fields, source, { text = true, box = true, size = false, dynamic = false, ids = null }, page) => fields.map(field => {
    if (field.id === source.id || (ids && !ids.includes(field.id)) || (isDynamicField(field) && !dynamic)) return field;
    let next = field;
    if (text) textPartsOf(source).filter(p => textPartsOf(field).includes(p)).forEach(p => { next = withPart(next, p, overridesOf(source, p)); });
    if (box) next = withPart(next, 'box', overridesOf(source, 'box'));
    if (size) next = resizeField(next, { width: source.width, height: source.height }, page);
    return next;
});

/** Changes the size and keeps the field inside the page. */
export const resizeField = (field, { width = field.width, height = field.height }, page) => {
    const w = Math.round(clamp(width, [MIN_WIDTH, Math.floor(page.width)]));
    const h = Math.round(clamp(height, [MIN_HEIGHT, Math.floor(page.height)]));
    return {
        ...field, width: w, height: h,
        x: Math.max(0, Math.min(field.x, Math.floor(page.width - w))),
        y: Math.max(0, Math.min(field.y, Math.floor(page.height - h)))
    };
};

// ── Contents of the texts ────────────────────────────────────────────

/** Older fields print their label inside the box; showing it above is a choice of the designer. */
export const placeholderOf = (field) => {
    if (field.placeholder) return field.showLabel ? field.placeholder : `${field.placeholder}${field.required ? ' *' : ''}`;
    if (field.showLabel) return field.type === 'select' ? 'اختر من القائمة' : '';
    return `${field.label} ${field.required ? '*' : ''}`;
};

/** Whether the form currently shows this text at all. */
export const isPartShown = (field, part) => {
    if (part === 'label') return !!field.showLabel;
    if (part === 'help') return !!field.helpText;
    if (part === 'placeholder') return field.type === 'date' || !!placeholderOf(field).trim();
    return true;
};

export const sampleValue = (field) => {
    if (field.type === 'number') return '1234';
    if (field.type === 'date') return '2026-01-15';
    if (field.type === 'select') return field.options?.[0] || '';
    return field.type === 'textarea' ? 'نص تجريبي لمعاينة التنسيق\nوهذا سطر ثانٍ' : 'نص تجريبي';
};

// ── CSS ──────────────────────────────────────────────────────────────

const fontOf = (own) => FORM_FONTS.find(f => f.id === (own.font || 'cairo'));

/** Weight that really exists in the font (Almarai has no medium). */
export const weightIn = (fontId, weight) => (fontOf({ font: fontId }).files[weight] ? weight : 400);

/** Form text grows with the page. Phones shrink the page so much that the text keeps a readable minimum. */
const formSize = (size, scale) => (scale < 0.5 ? Math.max(Math.min(11, size), size * scale) : size * scale);

const FLEX = { right: 'flex-start', center: 'center', left: 'flex-end' };

/** Only the properties that were chosen, without the size. */
const chosenText = (own, baseWeight = 700) => ({
    ...(own.font || own.weight ? { fontFamily: fontOf(own).value } : null),
    ...(own.font || own.weight ? { fontWeight: weightIn(own.font, own.weight ?? baseWeight) } : null),
    ...(own.color ? { color: own.color } : null),
    ...(own.align ? { textAlign: own.align } : null),
    ...(own.lineHeight ? { lineHeight: own.lineHeight } : null),
    ...(own.underline ? { textDecoration: 'underline', textUnderlineOffset: '0.25em' } : null)
});

/**
 * Text of an input, a label or a help line. A field that was never formatted keeps the old fixed minimum in
 * the form; the designer (`exact`) and formatted fields follow the page zoom, so both show the same proportions.
 */
export const textCss = (field, part, scale, exact = false) => {
    const own = overridesOf(field, part);
    const base = defaultsOf(field, part);
    return {
        fontFamily: 'Cairo, sans-serif',
        fontWeight: base.weight,
        // The browser fades an untouched placeholder by itself
        color: part === 'placeholder' ? '#0f172a' : base.color,
        ...(part === 'label' || part === 'help' ? { textAlign: 'right', lineHeight: base.lineHeight } : null),
        ...chosenText(own, base.weight),
        fontSize: `${exact || Object.keys(own).length ? formSize(own.size ?? base.size, scale) : Math.max(11, base.size * scale)}px`
    };
};

const rgba = (hex, percent) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return `rgba(${r}, ${g}, ${b}, ${percent / 100})`;
};

/** Background, border, corners and padding that were chosen. Sizes follow the page zoom. */
const chosenBox = (field, scale, focused = false) => {
    const own = overridesOf(field, 'box');
    const all = effectiveOf(field, 'box');
    const px = (n) => `${n * scale}px`;
    const plainBorder = isDynamicField(field) ? all.borderColor : focused ? 'var(--color-primary-500)' : 'rgba(15, 169, 88, 0.25)';
    return {
        ...(own.background || own.opacity !== undefined ? { background: rgba(all.background, all.opacity) } : null),
        ...(own.opacity === 0 ? { boxShadow: 'none' } : null),
        ...(own.borderColor || own.borderWidth !== undefined
            ? { border: all.borderWidth ? `${px(all.borderWidth)} solid ${own.borderColor || plainBorder}` : 'none' } : null),
        ...(own.radius !== undefined ? { borderRadius: px(own.radius) } : null),
        ...(own.paddingX !== undefined || own.paddingY !== undefined ? { padding: `${px(all.paddingY)} ${px(all.paddingX)}` } : null)
    };
};

/** Box of an input. While focused, chosen colours stay and only the ring is added. */
export const inputBoxCss = (field, scale, focused, exact = false) => ({
    background: focused ? '#ffffff' : 'rgba(255, 255, 255, 0.88)',
    border: `1px solid ${focused ? 'var(--color-primary-500)' : 'rgba(15, 169, 88, 0.25)'}`,
    ...(exact || isCustomized(field, 'box') ? { borderRadius: `${6 * scale}px`, padding: `${4 * scale}px ${10 * scale}px` } : { borderRadius: '6px', padding: '4px 10px' }),
    boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
    ...chosenBox(field, scale, focused),
    ...(focused ? { boxShadow: '0 0 0 3px rgba(15,169,88,0.2)' } : null)
});

/** Box of a bound name, signature or stamp: none unless chosen. */
export const dynamicBoxCss = (field, scale) => chosenBox(field, scale);

/** Bound names and titles inside the form. */
export const dynamicTextCss = (field, scale) => {
    const own = overridesOf(field, 'value');
    return {
        display: 'flex', alignItems: 'center', justifyContent: FLEX[own.align || 'right'], textAlign: 'right',
        color: '#1e293b', fontFamily: 'Cairo, sans-serif', fontWeight: 700, whiteSpace: 'pre-wrap', overflow: 'hidden', direction: 'rtl',
        ...chosenText(own),
        fontSize: `${own.size === undefined ? 13 * scale : formSize(own.size, scale)}px`
    };
};

/** What the typed text of this field carries to the certificate; empty for fields that were not formatted. */
export const printedTextCss = (field) => {
    const own = overridesOf(field, 'value');
    return {
        ...chosenText(own),
        ...(own.align ? { justifyContent: FLEX[own.align] } : null),
        ...(own.size === undefined ? null : { fontSize: `${own.size}px` })
    };
};

/** Fonts a certificate needs before its form texts are measured or exported. */
export const printedFonts = (fields) => (fields || []).map(printedTextCss).filter(css => css.fontFamily);

// ── Warnings for the designer ────────────────────────────────────────

/** Height a single-line field needs for its text; 0 when it does not apply. */
export const neededHeight = (field) => {
    if (isImageField(field) || field.type === 'textarea') return 0;
    const box = effectiveOf(field, 'box');
    const size = Math.max(...textPartsOf(field).filter(p => p === 'value' || (p === 'placeholder' && isPartShown(field, p))).map(p => effectiveOf(field, p).size));
    return Math.ceil(size * 1.6 + 2 * (box.paddingY + box.borderWidth));
};

const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast of a text with what is behind it (white paper when the box is mostly transparent). */
export const contrastOf = (field, part) => {
    const box = effectiveOf(field, 'box');
    const inBox = part === 'value' || part === 'placeholder';
    const [a, b] = [effectiveOf(field, part).color, inBox && box.opacity >= 50 ? box.background : '#ffffff'].map(luminance);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
