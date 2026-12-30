/**
 * Lock of the Director General's approved model, enforced where templates are read and written.
 *  - writes that change or drop a locked template are refused;
 *  - if the stored data was altered some other way, reads return (and restore) the sealed design.
 */
import { isProtectedTemplate } from '../engine/DesignEngine/templateDesign.js';
import { createMinistryTemplate } from '../config/ministryCertificateTemplate.js';
import { hashText } from './imageVault.js';

export const LOCK_MESSAGE = 'نموذج المدير العام مقفل للقراءة فقط. أنشئ نسخة مستقلة من صفحة «تخصيص تصميم الشهادة» لأي تعديل.';

const canonical = (value) => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).filter(k => value[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value ?? null);
};

/** Everything except which template is the default choice, which stays changeable. */
const designOf = ({ isOfficial, isDefault, ...design }) => design;
const seal = (template) => {
    const design = JSON.parse(JSON.stringify(designOf(template)));
    return { design, sum: hashText(canonical(design)) };
};

/** Adds a seal for each approved model that has none yet. Returns null when nothing changed. */
export const sealTemplates = (templates, seals) => {
    const missing = templates.filter(t => isProtectedTemplate(t) && !seals[t.id]);
    return missing.length ? { ...seals, ...Object.fromEntries(missing.map(t => [t.id, seal(t)])) } : null;
};

const sealedDesign = (id, entry) => (entry?.design && hashText(canonical(entry.design)) === entry.sum
    ? entry.design
    // The seal itself was altered: fall back to the design shipped with the platform
    : designOf(createMinistryTemplate({ id, createdAt: null })));

const isIntact = (template, id, entry) => !!template && canonical(designOf(template)) === canonical(sealedDesign(id, entry));

export const assertLocked = (templates, seals) => {
    Object.entries(seals).forEach(([id, entry]) => {
        const matches = templates.filter(t => t.id === id);
        if (matches.length !== 1 || !isIntact(matches[0], id, entry)) throw new Error(LOCK_MESSAGE);
    });
};

/** @returns {{templates: Array, restored: string[]}} */
export const restoreLocked = (templates, seals) => {
    const restored = [];
    let result = templates;
    Object.entries(seals).forEach(([id, entry]) => {
        const idx = result.findIndex(t => t.id === id);
        if (isIntact(result[idx], id, entry)) return;
        const { isOfficial, isDefault } = result[idx] || { isDefault: id === 'tpl-1' };
        const fixed = { ...JSON.parse(JSON.stringify(sealedDesign(id, entry))), isOfficial, isDefault };
        result = idx === -1 ? [...result, fixed] : result.map((t, i) => (i === idx ? fixed : t));
        restored.push(id);
    });
    return { templates: result, restored };
};

/** Whether a locked model still equals the design shipped with the platform. */
export const matchesReference = (template) => {
    const reference = createMinistryTemplate();
    const fields = template.pages?.[0]?.fields || template.fields || [];
    return template.orientation === reference.orientation && template.backgroundUrl === reference.backgroundUrl &&
        fields.length === reference.fields.length &&
        reference.fields.every(ref => {
            const field = fields.find(f => f._uid === ref._uid);
            return field && Object.keys(ref).every(k => canonical(field[k]) === canonical(ref[k]));
        });
};
