/**
 * 📊 local.provider.js
 * High-fidelity Offline Database Provider for mohararcert.
 * Decoupled enterprise storage provider supporting full asset registries, version histories, and frozen snapshots.
 */

import { CERTIFICATE_SCREENSHOT_PRESET_SETTINGS } from '../../config/certificatePreset.js';
import { diagnosticsStore } from '../../utils/diagnosticsStore.js';
import { applyCorrection, recordCorrection, getRevision, diffRevisions, currentRevision } from '../../engine/CertificateView/correction.js';
import { packImages, unpackImages, mapStrings } from '../imageVault.js';
import { isRetiredAsset, hasRetiredAsset, matchRetiredAsset } from '../../config/retiredAssets.js';
import { sealTemplates, assertLocked, restoreLocked, LOCK_MESSAGE } from '../templateLock.js';
import { verifyLoginPassword } from '../loginPassword.js';
import { assertTransition, assertIssuable, isFinalized, getPrintBlocker, canUseLetterhead } from '../../engine/ApprovalEngine/approvalState.js';
import {
    IMAGE_SETTINGS, publicSettings, withoutEngineKeys, visibleCertificate, voidApprovals,
    canView, canEdit, isOwner, isReleased, isSystemAdmin
} from '../../engine/ApprovalEngine/visibility.js';
import { buildCertificateSnapshot, getRecipientDisplayName } from '../../engine/FieldEngine/FieldEngine.js';
import { createApprovedSnapshot, isFrozen, pinTemplate, missingBackgrounds, readAsDataUrls } from '../../engine/CertificateView/approvedSnapshot.js';
import {
    createMinistryTemplate, installMinistryTemplate,
    MINISTRY_HEADER_TEXT, MINISTRY_CLOSING_TEXT, LEGACY_HEADER_TEXT, LEGACY_CLOSING_TEXT
} from '../../config/ministryCertificateTemplate.js';


const MOCK_USERS = [
    { id: 'usr-1', email: 'creator@moh.gov.sa', role: 'CREATOR', name: 'سلمان الرويلي' },
    { id: 'usr-2', email: 'assistant@moh.gov.sa', role: 'ASSISTANT_MANAGER', name: 'مساعد المدير العام للتخطيط' },
    { id: 'usr-2b', email: 'aalanazi142@moh.gov.sa', role: 'ASSISTANT_MANAGER', name: 'مساعد المدير العام للتخطيط' },
    { id: 'usr-3', email: 'manager@moh.gov.sa', role: 'GENERAL_MANAGER', name: 'مدير فرع وزارة الصحة بالحدود الشمالية' },
    { id: 'usr-4', email: 'admin@moh.gov.sa', role: 'SUPER_ADMIN', name: 'يوسف العنزي' }
];

const DEFAULT_SETTINGS = {
    ...CERTIFICATE_SCREENSHOT_PRESET_SETTINGS,
    orgName: 'وزارة الصحة',
    orgSubName: 'فرع الوزارة بالحدود الشمالية',

    // ─── Official Certificate Texts ───────────────────────────────────────
    certificate_header_text: MINISTRY_HEADER_TEXT,
    certificate_closing_text: MINISTRY_CLOSING_TEXT,

    // ─── General Manager (المدير العام) ──────────────────────────────────
    general_manager_name: 'أ. منصور بن سالم الرشيدي',
    general_manager_title: 'مدير عام فرع وزارة الصحة بمنطقة الحدود الشمالية',
    general_manager_signature: null,

    // ─── Legacy aliases (backward compat) ────────────────────────────────
    directorName: 'أ. منصور بن سالم الرشيدي',
    directorTitle: 'مدير عام فرع وزارة الصحة بمنطقة الحدود الشمالية',
    directorSignature: null,

    // ─── Assistant Director General for Planning & Transformation ────────
    assistant_planning_name: 'أ. أحمد بن محمد السويلم',
    assistant_planning_title: 'مساعد المدير العام للتخطيط والتحول',
    assistant_planning_signature: null,
    assistant_planning_enabled: true,

    // ─── Legacy visa aliases (backward compat) ────────────────────────────
    visaLabel: 'مساعد المدير العام للتخطيط والتحول',
    visaName: 'أ. أحمد بن محمد السويلم',
    visaSignature: null,

    // ─── Unified Signatures & Stamps ─────────────────────────────────────
    signature_1: null,
    signature_2: null,
    signature_3: null,
    official_stamp: null,

    // ─── Official Seal ───────────────────────────────────────────────────
    official_seal: null,
    stamp: null,
    stampOpacity: 0.85,
    stampSize: 125,
    stampRotation: -8,

    // ─── Official Signature (general-purpose) ────────────────────────────
    official_signature: null,

    // ─── Official Titles (Prefixes) ──────────────────────────────────────
    official_titles: ['الأستاذ', 'الأستاذة', 'الدكتور', 'الدكتورة', 'المهندس', 'المهندسة', 'الزميل', 'الزميلة'],
    prefixes: ['الأستاذ', 'الأستاذة', 'الدكتور', 'الدكتورة', 'المهندس', 'المهندسة', 'الزميل', 'الزميلة'],

    rbacSettings: {
        CREATOR: ['CREATE_CERTIFICATE', 'EDIT_DRAFT', 'VIEW_MY_CERTIFICATES', 'EXPORT_PREVIEW'],
        ASSISTANT_MANAGER: ['VIEW_PENDING', 'APPROVE_VISA', 'REJECT_VISA', 'RETURN_VISA'],
        GENERAL_MANAGER: ['VIEW_PENDING', 'APPROVE_FINAL', 'REJECT_FINAL', 'BULK_APPROVE'],
        SUPER_ADMIN: ['*']
    }
};

const SEED_TEMPLATES = [createMinistryTemplate()];

const SEED_CERTIFICATES = [
    {
        id: 'cert-101',
        recipientName: 'محمد بن عبد الله العتيبي',
        event: 'دورة الأمن السيبراني المتقدمة للقيادات',
        date: '14 ذو القعدة 1447هـ',
        serial: '202600001',
        status: 'DRAFT',
        createdBy: 'usr-1',
        creatorName: 'سلمان الرويلي',
        createdAt: new Date(Date.now() - 48 * 3600000).toISOString(),
        updatedAt: new Date(Date.now() - 48 * 3600000).toISOString(),
        comments: '',
        workflowHistory: [
            { stage: 'DRAFT', timestamp: new Date(Date.now() - 48 * 3600000).toISOString(), user: 'سلمان الرويلي' }
        ],
        showQR: true
    }
];

const SEED_GOVERNMENT_ASSETS = [
    {
        id: 'asset-1',
        name: 'الشعار الرسمي لوزارة الصحة السعودية',
        category: 'LOGOS', // LOGOS, SIGNATURES, STAMPS, FONTS
        url: '/logo_moh.png',
        department: 'التخطيط والتحول الرقمي',
        version: 1,
        uploadedBy: 'usr-4',
        createdAt: new Date().toISOString()
    }
];

class LocalDatabase {
    constructor() {
        this.prefix = 'mohararcert_db_';
        this.initStorage();
    }

