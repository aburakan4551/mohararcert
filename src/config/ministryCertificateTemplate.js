/**
 * Official landscape appreciation certificate (Ministry of Health – Northern Borders).
 * Coordinates are percentages of A4 landscape (field centre); sizes are px at 96dpi (1122.5 × 793.7).
 */

export const MINISTRY_TEMPLATE_BACKGROUND = '/preset-assets/backgrounds/moh-certificate-landscape.png';
export const CERTIFICATE_FONT_FAMILY = "'Cairo Certificate', Cairo, sans-serif";

export const MINISTRY_HEADER_TEXT = 'يتقدم فرع وزارة الصحة بمنطقة الحدود الشمالية بجزيل الشكر والتقدير';
export const MINISTRY_CLOSING_TEXT = 'سائلين المولى عز وجل له/لها التوفيق والسداد';

// Texts shipped with earlier versions; replaced only when the user never edited them.
export const LEGACY_HEADER_TEXT = 'يتقدم فرع وزارة الصحة بمنطقة الحدود الشمالية بخالص الشكر والتقدير';
export const LEGACY_CLOSING_TEXT = 'متمنين له/ـها دوام التوفيق والنجاح';

const GREEN = '#006b47';
const BLACK = '#111111';

const text = (_uid, fieldId, props) => ({
    _uid, fieldId,
    color: BLACK,
    fontFamily: CERTIFICATE_FONT_FAMILY,
    fontWeight: 700,
    align: 'center',
    opacity: 1, rotation: 0, lineHeight: 1.5, letterSpacing: 0,
    hidden: false, locked: false,
    autoFit: true,
    ...props
});

const image = (_uid, fieldId, props) => ({
    _uid, fieldId,
    opacity: 1, rotation: 0,
    hidden: false, locked: false,
    bindingKey: fieldId,
    ...props
});

/**
 * autoFit      – shrink the font (down to minFontSize) until the text fits width × height
 * flow         – stacked with the other flow fields: longer text pushes the next field down
 * flowLimit    – lowest point (% of page height) the flow may reach before all of it is scaled down
 * flowTop      – highest point the flow may be moved up to when the text is long
 * nameFormat   – 'addressed' prints "للزميل / الاسم" when the recipient has an official title
 */
export const createMinistryTemplateFields = () => [
    text('uid_title_1', 'certificate_title', {
        x: 50, y: 20, width: 460, height: 62, fontSize: 36, minFontSize: 20,
        color: GREEN, underline: true, underlineColor: '#9c8f5a',
        textContent: 'شهادة شكر وتقدير'
    }),
    text('uid_header_1', 'certificate_header_text', {
        x: 50, y: 37.5, width: 900, height: 36, fontSize: 23, minFontSize: 19,
        flow: true, flowTop: 30.8, flowLimit: 69, bindingKey: 'certificate_header_text'
    }),
    text('uid_recipient_1', 'recipient_name', {
        x: 50, y: 44, width: 900, height: 46, fontSize: 30, minFontSize: 22,
        color: GREEN, flow: true, flowTop: 30.8, flowLimit: 69, nameFormat: 'addressed'
    }),
    text('uid_reason_1', 'reason', {
        x: 50, y: 52.6, width: 920, height: 70, fontSize: 23, minFontSize: 23,
        flow: true, flowTop: 30.8, flowLimit: 69
    }),
    text('uid_closing_1', 'certificate_closing_text', {
        x: 50, y: 60.8, width: 900, height: 36, fontSize: 23, minFontSize: 19,
        flow: true, flowTop: 30.8, flowLimit: 69, bindingKey: 'certificate_closing_text'
    }),
    text('uid_mgrtitle_1', 'general_manager_title', {
        x: 33.4, y: 73, width: 560, height: 34, fontSize: 22, minFontSize: 12,
        bindingKey: 'general_manager_title'
    }),
    image('uid_sig_1', 'general_manager_signature', { x: 35, y: 78.8, width: 180, height: 62 }),
    text('uid_mgrname_1', 'general_manager_name', {
        x: 33.4, y: 84.6, width: 480, height: 34, fontSize: 22, minFontSize: 12,
        bindingKey: 'general_manager_name'
    }),
    image('uid_seal_1', 'official_seal', { x: 73, y: 79, width: 158, height: 158 }),
    image('uid_visa_1', 'assistant_planning_signature', { x: 88.5, y: 79, width: 120, height: 58 }),
    text('uid_serial_1', 'serial_number', {
        x: 88.5, y: 84.8, width: 170, height: 24, fontSize: 14, minFontSize: 8
    })
];

export const createMinistryTemplate = (overrides = {}) => ({
    id: 'tpl-1',
    name: 'شهادة شكر وتقدير الفرع',
    orientation: 'landscape',
    backgroundUrl: MINISTRY_TEMPLATE_BACKGROUND,
    isDefault: true,
    version: 1,
    status: 'OFFICIAL', // OFFICIAL, DRAFT, REVIEW, ARCHIVED
    createdAt: new Date().toISOString(),
    createdBy: 'usr-4',
    fields: createMinistryTemplateFields(),
    versionHistory: [],
    ...overrides
});

const DESIGN_VERSION = 1;

/**
 * Installs the ministry design once on databases created by earlier versions.
 * An untouched default template is upgraded in place (old state kept in versionHistory);
 * a template the user has customised is left alone and the design is added next to it.
 */
export const installMinistryTemplate = (templates, installedVersion = 0) => {
    if (installedVersion >= DESIGN_VERSION) return { templates, version: installedVersion, changed: false };

    const idx = templates.findIndex(t => t.id === 'tpl-1');
    const old = templates[idx];
    const alreadyInstalled = templates.some(t => t.backgroundUrl === MINISTRY_TEMPLATE_BACKGROUND);
    const next = [...templates];

    if (!alreadyInstalled) {
        const untouched = old && (old.version || 1) === 1 && !old.updatedAt && !old.background && !old.backgroundUrl && !old.pages;
        if (untouched) {
            next[idx] = {
                ...old,
                orientation: 'landscape',
                backgroundUrl: MINISTRY_TEMPLATE_BACKGROUND,
                fields: createMinistryTemplateFields(),
                version: 2,
                updatedAt: new Date().toISOString(),
                versionHistory: [...(old.versionHistory || []), {
                    version: 1,
                    fields: old.fields || [],
                    backgroundUrl: old.backgroundUrl,
                    updatedAt: old.createdAt,
                    changelog: 'التصميم السابق قبل اعتماد نموذج الوزارة'
                }]
            };
        } else {
            next.push(createMinistryTemplate({
                id: 'tpl-moh-landscape',
                name: 'شهادة شكر وتقدير - نموذج الوزارة',
                isDefault: false
            }));
        }
    }
    return { templates: next, version: DESIGN_VERSION, changed: true };
};
