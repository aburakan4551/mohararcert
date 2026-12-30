/**
 * 🏷️ FieldEngine.js
 * Manages the available fields that can be mapped on a template and their specific behaviors.
 *
 * bindingKey:
 *   When a field carries a bindingKey, its display value is resolved at runtime
 *   from system-settings[bindingKey] instead of the hardcoded textContent.
 *   This ensures ANY identity change in SystemSettings propagates to ALL templates instantly.
 *
 *   Resolution order (TemplateRenderer & TemplateMapper canvas):
 *     1. dataContext[field.fieldId]          ← runtime certificate data (highest priority)
 *     2. settings[field.bindingKey]          ← system-settings live value
 *     3. settings[meta.bindingKey]           ← field-type default binding
 *     4. field.textContent                   ← frozen snapshot (fallback)
 *     5. `[${meta.label}]`                   ← placeholder (lowest priority)
 */

// ── Binding Key Registry ───────────────────────────────────────────────────────
// Maps field IDs to the system-settings key they should read from.
export const FIELD_BINDING_KEYS = {
    // Certificate Texts
    certificate_title:         null,                      // user-defined per template
    reason:                    null,                      // user-defined per certificate
    wishes_text:               'certificate_closing_text',
    certificate_header_text:   'certificate_header_text',
    certificate_closing_text:  'certificate_closing_text',

    // General Manager
    general_manager_name:      'general_manager_name',
    general_manager_title:     'general_manager_title',
    general_manager_signature: 'general_manager_signature',
    manager_name:              'general_manager_name',
    manager_signature:         'general_manager_signature',

    // Assistant Planning Director
    assistant_planning_name:      'assistant_planning_name',
    assistant_planning_title:     'assistant_planning_title',
    assistant_planning_signature: 'assistant_planning_signature',
    assistant_name:               'assistant_planning_name',
    assistant_signature:          'assistant_planning_signature',

    // Official Seal / Stamp
    official_stamp:    'official_seal',
    official_seal:     'official_seal',
    official_signature:'official_signature',
};