    initStorage() {
        try {
            if (!localStorage.getItem(this.prefix + 'users')) {
                localStorage.setItem(this.prefix + 'users', JSON.stringify(MOCK_USERS));
            }
            if (!localStorage.getItem(this.prefix + 'settings')) {
                localStorage.setItem(this.prefix + 'settings', JSON.stringify(DEFAULT_SETTINGS));
            }
            this.dropRetiredSettings();
            const templatesKey = this.prefix + 'templates';
            let templates = null;
            try {
                templates = JSON.parse(localStorage.getItem(templatesKey));
            } catch (e) {}

            if (!templates || templates.length === 0) {
                localStorage.setItem(templatesKey, JSON.stringify(SEED_TEMPLATES));
            } else {
                // Migration: If tpl-1 exists and has no fields or is missing fields, update it.
                const tplIndex = templates.findIndex(t => t.id === 'tpl-1');
                if (tplIndex !== -1 && (!templates[tplIndex].fields || templates[tplIndex].fields.length === 0)) {
                    templates[tplIndex].fields = SEED_TEMPLATES[0].fields;
                    localStorage.setItem(templatesKey, JSON.stringify(templates));
                }
            }
            this.installMinistryDesign(templatesKey);
            if (!localStorage.getItem(this.prefix + 'certificates')) {
                localStorage.setItem(this.prefix + 'certificates', JSON.stringify(SEED_CERTIFICATES));
            }
            if (!localStorage.getItem(this.prefix + 'government_assets')) {
                localStorage.setItem(this.prefix + 'government_assets', JSON.stringify(SEED_GOVERNMENT_ASSETS));
            }
            if (!localStorage.getItem(this.prefix + 'audit_logs')) {
                localStorage.setItem(this.prefix + 'audit_logs', JSON.stringify([]));
            }
            if (!localStorage.getItem(this.prefix + 'notifications')) {
                localStorage.setItem(this.prefix + 'notifications', JSON.stringify([]));
            }
            if (!localStorage.getItem(this.prefix + 'forms')) {
                const seedForms = [
                    {
                        id: 'form-seed-1',
                        name: 'نموذج التميز الطبي العام v1',
                        templateId: 'tpl-1',
                        templateName: 'شهادة شكر وتقدير الفرع',
                        orientation: 'landscape',
                        status: 'PUBLISHED',
                        enabled: true,
                        version: 1,
                        createdBy: 'usr-4',
                        createdByName: 'يوسف العنزي',
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                        usageCount: 0,
                        fields: [
                            {
                                id: 'fld-1',
                                name: 'recipientName',
                                label: 'اسم الموظف المكرم',
                                type: 'text',
                                x: 200,
                                y: 350,
                                width: 722,
                                height: 50,
                                required: true,
                                certificateMapping: 'recipientName'
                            },
                            {
                                id: 'fld-2',
                                name: 'reasonText',
                                label: 'نص التكريم المفصل',
                                type: 'textarea',
                                x: 200,
                                y: 440,
                                width: 722,
                                height: 100,
                                required: true,
                                certificateMapping: 'reasonText'
                            }
                        ]
                    }
                ];
                localStorage.setItem(this.prefix + 'forms', JSON.stringify(seedForms));
            }

            // Naming & Prefix Migration + Legacy Repair Tool
            const certsKey = this.prefix + 'certificates';
            let certs = null;
            try {
                certs = JSON.parse(localStorage.getItem(certsKey));
            } catch (e) {}

            if (certs && certs.length > 0) {
                let settings = null;
                try {
                    settings = JSON.parse(localStorage.getItem(this.prefix + 'settings'));
                } catch (e) {}
                if (!settings) {
                    settings = DEFAULT_SETTINGS;
                }

                let correctedCount = 0;
                let repairedCount = 0;
                let corruptionFlaggedCount = 0;
                const officialTitles = DEFAULT_SETTINGS.official_titles;
                
                const updatedCerts = certs.map(c => {
                    // Approved and frozen: never repaired, renamed or completed from today's settings
                    if (isFrozen(c)) return c;

                    let changed = false;

                    // 1. Repair / Populate missing signatures/stamps in legacy snapshots
                    const needsRepair = !c.stageRules && (
                        c.status === 'APPROVED_BY_ASSISTANT' || 
                        c.status === 'FINAL_APPROVED' || 
                        c.status === 'ARCHIVED');

                    if (needsRepair) {
                        if (!c.certificateSnapshot) {
                            c.certificateSnapshot = {};
                            changed = true;
                        }
                        
                        const snap = c.certificateSnapshot;

                        // ─── Phase A: Cross-Snapshot Restorations ───
                        // 1. Assistant / Visa Signature
                        let activeVisaSig = c.assistantSnapshot?.visaSignature || snap.signature_2;
                        
                        // 2. Director / General Manager Signature & Stamp (Only for FINAL_APPROVED or ARCHIVED)
                        let activeDirectorSig = null;
                        let activeStampVal = null;
                        if (c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED') {
                            activeDirectorSig = c.managerSnapshot?.directorSignature || snap.signature_1;
                            activeStampVal = c.managerSnapshot?.stamp || snap.official_stamp;
                        }

                        // ─── Phase B: Current Settings Fallback (if still missing from snapshots) ───
                        if (!activeVisaSig) {
                            activeVisaSig = settings.visaSignature || settings.assistant_planning_signature || settings.signature_2 || null;
                        }
                        if ((c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED') && !activeDirectorSig) {
                            activeDirectorSig = settings.directorSignature || settings.general_manager_signature || settings.signature_1 || null;
                        }
                        if ((c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED') && !activeStampVal) {
                            activeStampVal = settings.stamp || settings.official_seal || settings.official_stamp || null;
                        }

                        // ─── Phase C: Apply Restored Values ───
                        // 1. Assistant Approval Signature
                        if (activeVisaSig) {
                            if (!c.assistantSnapshot) {
                                c.assistantSnapshot = {
                                    visaName: settings.visaName || 'أ. أحمد بن محمد السويلم',
                                    visaLabel: settings.visaLabel || 'مساعد المدير العام للتخطيط والتحول',
                                    approvedAt: c.updatedAt || new Date().toISOString()
                                };
                                changed = true;
                            }
                            if (c.assistantSnapshot.visaSignature !== activeVisaSig) {
                                c.assistantSnapshot.visaSignature = activeVisaSig;
                                changed = true;
                                repairedCount++;
                            }
                            if (snap.signature_2 !== activeVisaSig) {
                                snap.signature_2 = activeVisaSig;
                                changed = true;
                                repairedCount++;
                            }
                        }

                        // 2. Manager Approval Signature and Stamp (Only if FINAL_APPROVED or ARCHIVED)
                        if (c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED') {
                            if (activeDirectorSig || activeStampVal) {
                                if (!c.managerSnapshot) {
                                    c.managerSnapshot = {
                                        directorName: settings.directorName || 'أ. منصور بن سالم الرشيدي',
                                        directorTitle: settings.directorTitle || 'مدير عام فرع وزارة الصحة بمنطقة الحدود الشمالية',
                                        approvedAt: c.updatedAt || new Date().toISOString()
                                    };
                                    changed = true;
                                }
                                if (activeDirectorSig) {
                                    if (c.managerSnapshot.directorSignature !== activeDirectorSig) {
                                        c.managerSnapshot.directorSignature = activeDirectorSig;
                                        changed = true;
                                        repairedCount++;
                                    }
                                    if (snap.signature_1 !== activeDirectorSig) {
                                        snap.signature_1 = activeDirectorSig;
                                        changed = true;
                                        repairedCount++;
                                    }
                                }
                                if (activeStampVal) {
                                    if (c.managerSnapshot.stamp !== activeStampVal) {
                                        c.managerSnapshot.stamp = activeStampVal;
                                        changed = true;
                                        repairedCount++;
                                    }
                                    if (snap.official_stamp !== activeStampVal) {
                                        snap.official_stamp = activeStampVal;
                                        changed = true;
                                        repairedCount++;
                                    }
                                }
                            }
                        }

                        // Also sync official_signature / signature_3 if not set
                        if (!snap.signature_3 && (settings.official_signature || settings.signature_3)) {
                            snap.signature_3 = settings.official_signature || settings.signature_3;
                            changed = true;
                            repairedCount++;
                        }

                        // ─── Phase D: Check if still missing and flag as historical glitch ───
                        const visaMissing = !c.assistantSnapshot || !c.assistantSnapshot.visaSignature || !snap.signature_2;
                        const directorMissing = (c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED') && (!c.managerSnapshot || !c.managerSnapshot.directorSignature || !snap.signature_1);
                        const stampMissing = (c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED') && (!c.managerSnapshot || !c.managerSnapshot.stamp || !snap.official_stamp);

                        if (visaMissing || directorMissing || stampMissing) {
                            if (!c.legacyCorruptionDetected) {
                                c.legacyCorruptionDetected = true;
                                c.legacyGlitchMark = 'AFFECTED_BY_HISTORICAL_GLITCH';
                                c.legacyGlitchMessage = 'هذه المعاملة متأثرة بخلل تاريخي في البيانات (فقدان التوقيع أو الختم).';
                                changed = true;
                                corruptionFlaggedCount++;
                            }
                        } else {
                            if (c.legacyCorruptionDetected) {
                                c.legacyCorruptionDetected = false;
                                c.legacyGlitchMark = undefined;
                                c.legacyGlitchMessage = undefined;
                                changed = true;
                            }
                        }
                    }

                    // Names imported from Excel are printed exactly as written
                    if (c.nameVerbatim) {
                        if (changed) correctedCount++;
                        return c;
                    }

                    // 2. Clean up duplicate prefixes in rawName if any (e.g. "الدكتور الدكتور أحمد" -> "أحمد")
                    let rawName = c.recipientName || '';
                    let prefix = c.prefix || '';
                    let cleanName = rawName.replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ').trim();
                    
                    const sortedTitles = [...new Set(officialTitles)].filter(Boolean).sort((a, b) => b.length - a.length);
                    
                    let detectedPrefix = '';
                    for (const title of sortedTitles) {
                        while (cleanName.startsWith(title + ' ')) {
                            detectedPrefix = title;
                            cleanName = cleanName.substring(title.length + 1).trim();
                            changed = true;
                        }
                    }

                    const finalPrefix = prefix || detectedPrefix;
                    if (c.prefix !== finalPrefix) {
                        c.prefix = finalPrefix;
                        changed = true;
                    }
                    if (c.recipientName !== cleanName) {
                        c.recipientName = cleanName;
                        c.rawName = cleanName;
                        changed = true;
                    }

                    if (changed) {
                        correctedCount++;
                    }
                    return c;
                });

                if (correctedCount > 0) {
                    localStorage.setItem(certsKey, JSON.stringify(updatedCerts));
                    console.log(`[Database Migration] Checked and corrected/repaired certificates. Total: ${correctedCount}, Repaired values: ${repairedCount}, Corrupt flagged: ${corruptionFlaggedCount}.`);
                    if (typeof window !== 'undefined') window.migratedCertificatesCount = (window.migratedCertificatesCount || 0) + correctedCount;
                }
            }
            this.lockApprovedModel();
            this.freezeApprovedCertificates();
        } catch (e) {
            console.error('Failed to initialize local database storage: ', e);
        }
    }

    // A signature or stamp setting that names a removed public file counts as not uploaded
    dropRetiredSettings() {
        const key = this.prefix + 'settings';
        const settings = JSON.parse(localStorage.getItem(key));
        if (!hasRetiredAsset(settings)) return;
        localStorage.setItem(key, JSON.stringify(mapStrings(settings, v => (isRetiredAsset(v) ? '' : v))));
    }

    // Puts the original image back into certificates that still name its removed public file
    async restoreRetiredImage(dataUrl) {
        const path = await matchRetiredAsset(dataUrl);
        if (!path) return 0;
        const swap = (v) => (v === path ? dataUrl : v);
        let restored = 0;
        const certs = this.getItem('certificates').map(c => {
            if (!hasRetiredAsset(c)) return c;
            const next = mapStrings(c, swap);
            if (JSON.stringify(next) === JSON.stringify(c)) return c;
            restored++;
            return next;
        });
        if (restored) this.setItem('certificates', certs);
        return restored;
    }

    getSeals() {
        try {
            return JSON.parse(localStorage.getItem(this.prefix + 'template_seals')) || {};
        } catch (e) {
            return {};
        }
    }

    lockApprovedModel() {
        const seals = sealTemplates(this.getItem('templates'), this.getSeals());
        if (seals) localStorage.setItem(this.prefix + 'template_seals', JSON.stringify(seals));
    }

    // Undoes changes made to the locked model outside the platform, and records them
    readTemplates(stored) {
        const { templates, restored } = restoreLocked(stored, this.getSeals());
        if (restored.length) {
            try {
                localStorage.setItem(this.prefix + 'templates', JSON.stringify(templates));
                const logs = JSON.parse(localStorage.getItem(this.prefix + 'audit_logs')) || [];
                logs.unshift({
                    id: `log-${Date.now()}-lock`, action: 'TEMPLATE_LOCK_RESTORED', userEmail: 'SYSTEM', userName: 'قفل النموذج المعتمد', userRole: 'SYSTEM',
                    timestamp: new Date().toISOString(), details: 'اكتُشف تغيير مباشر في بيانات نموذج المدير العام وأُعيد إلى أصله', targetId: restored.join(',')
                });
                localStorage.setItem(this.prefix + 'audit_logs', JSON.stringify(logs));
            } catch (e) {
                console.error('Failed to store the restored template: ', e); // the caller still gets the right one
            }
        }
        return templates;
    }

    // Certificates approved before snapshots existed are frozen as they look now, once
    freezeApprovedCertificates() {
        const certs = this.getItem('certificates');
        if (!certs.some(c => isFinalized(c) && !isFrozen(c))) return;
        const settings = JSON.parse(localStorage.getItem(this.prefix + 'settings')) || DEFAULT_SETTINGS;
        const templates = this.getItem('templates');
        this.setItem('certificates', certs.map(c => (isFinalized(c) && !isFrozen(c)
            ? { ...c, approvedSnapshot: createApprovedSnapshot(c, settings, c.frozenTemplate || templates.find(t => t.id === c.templateId)) }
            : c)));
    }

    // Replaces links to background files inside frozen certificates with embedded copies
    async embedBackgrounds() {
        const urls = [...new Set(this.getItem('certificates').flatMap(missingBackgrounds))];
        if (!urls.length) return;
        const files = await readAsDataUrls(urls);
        if (!Object.keys(files).length) return;
        // Read again after the download so nothing saved meanwhile is overwritten
        this.setItem('certificates', this.getItem('certificates').map(c => {
            const own = missingBackgrounds(c).filter(url => files[url]);
            if (!own.length) return c;
            const backgrounds = { ...c.approvedSnapshot.backgrounds, ...Object.fromEntries(own.map(url => [url, files[url]])) };
            return { ...c, approvedSnapshot: { ...c.approvedSnapshot, backgrounds } };
        }));
    }

    // One-time move of existing databases to the ministry certificate design
    installMinistryDesign(templatesKey) {
        const versionKey = this.prefix + 'certificate_design_version';
        const stored = JSON.parse(localStorage.getItem(templatesKey)) || [];
        const result = installMinistryTemplate(stored, Number(localStorage.getItem(versionKey)) || 0);
        if (!result.changed) return;
        localStorage.setItem(templatesKey, JSON.stringify(result.templates));

        // Certificate texts are read live, so never alter them once certificates have been issued
        const certs = JSON.parse(localStorage.getItem(this.prefix + 'certificates')) || [];
        const settings = JSON.parse(localStorage.getItem(this.prefix + 'settings'));
        const hasIssued = certs.some(c => c.status === 'FINAL_APPROVED' || c.status === 'ARCHIVED');
        if (settings && !hasIssued) {
            if (settings.certificate_header_text === LEGACY_HEADER_TEXT) settings.certificate_header_text = MINISTRY_HEADER_TEXT;
            if (settings.certificate_closing_text === LEGACY_CLOSING_TEXT) settings.certificate_closing_text = MINISTRY_CLOSING_TEXT;
            localStorage.setItem(this.prefix + 'settings', JSON.stringify(settings));
        }
        localStorage.setItem(versionKey, String(result.version));
    }

    getItem(key) {
        try {
            const data = JSON.parse(localStorage.getItem(this.prefix + key)) || [];
            if (key === 'templates') return this.readTemplates(data);
            return key === 'certificates' ? unpackImages(data, this.prefix + 'image_') : data;
        } catch (e) {
            return [];
        }
    }

    setItem(key, data) {
        // Last gate for every write path, whatever called it
        if (key === 'templates') assertLocked(data, this.getSeals());
        try {
            const stored = key === 'certificates' ? packImages(data, this.prefix + 'image_') : data;
            localStorage.setItem(this.prefix + key, JSON.stringify(stored));
        } catch (e) {
            console.error('Storage quota exceeded: ', key, e);
            // A certificate, approval or signature image that was not saved must never look saved
            if (key === 'certificates' || key === 'settings') {
                throw new Error('تعذر الحفظ: مساحة تخزين المتصفح ممتلئة. لم تُفقد البيانات المحفوظة سابقاً.');
            }
        }
    }
}

const db = new LocalDatabase();
if (typeof window !== 'undefined' && typeof FileReader !== 'undefined') {
    db.embedBackgrounds().catch(e => console.error('Failed to embed certificate backgrounds: ', e));
}

// Refuses an operation on the locked model and records the attempt
const refuseIfLocked = async (id, operation) => {
    if (!id || !db.getSeals()[id]) return;
    let user = null;
    try { user = JSON.parse(sessionStorage.getItem('current_user_session')); } catch (e) { /* no session */ }
    await localProvider.audit.log('TEMPLATE_LOCK_BLOCKED', user, `مُنعت محاولة ${operation} على نموذج المدير العام`, id);
    throw new Error(LOCK_MESSAGE);
};

// The signed-in user according to the session, with the role stored for the account
const sessionUser = () => {
    try {
        const session = JSON.parse(sessionStorage.getItem('current_user_session'));
        const account = db.getItem('users').find(u => u.id === session?.id);
        return account && account.role === session.role ? account : null;
    } catch (e) {
        return null;
    }
};

const requireSystemAdmin = async (operation, targetId) => {
    const user = sessionUser();
    if (user?.role === 'SUPER_ADMIN') return user;
    await localProvider.audit.log('ADMIN_ONLY_BLOCKED', user, `مُنعت محاولة ${operation}: الصلاحية لمدير النظام فقط`, targetId);
    throw new Error('هذه الصلاحية لمدير النظام فقط');
};

// Settings as stored, with the images. Only the engine reads them.
const storedSettings = () => {
    try {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(db.prefix + 'settings')) };
    } catch (e) {
        return DEFAULT_SETTINGS;
    }
};

const findVisible = (id, user) => {
    const cert = db.getItem('certificates').find(c => c.id === id);
    return cert && canView(cert, user) ? cert : null;
};

const nextFreeSerial = (certs) => String(Math.max(202600001, ...certs.map(c => Number(c.serial)).filter(Number.isSafeInteger)) + 1);

const notify = (userId, message, type) => localProvider.notifications.create({ userId, message, type });

// Recorded with the approval itself, so neither depends on the page that asked for it
const announceTransition = async (cert, stage, user, comments) => {
    const name = getRecipientDisplayName(cert);
    switch (stage) {
        case 'APPROVED_BY_ASSISTANT':
            await localProvider.audit.log('APPROVE_CERTIFICATE', user, `تأشير المعاملة: ${cert.serial}`, cert.id);
            return notify('usr-3', `تأشيرة جديدة بانتظار اعتمادك: ${name}`, 'approve');
        case 'FINAL_APPROVED':
            await localProvider.audit.log('APPROVE_CERTIFICATE', user, `اعتماد نهائي: ${cert.serial}`, cert.id);
            return notify(cert.createdBy, `تمت المصادقة النهائية لشهادة: ${name}`, 'approve');
        case 'RETURNED_FOR_EDIT':
            await localProvider.audit.log('RETURN_FOR_EDIT', user, `إعادة: ${cert.serial}`, cert.id);
            return notify(cert.createdBy, `تمت إعادة المعاملة ${cert.serial} للتعديل. الملاحظة: ${comments}`, 'pending');
        case 'REJECTED':
            await localProvider.audit.log('REJECT_CERTIFICATE', user, `رفض: ${cert.serial}`, cert.id);
            return notify(cert.createdBy, `تم رفض طلب اعتماد شهادة: ${name}`, 'reject');
        default:
            return null;
    }
};

// Images only the system administrator may upload, replace or delete
const ADMIN_IMAGES = [
    { keys: ['general_manager_signature', 'directorSignature', 'signature_1'], label: 'توقيع المدير العام' },
    { keys: ['assistant_planning_signature', 'visaSignature', 'signature_2'], label: 'تأشيرة مساعد المدير العام' },
    { keys: ['official_signature', 'signature_3'], label: 'التوقيع الرسمي العام' },
    { keys: ['official_seal', 'stamp', 'official_stamp'], label: 'الختم الرسمي' }
];

const signatureChanges = (current, next) => ADMIN_IMAGES.map(({ keys, label }) => ({
    label,
    before: keys.map(k => current[k]).find(Boolean) || '',
    after: next[keys[0]] || ''
})).filter(c => c.before !== c.after);

// Saves a new official version. Status, signatures and approval history must come out untouched.
const saveCorrection = async (id, expectedRevision, action, build) => {
    const user = await requireSystemAdmin('تصحيح شهادة معتمدة', id);
    const certs = db.getItem('certificates');
    const idx = certs.findIndex(c => c.id === id);
    if (idx === -1) throw new Error('الشهادة غير موجودة');
    const original = certs[idx];
    if (!isFinalized(original)) throw new Error('التصحيح متاح للشهادات المعتمدة فقط');
    if (expectedRevision !== undefined && expectedRevision !== currentRevision(original)) {
        throw new Error('صُححت هذه الشهادة من نافذة أخرى. أعد فتحها ثم حاول من جديد.');
    }

    const { cert, changes, reason, restoredFrom } = build(original);
    if (!changes.length) throw new Error('لا توجد تغييرات للحفظ');
    if (cert.serial !== original.serial && certs.some(c => c.id !== id && String(c.serial) === String(cert.serial))) {
        throw new Error(`الرقم التسلسلي ${cert.serial} مستخدم في شهادة أخرى`);
    }
    const saved = recordCorrection(original, cert, { user, reason, changes, restoredFrom });
    ['status', 'workflowHistory', 'certificateSnapshot', 'assistantSnapshot', 'managerSnapshot', 'issuedAt', 'issuedBy', 'requiresIssue', 'createdBy', 'createdAt'].forEach(key => {
        if (JSON.stringify(saved[key]) !== JSON.stringify(original[key])) throw new Error('تعذر التصحيح: لا يجوز المساس ببيانات الاعتماد');
    });

    certs[idx] = saved;
    db.setItem('certificates', certs);
    await localProvider.audit.log(action, user,
        `${restoredFrom ? `استعادة النسخة ${restoredFrom}` : 'تصحيح'} للشهادة المعتمدة ${original.serial} (النسخة ${currentRevision(saved)})${saved.corrections.at(-1).reason ? ` — السبب: ${saved.corrections.at(-1).reason}` : ''} — ${changes.map(c => `${c.label}: من «${c.from}» إلى «${c.to}»`).join(' | ')}`, id);
    return saved;
};

export const localProvider = {
    __triggerMigration() {
        db.initStorage();
    },
    // 🔐 AUTH OPERATIONS
    auth: {
        async login(email, password) {
            if (!await verifyLoginPassword(password)) {
                throw new Error('كلمة المرور المدخلة غير صحيحة');
            }
            const users = db.getItem('users');
            const user = users.find(u => u.email === email);
            if (!user) {
                throw new Error('البريد الإلكتروني غير مسجل في المنصة');
            }
            sessionStorage.setItem('current_user_session', JSON.stringify(user));
            return user;
        },
        async getCurrentUser() {
            try {
                const session = sessionStorage.getItem('current_user_session');
                return session ? JSON.parse(session) : null;
            } catch (e) {
                return null;
            }
        },
        async logout() {
            sessionStorage.removeItem('current_user_session');
            return true;
        },
        async getUsers() {
            return db.getItem('users');
        },
        async updateUserRole(userId, newRole) {
            await requireSystemAdmin('تغيير دور مستخدم', userId);
            const users = db.getItem('users');
            const updated = users.map(u => u.id === userId ? { ...u, role: newRole } : u);
            db.setItem('users', updated);
            return true;
        }
    },

    // 📋 CERTIFICATES & WORKFLOW PERSISTENCE
    certificates: {
        // Everyone receives only the certificates, and the parts of them, that their stage allows
        async getAll() {
            const user = sessionUser();
            return db.getItem('certificates').filter(c => canView(c, user)).map(visibleCertificate);
        },
        async getById(id) {
            return visibleCertificate(findVisible(id, sessionUser()));
        },
        // Numbers only: shown on the sign-in page
        async stats() {
            const certs = db.getItem('certificates');
            const count = (...statuses) => certs.filter(c => statuses.includes(c.status)).length;
            return {
                total: certs.length,
                approved: count('FINAL_APPROVED', 'APPROVED', 'ARCHIVED'),
                pending: count('PENDING', 'PENDING_APPROVAL', 'UNDER_REVIEW', 'APPROVED_BY_ASSISTANT'),
                rejected: count('REJECTED', 'RETURNED_FOR_EDIT'),
                users: db.getItem('users').length
            };
        },
        // Every certificate starts as a draft without approvals, whatever the caller sends.
        // autoSerial: the number was proposed by this device and may be moved to the next free one.
        async create({ autoSerial = false, ...input }) {
            const certs = db.getItem('certificates');
            const certificate = withoutEngineKeys(input);
            if (certificate.id && certs.some(c => c.id === certificate.id)) throw new Error('توجد شهادة بالمعرّف نفسه');
            if (certificate.serial && certs.some(c => String(c.serial) === String(certificate.serial))) {
                if (!autoSerial) throw new Error(`الرقم التسلسلي ${certificate.serial} مستخدم في شهادة أخرى`);
                certificate.serial = nextFreeSerial(certs);
            }
            if (certificate.formId) {
                const form = db.getItem('forms').find(f => f.id === certificate.formId);
                if (form) {
                    certificate.formFields = form.fields;
                    certificate.frozenTemplate = form.frozenTemplate || pinTemplate(db.getItem('templates').find(t => t.id === form.templateId));
                }
            } else {
                delete certificate.frozenTemplate; // pinned from the stored templates at submission
            }
            const newCert = {
                ...certificate,
                createdBy: certificate.createdBy || sessionUser()?.id,
                status: 'DRAFT',
                stageRules: 1,
                certificateSnapshot: buildCertificateSnapshot(storedSettings()),
                id: certificate.id || `cert-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            certs.unshift(newCert);
            db.setItem('certificates', certs);
            
            // Audit Log
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            await localProvider.audit.log('CREATE_CERTIFICATE', currentUser, `إنشاء وثيقة جديدة برقم تسلسلي: ${newCert.serial}`, newCert.id);

            return newCert;
        },
        async createMany(list, { submit = false } = {}, user = sessionUser()) {
            const ids = [];
            for (const input of list) {
                const { id } = await this.create(input);
                if (submit) await this.transitionWorkflow(id, 'PENDING_APPROVAL', user, 'تم الرفع للمراجعة والاعتماد');
                ids.push(id);
            }
            return ids;
        },
        async update(id, certificate) {
            const certs = db.getItem('certificates');
            const idx = certs.findIndex(c => c.id === id);
            if (idx === -1) throw new Error('الشهادة المطلوبة غير موجودة');

            const existing = certs[idx];
            if (['PENDING_APPROVAL', 'APPROVED_BY_ASSISTANT', 'FINAL_APPROVED', 'ARCHIVED'].includes(existing.status)) {
                throw new Error('لا يمكن تعديل معاملة مرفوعة للاعتماد أو معتمدة. يلزم إعادتها للتعديل أولاً.');
            }
            if (!canEdit(existing, sessionUser())) throw new Error('ليست لديك صلاحية تعديل هذه المعاملة');
            const { autoSerial, id: ignoredId, createdBy, creatorName, createdAt, formId, formFields, frozenTemplate, certificateSnapshot, ...changes } = withoutEngineKeys(certificate);
            if (changes.serial && certs.some(c => c.id !== id && String(c.serial) === String(changes.serial))) {
                throw new Error(`الرقم التسلسلي ${changes.serial} مستخدم في شهادة أخرى`);
            }
            const updatedCert = {
                ...existing,
                ...changes,
                status: changes.status === 'DRAFT' ? 'DRAFT' : existing.status,
                updatedAt: new Date().toISOString()
            };
            certs[idx] = updatedCert;
            db.setItem('certificates', certs);
            return visibleCertificate(updatedCert);
        },
        async delete(id) {
            const certs = db.getItem('certificates');
            const cert = certs.find(c => c.id === id);
            if (!cert) return true;
            if (isFinalized(cert)) await requireSystemAdmin('حذف شهادة معتمدة', id);
            else if (!canEdit(cert, sessionUser())) await requireSystemAdmin('حذف معاملة', id);
            const filtered = certs.filter(c => c.id !== id);
            db.setItem('certificates', filtered);
            return true;
        },
        async transitionWorkflow(id, nextStage, user, comments = '') {
            const certs = db.getItem('certificates');
            const idx = certs.findIndex(c => c.id === id);
            if (idx === -1) throw new Error('الشهادة غير موجودة');

            const cert = certs[idx];
            if (!canView(cert, user)) throw new Error('المعاملة غير متاحة لك في مرحلتها الحالية');
            assertTransition(cert, nextStage, user);
            if (nextStage === 'PENDING_APPROVAL' && !isOwner(cert, user) && !isSystemAdmin(user)) throw new Error('يرفع المعاملة للاعتماد معدّها أو مدير النظام فقط');
            const history = cert.workflowHistory || [];
            const newHistoryItem = {
                stage: nextStage,
                timestamp: new Date().toISOString(),
                user: user.name,
                userId: user.id,
                role: user.role,
                comments: comments
            };

            const voids = nextStage === 'RETURNED_FOR_EDIT' || nextStage === 'REJECTED';
            const updatedCert = {
                ...(voids ? voidApprovals(cert, { user, reason: comments, stage: cert.status }) : cert),
                status: nextStage,
                comments: comments,
                workflowHistory: [...history, newHistoryItem],
                updatedAt: new Date().toISOString()
            };

            const settings = storedSettings();

            // The design under approval is fixed at submission: later template versions do not reach it
            if (nextStage === 'PENDING_APPROVAL' && !cert.formId) {
                const template = db.getItem('templates').find(t => t.id === cert.templateId);
                if (template) updatedCert.frozenTemplate = pinTemplate(template);
            }

            // 🚨 Immutable Assistant Snapshot (Provisional Approval)
            if (nextStage === 'APPROVED_BY_ASSISTANT') {
                updatedCert.assistantSnapshot = {
                    visaName: settings.visaName || user.name,
                    visaLabel: settings.visaLabel || 'مساعد المدير العام للتخطيط',
                    visaSignature: settings.visaSignature,
                    approvedAt: new Date().toISOString()
                };
                updatedCert.certificateSnapshot = { ...cert.certificateSnapshot, signature_2: settings.visaSignature || '' };
            }

            // 🚨 Complete Immutable Manager & Layout Snapshots (Final Approval Seal)
            if (nextStage === 'FINAL_APPROVED') {
                const startTime = performance.now();
                const templates = db.getItem('templates');
                const activeTpl = cert.frozenTemplate || templates.find(t => t.id === cert.templateId) || null;

                updatedCert.managerSnapshot = {
                    directorName: settings.directorName,
                    directorTitle: settings.directorTitle,
                    directorSignature: settings.directorSignature,
                    stamp: settings.stamp,
                    stampSize: settings.stampSize,
                    stampRotation: settings.stampRotation,
                    // Printed texts are frozen too, so later settings changes cannot alter this certificate
                    certificate_header_text: settings.certificate_header_text,
                    certificate_closing_text: settings.certificate_closing_text,
                    official_titles: settings.official_titles,
                    approvedAt: new Date().toISOString()
                };
                updatedCert.requiresIssue = true;
                updatedCert.certificateSnapshot = {
                    ...cert.certificateSnapshot,
                    signature_1: settings.directorSignature || '',
                    signature_3: settings.official_signature || '',
                    official_stamp: settings.stamp || ''
                };

                // Frozen Bounding layout and dynamic elements capture (Self-contained Snapshot)
                if (activeTpl) {
                    updatedCert.frozenTemplate = JSON.parse(JSON.stringify(activeTpl)); // Immutable Snapshot
                }
                updatedCert.approvedSnapshot = createApprovedSnapshot(updatedCert, settings, activeTpl);

                const elapsed = Math.round(performance.now() - startTime);
                diagnosticsStore.logSnapshotTiming(id, elapsed);

                // Security Audit registration
                await localProvider.audit.log('SNAPSHOT_GENERATED', user, `تجميد وإصدار شهادة نهائية غير قابلة للتعديل برقم: ${cert.serial}`, id);
            }

            certs[idx] = updatedCert;
            db.setItem('certificates', certs);
            if (nextStage === 'FINAL_APPROVED' && typeof FileReader !== 'undefined') {
                // The approval is already saved; a failed copy is retried on the next start
                await db.embedBackgrounds().catch(e => console.error('Failed to embed certificate backgrounds: ', e));
            }
            await announceTransition(updatedCert, nextStage, user, comments);
            return visibleCertificate(updatedCert);
        },
        async transitionMany(ids, nextStage, user, comments = '') {
            for (const id of ids) await this.transitionWorkflow(id, nextStage, user, comments);
            return ids.length;
        },
        async issueMany(ids, user) {
            for (const id of ids) await this.issue(id, user);
            return ids.length;
        },
        // Asked before every download and print. Refused until the final approval, and always recorded.
        async authorizeOutput(ids, kind, user = sessionUser()) {
            const label = { PDF: 'تصدير PDF', ZIP: 'تصدير ZIP', PRINT: 'طباعة النموذج الكامل', LETTERHEAD: 'طباعة على الورق الرسمي', 'LETTERHEAD-PDF': 'تصدير نسخة الورق الرسمي' }[kind];
            if (!label || !ids?.length) throw new Error('طلب غير صالح');
            if (kind.startsWith('LETTERHEAD') && !canUseLetterhead(user)) throw new Error('الطباعة على الورق الرسمي غير متاحة لدورك');
            const certs = ids.map(id => findVisible(id, user));
            const refused = certs.find(c => !c || getPrintBlocker(c));
            if (refused !== undefined) {
                await localProvider.audit.log('OUTPUT_BLOCKED', user, `مُنعت محاولة ${label}${refused ? ` للمعاملة ${refused.serial}` : ''} قبل الاعتماد النهائي`, refused?.id || '');
                throw new Error(refused ? `الشهادة ${refused.serial}: ${getPrintBlocker(refused)}` : 'الشهادة غير متاحة');
            }
            await localProvider.audit.log(kind === 'PRINT' || kind === 'LETTERHEAD' ? 'PRINT_CERTIFICATE' : 'EXPORT_PDF', user, `${label}: ${certs.map(c => c.serial).join('، ').slice(0, 600)}`, ids.length === 1 ? ids[0] : '');
            return true;
        },
        // input: { values, formValues, styles } – see engine/CertificateView/correction.js
        async correct(id, input, { reason = '', expectedRevision } = {}) {
            return saveCorrection(id, expectedRevision, 'CORRECT_APPROVED', original => ({ ...applyCorrection(original, input), reason }));
        },
        async restoreRevision(id, revision, { reason = '', expectedRevision } = {}) {
            return saveCorrection(id, expectedRevision, 'RESTORE_REVISION', original => {
                const cert = getRevision(original, revision);
                return { cert, changes: cert === original ? [] : diffRevisions(original, cert), reason, restoredFrom: revision };
            });
        },
        // Final issue: a recorded act after all signatures; the approved content is not touched
        async issue(id, user) {
            const certs = db.getItem('certificates');
            const idx = certs.findIndex(c => c.id === id);
            if (idx === -1) throw new Error('الشهادة غير موجودة');
            if (!canView(certs[idx], user) || isReleased(certs[idx])) throw new Error('الشهادة صادرة نهائياً من قبل أو غير متاحة لك');
            assertIssuable(certs[idx], user);

            const issuedAt = new Date().toISOString();
            certs[idx] = {
                ...certs[idx],
                issuedAt,
                issuedBy: { id: user.id, name: user.name, role: user.role },
                workflowHistory: [...(certs[idx].workflowHistory || []), {
                    stage: 'ISSUED', timestamp: issuedAt, user: user.name, userId: user.id, role: user.role, comments: 'إصدار نهائي للشهادة'
                }]
            };
            db.setItem('certificates', certs);
            await localProvider.audit.log('ISSUE_CERTIFICATE', user, `إصدار نهائي للشهادة: ${certs[idx].serial}`, id);
            return certs[idx];
        }
    },

    // 🎨 TEMPLATES VERSIONING & LIFE-CYCLE
    templates: {
        async getAll() {
            return db.getItem('templates');
        },
        async getById(id) {
            const templates = db.getItem('templates');
            return templates.find(t => t.id === id) || null;
        },
        // append: list the template last, so the default selection does not move to it
        async create({ append = false, ...template }) {
            await refuseIfLocked(template.id, 'إنشاء قالب بالمعرّف نفسه');
            const templates = db.getItem('templates');
            const newTpl = {
                ...template,
                id: template.id || `tpl-${Date.now()}`,
                version: 1,
                status: 'DRAFT', // DRAFT, REVIEW, APPROVED, OFFICIAL, ARCHIVED
                isOfficial: template?.isOfficial === true,
                versionHistory: [],
                createdAt: new Date().toISOString()
            };

            if (newTpl.isOfficial) {
                templates.forEach(t => { if (t.isOfficial) t.isOfficial = false; });
            }

            if (append) templates.push(newTpl);
            else templates.unshift(newTpl);
            db.setItem('templates', templates);
            return newTpl;
        },
        async update(id, template) {
            const templates = db.getItem('templates');
            const idx = templates.findIndex(t => t.id === id);
            if (idx === -1) throw new Error('القالب المطلوب غير موجود');

            if (db.getSeals()[id]) {
                // Choosing the locked model as the official default is not a change to it
                const keys = Object.keys(template);
                if (template.isOfficial !== true || keys.some(k => !['isOfficial', 'status'].includes(k)) || (template.status && template.status !== templates[idx].status)) {
                    await refuseIfLocked(id, 'تعديل');
                }
                const chosen = templates.map(t => ({ ...t, isOfficial: t.id === id }));
                db.setItem('templates', chosen);
                return chosen[idx];
            }

            const existing = templates[idx];
            const history = existing.versionHistory || [];

            // Add previous design state into changelog history stack
            const oldSnapshot = {
                version: existing.version || 1,
                fields: JSON.parse(JSON.stringify(existing.fields || [])),
                backgroundUrl: existing.backgroundUrl,
                updatedAt: existing.updatedAt || existing.createdAt,
                changelog: template.changelog || 'حفظ وتحديث الاستوديو التلقائي'
            };

            const updatedTpl = {
                ...existing,
                ...template,
                version: (existing.version || 1) + 1,
                updatedAt: new Date().toISOString(),
                versionHistory: [...history, oldSnapshot]
            };

            if (updatedTpl.isOfficial) {
                templates.forEach((t, index) => {
                    if (t.id !== id && t.isOfficial) {
                        templates[index] = { ...t, isOfficial: false };
                    }
                });
            }

            templates[idx] = updatedTpl;

            if (!templates.some(t => t.isOfficial)) {
                const firstApproved = templates.find(t => String(t.status || '').trim().toUpperCase() === 'OFFICIAL');
                if (firstApproved) {
                    const fallbackIndex = templates.findIndex(t => t.id === firstApproved.id);
                    templates[fallbackIndex] = { ...templates[fallbackIndex], isOfficial: true };
                }
            }

            db.setItem('templates', templates);

            // Audit
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            await localProvider.audit.log('TEMPLATE_PUBLISHED', currentUser, `حفظ نسخة إصدار جديد للقالب v${updatedTpl.version}`, id);

            return updatedTpl;
        },
        async delete(id) {
            await refuseIfLocked(id, 'حذف');
            const templates = db.getItem('templates');
            const isOfficialDeleted = templates.some(t => t.id === id && t.isOfficial);
            const filtered = templates.filter(t => t.id !== id);

            if (isOfficialDeleted && filtered.length > 0 && !filtered.some(t => t.isOfficial)) {
                const firstApproved = filtered.find(t => String(t.status || '').trim().toUpperCase() === 'OFFICIAL');
                if (firstApproved) {
                    filtered[filtered.findIndex(t => t.id === firstApproved.id)] = { ...firstApproved, isOfficial: true };
                }
            }

            db.setItem('templates', filtered);
            return true;
        },
        async rollback(id, targetVersion) {
            await refuseIfLocked(id, 'استعادة إصدار سابق');
            const templates = db.getItem('templates');
            const idx = templates.findIndex(t => t.id === id);
            if (idx === -1) throw new Error('القالب غير موجود');

            const tpl = templates[idx];
            const history = tpl.versionHistory || [];
            const versionSnap = history.find(h => h.version === targetVersion);
            if (!versionSnap) throw new Error('الإصدار التاريخي المطلوب غير متوفر');

            // Retain current state as history snapshot before reverting
            const currentSnap = {
                version: tpl.version,
                fields: JSON.parse(JSON.stringify(tpl.fields || [])),
                backgroundUrl: tpl.backgroundUrl,
                updatedAt: tpl.updatedAt || tpl.createdAt,
                changelog: `تراجع تلقائي واستعادة للإصدار v${targetVersion}`
            };

            const restoredTpl = {
                ...tpl,
                fields: JSON.parse(JSON.stringify(versionSnap.fields)),
                backgroundUrl: versionSnap.backgroundUrl,
                version: (tpl.version || 1) + 1,
                updatedAt: new Date().toISOString(),
                versionHistory: [...history, currentSnap]
            };

            templates[idx] = restoredTpl;
            db.setItem('templates', templates);

            // Audit
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            await localProvider.audit.log('VERSION_RESTORED', currentUser, `استعادة وإرجاع نسخة القالب للإصدار التاريخي v${targetVersion}`, id);

            return restoredTpl;
        }
    },

    // 🏛️ CENTRALIZED GOVERNMENT ASSETS REGISTRY
    assets: {
        async getAll() {
            return db.getItem('government_assets') || [];
        },
        async getById(id) {
            const assets = db.getItem('government_assets') || [];
            return assets.find(a => a.id === id) || null;
        },
        async create(asset) {
            const assets = db.getItem('government_assets') || [];
            const newAsset = {
                ...asset,
                id: `asset-${Date.now()}`,
                version: 1,
                createdAt: new Date().toISOString()
            };
            assets.unshift(newAsset);
            db.setItem('government_assets', assets);

            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            await localProvider.audit.log('ASSET_UPLOAD', currentUser, `رفع أصل حكومي جديد باسم: ${newAsset.name} ضمن فئة: ${newAsset.category}`, newAsset.id);

            return newAsset;
        },
        async update(id, changes) {
            const assets = db.getItem('government_assets') || [];
            const idx = assets.findIndex(a => a.id === id);
            if (idx === -1) throw new Error('الأصل الحكومي غير موجود');

            const existing = assets[idx];
            const updatedAsset = {
                ...existing,
                ...changes,
                version: (existing.version || 1) + 1,
                updatedAt: new Date().toISOString()
            };
            assets[idx] = updatedAsset;
            db.setItem('government_assets', assets);

            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            await localProvider.audit.log('ASSET_REPLACE', currentUser, `استبدال وترقية نسخة الأصل الحكومي: ${existing.name} للإصدار v${updatedAsset.version}`, id);

            return updatedAsset;
        },
        async delete(id) {
            const assets = db.getItem('government_assets') || [];
            const filtered = assets.filter(a => a.id !== id);
            db.setItem('government_assets', filtered);
            return true;
        }
    },

    // ⚙️ SYSTEM SETTINGS
    settings: {
        // Signature and stamp images are never part of this: see getImages
        async get() {
            return publicSettings(storedSettings());
        },
        // For the identity settings page of the system administrator only
        async getImages() {
            await requireSystemAdmin('عرض صور التوقيعات والختم', 'settings');
            const settings = storedSettings();
            return Object.fromEntries(IMAGE_SETTINGS.map(key => [key, settings[key] || '']));
        },
        async update({ hasImages, ...newSettings }) {
            const current = storedSettings();
            const merged = { ...current, ...newSettings };
            
            // Sync GM Signature aliases
            if (newSettings.general_manager_signature !== undefined) {
                merged.directorSignature = newSettings.general_manager_signature;
                merged.signature_1 = newSettings.general_manager_signature;
            } else if (newSettings.directorSignature !== undefined) {
                merged.general_manager_signature = newSettings.directorSignature;
                merged.signature_1 = newSettings.directorSignature;
            } else if (newSettings.signature_1 !== undefined) {
                merged.general_manager_signature = newSettings.signature_1;
                merged.directorSignature = newSettings.signature_1;
            }

            // Sync Assistant Signature aliases
            if (newSettings.assistant_planning_signature !== undefined) {
                merged.visaSignature = newSettings.assistant_planning_signature;
                merged.signature_2 = newSettings.assistant_planning_signature;
            } else if (newSettings.visaSignature !== undefined) {
                merged.assistant_planning_signature = newSettings.visaSignature;
                merged.signature_2 = newSettings.visaSignature;
            } else if (newSettings.signature_2 !== undefined) {
                merged.assistant_planning_signature = newSettings.signature_2;
                merged.visaSignature = newSettings.signature_2;
            }

            // Sync Official Signature aliases
            if (newSettings.official_signature !== undefined) {
                merged.signature_3 = newSettings.official_signature;
            } else if (newSettings.signature_3 !== undefined) {
                merged.official_signature = newSettings.signature_3;
            }

            // Sync Stamp aliases
            if (newSettings.official_seal !== undefined) {
                merged.stamp = newSettings.official_seal;
                merged.official_stamp = newSettings.official_seal;
            } else if (newSettings.stamp !== undefined) {
                merged.official_seal = newSettings.stamp;
                merged.official_stamp = newSettings.stamp;
            } else if (newSettings.official_stamp !== undefined) {
                merged.official_seal = newSettings.official_stamp;
                merged.stamp = newSettings.official_stamp;
            }

            const changes = signatureChanges(current, merged);
            const admin = changes.length ? await requireSystemAdmin(`تغيير ${changes.map(c => c.label).join(' و')}`, 'settings') : null;
            if (changes.some(c => c.after && !/^data:image\/(png|jpeg);base64,/.test(c.after))) {
                throw new Error('صورة التوقيع أو الختم يجب أن تكون ملف PNG أو JPEG');
            }

            db.setItem('settings', merged);
            for (const { label, before, after } of changes) {
                await localProvider.audit.log('SIGNATURE_IMAGE', admin, `${!after ? 'حذف' : before ? 'استبدال' : 'رفع'} ${label}`, 'settings');
                const restored = await db.restoreRetiredImage(after);
                if (restored) await localProvider.audit.log('SIGNATURE_IMAGE', admin, `استعادة الصورة الأصلية (${label}) في ${restored} شهادة قديمة`, 'settings');
            }
            return publicSettings(merged);
        }
    },

    // 🛡️ SECURITY AUDIT LOGS
    audit: {
        async getAll() {
            return db.getItem('audit_logs');
        },
        async log(action, user, details = '', targetId = '') {
            const logs = db.getItem('audit_logs');
            const newLog = {
                id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
                action,
                userEmail: user?.email || 'SYSTEM',
                userName: user?.name || 'النظام المركزي للمحاضر والشهادات',
                userRole: user?.role || 'SYSTEM',
                timestamp: new Date().toISOString(),
                details,
                targetId
            };
            logs.unshift(newLog);
            db.setItem('audit_logs', logs);
            return newLog;
        }
    },

    // 🔔 REALTIME NOTIFICATIONS
    notifications: {
        async getByUserId(userId) {
            const notifs = db.getItem('notifications');
            return notifs.filter(n => n.userId === userId || n.userId === 'ALL');
        },
        async create(notification) {
            const notifs = db.getItem('notifications');
            const newNotif = {
                id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                isRead: false,
                createdAt: new Date().toISOString(),
                ...notification
            };
            notifs.unshift(newNotif);
            db.setItem('notifications', notifs);
            return newNotif;
        },
        async markAsRead(id) {
            const notifs = db.getItem('notifications');
            const updated = notifs.map(n => n.id === id ? { ...n, isRead: true } : n);
            db.setItem('notifications', updated);
            return true;
        },
        async markAllAsRead(userId) {
            const notifs = db.getItem('notifications');
            const updated = notifs.map(n => (n.userId === userId || n.userId === 'ALL') ? { ...n, isRead: true } : n);
            db.setItem('notifications', updated);
            return true;
        }
    },

    forms: {
        checkAdmin() {
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || 'null');
            if (!currentUser) throw new Error('غير مصرح: يرجى تسجيل الدخول أولاً.');
            
            const isAdmin = currentUser.role === 'SUPER_ADMIN' || 
                            currentUser.role === 'System Administrator' || 
                            currentUser.role === 'SYSTEM_ADMINISTRATOR' ||
                            currentUser.role === 'Super Admin';
            
            let hasFormsAdminPerm = false;
            try {
                const settings = JSON.parse(localStorage.getItem('mohararcert_db_settings') || '{}');
                const perms = settings?.rbacSettings?.[currentUser.role] || [];
                hasFormsAdminPerm = perms.includes('forms.admin') || perms.includes('*');
            } catch(e) {}

            if (!isAdmin && !hasFormsAdminPerm) {
                throw new Error('غير مصرح: ليس لديك الصلاحيات الكافية للقيام بهذا الإجراء.');
            }
        },

        async getAll() {
            return db.getItem('forms');
        },

        async getById(id) {
            const list = db.getItem('forms');
            return list.find(f => f.id === id) || null;
        },

        async create(form) {
            this.checkAdmin();
            const list = db.getItem('forms');
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            const newForm = {
                ...form,
                id: form.id || `form-${Date.now()}`,
                status: 'DRAFT',
                enabled: form.enabled !== undefined ? form.enabled : true,
                version: form.version || 1,
                usageCount: 0,
                createdBy: currentUser.id || 'system',
                createdByName: currentUser.name || 'System Administrator',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                fields: form.fields || []
            };
            list.unshift(newForm);
            db.setItem('forms', list);
            await localProvider.audit.log('CREATE_FORM', currentUser, `إنشاء نموذج جديد: ${newForm.name} (v${newForm.version})`, newForm.id);
            return newForm;
        },

        async update(id, changes) {
            this.checkAdmin();
            const list = db.getItem('forms');
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            let updatedForm = null;
            const updated = list.map(f => {
                if (f.id === id) {
                    if (f.usageCount > 0 && changes.fields) {
                        throw new Error('لا يمكن تعديل حقول نموذج يحتوي على شهادات مصدرة بالفعل. يرجى إنشاء إصدار جديد.');
                    }
                    updatedForm = {
                        ...f,
                        ...changes,
                        updatedAt: new Date().toISOString()
                    };
                    return updatedForm;
                }
                return f;
            });
            db.setItem('forms', updated);
            if (updatedForm) {
                await localProvider.audit.log('UPDATE_FORM', currentUser, `تعديل نموذج: ${updatedForm.name} (v${updatedForm.version})`, id);
            }
            return updatedForm;
        },

        async delete(id) {
            this.checkAdmin();
            const list = db.getItem('forms');
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            let deletedForm = null;
            const updated = list.map(f => {
                if (f.id === id) {
                    deletedForm = {
                        ...f,
                        status: 'DELETED',
                        updatedAt: new Date().toISOString()
                    };
                    return deletedForm;
                }
                return f;
            });
            db.setItem('forms', updated);
            if (deletedForm) {
                await localProvider.audit.log('DELETE_FORM', currentUser, `حذف نموذج (soft-delete): ${deletedForm.name} (v${deletedForm.version})`, id);
            }
            return true;
        },

        async recover(id) {
            this.checkAdmin();
            const list = db.getItem('forms');
            const currentUser = JSON.parse(sessionStorage.getItem('current_user_session') || '{}');
            let recoveredForm = null;
            const updated = list.map(f => {
                if (f.id === id) {
                    recoveredForm = {
                        ...f,
                        status: 'DRAFT',
                        updatedAt: new Date().toISOString()
                    };
                    return recoveredForm;
                }
                return f;
            });
            db.setItem('forms', updated);
            if (recoveredForm) {
                await localProvider.audit.log('RECOVER_FORM', currentUser, `استعادة نموذج محذوف: ${recoveredForm.name} (v${recoveredForm.version})`, id);
            }
            return recoveredForm;
        },

        async incrementUsage(id) {
            const list = db.getItem('forms');
            const updated = list.map(f => {
                if (f.id === id) {
                    return {
                        ...f,
                        usageCount: (f.usageCount || 0) + 1
                    };
                }
                return f;
            });
            db.setItem('forms', updated);
            return true;
        }
    }
};