export const SUPPORTED_FIELDS = [
    // ── Core Certificate Text Fields ──────────────────────────────────────
    { id: 'recipient_name',            label: 'اسم المستفيد',                       type: 'text',     defaultFontSize: 42, defaultColor: '#000000', defaultFontFamily: 'Cairo',   defaultWeight: 'bold',   supportsPrefix: true },
    { id: 'certificate_title',         label: 'عنوان الشهادة (شكر وتقدير)',          type: 'text',     defaultFontSize: 34, defaultColor: '#0d1f3c', defaultFontFamily: 'Cairo',   defaultWeight: '900' },
    { id: 'reason',                    label: 'نص التكريم (Appreciation Text)',       type: 'textarea', defaultFontSize: 24, defaultColor: '#333333', defaultFontFamily: 'Amiri',   defaultWeight: 'normal' },
    { id: 'wishes_text',               label: 'النص الختامي (الدعاء)',               type: 'textarea', defaultFontSize: 20, defaultColor: '#555555', defaultFontFamily: 'Amiri',   defaultWeight: 'normal', defaultContent: '',                      bindingKey: 'certificate_closing_text' },

    // ── Official Identity Text Fields (from system-settings) ─────────────
    { id: 'certificate_header_text',   label: 'نص رأس الشهادة الرسمي',              type: 'textarea', defaultFontSize: 22, defaultColor: '#333333', defaultFontFamily: 'Amiri',   defaultWeight: 'normal', defaultContent: '', bindingKey: 'certificate_header_text' },
    { id: 'certificate_closing_text',  label: 'النص الختامي الرسمي',                type: 'textarea', defaultFontSize: 18, defaultColor: '#555555', defaultFontFamily: 'Amiri',   defaultWeight: 'normal', defaultContent: '', bindingKey: 'certificate_closing_text' },

    // ── General Manager Fields ────────────────────────────────────────────
    { id: 'general_manager_name',      label: 'اسم المدير العام',                   type: 'text',     defaultFontSize: 18, defaultColor: '#000000', defaultFontFamily: 'Cairo',   defaultWeight: 'bold',   bindingKey: 'general_manager_name' },
    { id: 'general_manager_title',     label: 'مسمى المدير العام',                  type: 'text',     defaultFontSize: 14, defaultColor: '#444444', defaultFontFamily: 'Cairo',   defaultWeight: 'normal', bindingKey: 'general_manager_title' },
    { id: 'general_manager_signature', label: 'توقيع المدير العام',                 type: 'image',    defaultWidth: 160,   defaultHeight: 90,                                                               bindingKey: 'general_manager_signature' },

    // ── Assistant Planning Director Fields ────────────────────────────────
    { id: 'assistant_planning_name',      label: 'اسم مساعد المدير (التخطيط)',      type: 'text',     defaultFontSize: 16, defaultColor: '#000000', defaultFontFamily: 'Cairo',   defaultWeight: 'bold',   bindingKey: 'assistant_planning_name' },
    { id: 'assistant_planning_title',     label: 'مسمى مساعد المدير (التخطيط)',     type: 'text',     defaultFontSize: 13, defaultColor: '#444444', defaultFontFamily: 'Cairo',   defaultWeight: 'normal', bindingKey: 'assistant_planning_title' },
    { id: 'assistant_planning_signature', label: 'توقيع مساعد المدير (التخطيط)',    type: 'image',    defaultWidth: 130,   defaultHeight: 70,                                                               bindingKey: 'assistant_planning_signature' },

    // ── Legacy / General Fields ───────────────────────────────────────────
    { id: 'date',                label: 'التاريخ المطبوع',      type: 'text',  defaultFontSize: 16, defaultColor: '#666666', defaultFontFamily: 'Cairo',     defaultWeight: 'bold' },
    { id: 'serial_number',       label: 'الرقم التسلسلي',       type: 'text',  defaultFontSize: 14, defaultColor: '#888888', defaultFontFamily: 'monospace',  defaultWeight: 'normal' },
    { id: 'manager_name',        label: 'اسم المدير المطبوع',   type: 'text',  defaultFontSize: 18, defaultColor: '#000000', defaultFontFamily: 'Cairo',     defaultWeight: 'bold',   bindingKey: 'general_manager_name' },
    { id: 'assistant_name',      label: 'اسم المساعد المطبوع',  type: 'text',  defaultFontSize: 16, defaultColor: '#000000', defaultFontFamily: 'Cairo',     defaultWeight: 'bold',   bindingKey: 'assistant_planning_name' },
    { id: 'manager_signature',   label: 'توقيع المدير العام',   type: 'image', defaultWidth: 150,   defaultHeight: 80,                                                                   bindingKey: 'general_manager_signature' },
    { id: 'assistant_signature', label: 'توقيع المساعد',         type: 'image', defaultWidth: 120,   defaultHeight: 60,                                                                   bindingKey: 'assistant_planning_signature' },
    { id: 'official_stamp',      label: 'الختم الرسمي',          type: 'image', defaultWidth: 120,   defaultHeight: 120,                                                                  bindingKey: 'official_seal' },
    { id: 'official_seal',       label: 'الختم الرسمي (الإعدادات)',   type: 'image', defaultWidth: 120, defaultHeight: 120,                                                              bindingKey: 'official_seal' },
    { id: 'official_signature',  label: 'التوقيع الرسمي (عام)', type: 'image', defaultWidth: 140,   defaultHeight: 80,                                                                   bindingKey: 'official_signature' },
    { id: 'qr_code',             label: 'رمز التحقق (QR)',       type: 'qr',   defaultWidth: 80,    defaultHeight: 80 }
];

export const getFieldMeta = (fieldId) => {
    return SUPPORTED_FIELDS.find(f => f.id === fieldId) || null;
};

// Neutral marks for design tools: official images are not needed to place a field
const designMark = (text, width, height) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Tahoma, Arial, sans-serif" text-anchor="middle"><rect x="3" y="3" width="${width - 6}" height="${height - 6}" rx="8" fill="none" stroke="#64748b" stroke-width="2" stroke-dasharray="8 6"/><text x="${width / 2}" y="${height / 2 + 9}" font-size="25" fill="#64748b">${text}</text></svg>`
)}`;
const DESIGN_MARKS = {
    director: designMark('توقيع المدير العام', 300, 104),
    assistant: designMark('توقيع المساعد', 260, 104),
    official: designMark('التوقيع الرسمي', 260, 104),
    stamp: designMark('الختم الرسمي', 240, 240)
};

/**
 * The only source of signature and stamp images. Before the assistant's approval there are
 * none; until the final approval only the assistant's; then all of them, from the snapshots.
 */
const stageImage = (kind, dataContext) => {
    const status = dataContext?.status || 'DRAFT';
    if (status === 'DESIGN') return DESIGN_MARKS[kind];
    const final = status === 'FINAL_APPROVED' || status === 'ARCHIVED';
    if (!final && !(status === 'APPROVED_BY_ASSISTANT' && kind === 'assistant')) return '';
    const snap = dataContext?.certificateSnapshot || {};
    const manager = dataContext?.managerSnapshot || {};
    switch (kind) {
        case 'director':  return manager.directorSignature || snap.signature_1 || '';
        case 'assistant': return dataContext?.assistantSnapshot?.visaSignature || snap.signature_2 || '';
        case 'stamp':     return manager.stamp || snap.official_stamp || '';
        default:          return snap.signature_3 || '';
    }
};

const DYNAMIC_IMAGES = {
    signature_1: 'director', directorSignature: 'director', general_manager_signature: 'director',
    signature_2: 'assistant', visaSignature: 'assistant', assistant_planning_signature: 'assistant',
    signature_3: 'official', official_signature: 'official',
    official_stamp: 'stamp', stamp: 'stamp', official_seal: 'stamp'
};

/**
 * resolveFieldValue — Single Source of Truth for field value resolution.
 *
 * @param {object} field      - The field object from the template
 * @param {object} meta       - Result of getFieldMeta(field.fieldId)
 * @param {object} dataContext - Runtime certificate data (recipient name, reason, etc.)
 * @param {object} settings   - System settings from AuthContext / settingService
 * @returns {string|null}     - Resolved display value
 */
export const resolveFieldValue = (field, meta, dataContext = {}, settings = {}) => {
    const isDirectorSignature = 
        field.fieldId === 'general_manager_signature' || 
        field.fieldId === 'manager_signature' || 
        field.fieldId === 'directorSignature' || 
        field.fieldId === 'signature_1' ||
        field.bindingKey === 'general_manager_signature' ||
        field.bindingKey === 'directorSignature' ||
        field.bindingKey === 'signature_1';

    const isStamp = 
        field.fieldId === 'official_stamp' || 
        field.fieldId === 'official_seal' || 
        field.fieldId === 'stamp' ||
        field.bindingKey === 'official_seal' ||
        field.bindingKey === 'stamp' ||
        field.bindingKey === 'official_stamp';

    const isAssistantSignature = 
        field.fieldId === 'assistant_planning_signature' || 
        field.fieldId === 'assistant_signature' || 
        field.fieldId === 'visaSignature' || 
        field.fieldId === 'signature_2' ||
        field.bindingKey === 'assistant_planning_signature' ||
        field.bindingKey === 'visaSignature' ||
        field.bindingKey === 'signature_2';

    const isOfficialSignature = 
        field.fieldId === 'official_signature' || 
        field.fieldId === 'signature_3' ||
        field.bindingKey === 'official_signature' ||
        field.bindingKey === 'signature_3';

    // ─── Images follow the approval stage only, never the settings ───
    if (isDirectorSignature) return stageImage('director', dataContext) || null;
    if (isAssistantSignature) return stageImage('assistant', dataContext) || null;
    if (isStamp) return stageImage('stamp', dataContext) || null;
    if (isOfficialSignature) return stageImage('official', dataContext) || null;

    // 0. Check certificateSnapshot first for template fields (backward compatibility with GM/Assistant changes)
    const snap = dataContext?.certificateSnapshot || {};
    if (snap && Object.keys(snap).length > 0) {
        if ((field.fieldId === 'general_manager_name' || field.fieldId === 'manager_name') && snap.approver_name) return snap.approver_name;
        if (field.fieldId === 'general_manager_title' && snap.approver_title) return snap.approver_title;
        if ((field.fieldId === 'assistant_planning_name' || field.fieldId === 'assistant_name') && snap.signer_name) return snap.signer_name;
        if (field.fieldId === 'assistant_planning_title' && snap.signer_title) return snap.signer_title;
    }

    // 1. Runtime data has highest priority (recipient name, reason, date, serial, qr_code)
    const runtimeValue = dataContext?.[field.fieldId];
    if (runtimeValue !== undefined && runtimeValue !== null && runtimeValue !== '') {
        return runtimeValue;
    }

    // 2. bindingKey on the field instance (set by designer in TemplateMapper)
    if (field.bindingKey && settings?.[field.bindingKey] !== undefined && settings?.[field.bindingKey] !== null) {
        return settings[field.bindingKey];
    }

    // 3. bindingKey from field-type meta (defined in SUPPORTED_FIELDS)
    if (meta?.bindingKey && settings?.[meta.bindingKey] !== undefined && settings?.[meta.bindingKey] !== null) {
        return settings[meta.bindingKey];
    }

    // 4. FIELD_BINDING_KEYS registry (legacy resolution for old templates without bindingKey on field)
    const registryKey = FIELD_BINDING_KEYS[field.fieldId];
    if (registryKey && settings?.[registryKey] !== undefined && settings?.[registryKey] !== null) {
        return settings[registryKey];
    }

    // 5. Frozen textContent snapshot (backward compat)
    if (field.textContent !== undefined && field.textContent !== '') {
        return field.textContent;
    }

    // 6. Placeholder
    return null;
};

/**
 * Extracts data payload for specific fields (legacy helper)
 */
export const injectData = (fieldId, dataContext) => {
    if (!dataContext) return '';
    return dataContext[fieldId] || '';
};

/**
 * Dynamic Sanitizer / Formatter for recipient name.
 * Prevents duplicate/double prefixes, preserves prefix/title on old records,
 * and formats using a single space separator.
 * 
 * @param {object} cert - The certificate object containing recipientName and prefix
 * @returns {string} - Clean display name
 */
export const getRecipientDisplayName = (cert) => {
    if (!cert) return '';
    // Imported from Excel: printed exactly as written in the file
    if (cert.nameVerbatim) return cert.recipientName || '';
    let name = (cert.recipientName || '').trim();
    let prefix = (cert.prefix || '').trim();

    // Clean up slashes in name if any (e.g. "الدكتور/ أحمد" -> "الدكتور أحمد")
    name = name.replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ').trim();

    if (prefix) {
        // Prevent double prefix
        if (name.startsWith(prefix + ' ') || name === prefix) {
            return name;
        }
        return `${prefix} ${name}`;
    }

    return name;
};

/**
 * Extracts and cleans prefix and raw name from typed/imported input names.
 * Ensures the prefix is isolated, the name is saved raw, and duplicate prefixing is prevented.
 * 
 * @param {string} inputName - The typed or imported beneficiary name (might contain prefix)
 * @param {string} selectedPrefix - The selected prefix from the UI
 * @param {string[]} officialTitles - Supported official prefixes from settings
 * @returns {{prefix: string, rawName: string}} - Extracted prefix and raw name
 */
export const extractPrefixAndName = (inputName, selectedPrefix = '', officialTitles = []) => {
    let name = (inputName || '').trim();
    // Normalize slashes and spacing
    name = name.replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ').trim();

    let prefix = (selectedPrefix || '').trim();

    // Standard list of titles to check if officialTitles is empty
    const titlesToCheck = officialTitles.length > 0 
        ? officialTitles 
        : ['الدكتور', 'الدكتورة', 'الأستاذ', 'الأستاذة', 'المهندس', 'الشيخ', 'الدكتورة', 'أ.', 'د.'];

    // Sort titles by length descending to match longest first
    const sortedTitles = [...new Set(titlesToCheck)].filter(Boolean).sort((a, b) => b.length - a.length);

    // Check if the name starts with any known prefix
    let detectedPrefix = '';
    for (const title of sortedTitles) {
        if (name.startsWith(title + ' ')) {
            detectedPrefix = title;
            name = name.substring(title.length + 1).trim();
            break;
        } else if (name === title) {
            detectedPrefix = title;
            name = '';
            break;
        }
    }

    // Resolve prefix: if a prefix was detected in the name text, use it.
    // Otherwise, use the selectedPrefix from the UI.
    const finalPrefix = detectedPrefix || prefix;

    return {
        prefix: finalPrefix,
        rawName: name
    };
};

/**
 * Prints a titled recipient the way official certificates address them:
 * "الزميل يوسف العنزي" → "للزميل / يوسف العنزي". Names without a known title are unchanged.
 */
export const formatAddressedName = (displayName, officialTitles = []) => {
    const { prefix, rawName } = extractPrefixAndName(displayName, '', officialTitles || []);
    if (!prefix || !rawName) return displayName;
    const addressed = prefix.startsWith('ال') ? `لل${prefix.slice(2)}` : prefix;
    return `${addressed} / ${rawName}`;
};

/**
 * resolveDynamicField — Resolves standard and dynamic fields from settings or snapshots.
 *
 * @param {string} dynamicType - The type/key of the dynamic variable
 * @param {object} dataContext - Certificate context containing snapshots
 * @param {object} settings    - Live system settings
 * @returns {string}           - Resolved string value or image base64
 */
export const resolveDynamicField = (dynamicType, dataContext = {}, settings = {}) => {
    if (DYNAMIC_IMAGES[dynamicType]) return stageImage(DYNAMIC_IMAGES[dynamicType], dataContext);

    // 1. Read from certificateSnapshot first
    const snap = dataContext?.certificateSnapshot || {};
    if (snap && snap[dynamicType] !== undefined && snap[dynamicType] !== null && snap[dynamicType] !== '') {
        return snap[dynamicType];
    }

    // 2. Read from legacy managerSnapshot/assistantSnapshot
    const assistant = dataContext?.assistantSnapshot || {};
    const manager = dataContext?.managerSnapshot || {};

    if (dynamicType === 'signer_name') {
        return assistant.visaName || settings.assistant_planning_name || settings.visaName || '';
    }
    if (dynamicType === 'signer_title') {
        return assistant.visaLabel || settings.assistant_planning_title || settings.visaLabel || 'مساعد المدير العام للتخطيط';
    }
    if (dynamicType === 'approver_name') {
        return manager.directorName || settings.general_manager_name || settings.directorName || '';
    }
    if (dynamicType === 'approver_title') {
        return manager.directorTitle || settings.general_manager_title || settings.directorTitle || 'مدير عام فرع وزارة الصحة بالحدود الشمالية';
    }
    return '';
};

/**
 * buildCertificateSnapshot — Captures a minimal snapshot of dynamic variables active at generation time.
 *
 * @param {object} settings - The live settings object from AuthContext
 * @returns {object}        - Captured certificateSnapshot object
 */
export const buildCertificateSnapshot = (settings = {}) => {
    return {
        signer_name: settings.assistant_planning_name || settings.visaName || '',
        signer_title: settings.assistant_planning_title || settings.visaLabel || '',
        approver_name: settings.general_manager_name || settings.directorName || '',
        approver_title: settings.general_manager_title || settings.directorTitle || '',
        // Filled by the approval engine at the stage where each one is given
        signature_1: '',
        signature_2: '',
        signature_3: '',
        official_stamp: ''
    };
};

/**
 * getLayerZIndex — Resolves visual stacking order z-index based on field type/ID.
 * 
 * Layer 1: Background (implicit or zIndex 0/10)
 * Layer 2: Decorative Elements (zIndex 20)
 * Layer 3: Official Stamps (zIndex 30)
 * Layer 4: Signatures (zIndex 40)
 * Layer 5: Static Certificate Text (zIndex 50)
 * Layer 6: Dynamic Text + QR (zIndex 60)
 * 
 * @param {object} field - Field item to evaluate
 * @returns {number}     - z-index value representing the target layer
 */
export const getLayerZIndex = (field) => {
    if (!field) return 10;
    const id = (field.id || '').toLowerCase();
    const fieldId = (field.fieldId || '').toLowerCase();
    const name = (field.name || '').toLowerCase();
    const dynamicType = (field.dynamicType || '').toLowerCase();
    const type = (field.type || '').toLowerCase();

    // Layer 3: Official Stamps
    const isStamp = 
        id === 'official_stamp' || 
        id === 'official_seal' || 
        id === 'stamp' ||
        fieldId === 'official_stamp' || 
        fieldId === 'official_seal' || 
        fieldId === 'stamp' ||
        name === 'official_stamp' || 
        name === 'official_seal' || 
        name === 'stamp' ||
        dynamicType === 'official_stamp' ||
        type === 'stamp';
    if (isStamp) return 30;

    // Layer 4: Signatures
    const isSignature = 
        id.includes('signature') || 
        id.includes('sig') ||
        fieldId.includes('signature') || 
        fieldId.includes('sig') ||
        name.startsWith('signature') || 
        name.includes('sig') ||
        dynamicType.startsWith('signature') ||
        type === 'signature';
    if (isSignature) return 40;

    // Layer 6: Dynamic Text (Names / Titles / Certificate Number / QR)
    const isQR = type === 'qr' || id === 'qr_code' || id === 'qr' || fieldId === 'qr_code' || name === 'qr_code';
    const isDynamicText = 
        id === 'recipient_name' || 
        id === 'recipientname' ||
        id === 'name' || 
        id === 'reason' || 
        id === 'date' || 
        id === 'serial' || 
        id === 'serial_number' ||
        id === 'director-name' || 
        id === 'visa-name' || 
        fieldId === 'recipient_name' || 
        fieldId === 'reason' || 
        fieldId === 'date' || 
        fieldId === 'serial_number' ||
        name === 'recipient_name' || 
        name === 'recipientname' ||
        name === 'reason' || 
        name === 'reasontext' ||
        name === 'date' || 
        name === 'serial' || 
        name === 'serial_number' ||
        dynamicType === 'signer_name' || 
        dynamicType === 'signer_title' || 
        dynamicType === 'approver_name' || 
        dynamicType === 'approver_title' ||
        name === 'signer_name' || 
        name === 'signer_title' || 
        name === 'approver_name' || 
        name === 'approver_title';

    if (isQR || isDynamicText) return 60;

    // Layer 5: Static Certificate Text
    const isText = type === 'text' || type === 'textarea' || !type;
    if (isText) return 50;

    // Layer 2: Decorative Elements (shapes, logos, borders, custom images that are not stamps/signatures)
    return 20;
};



