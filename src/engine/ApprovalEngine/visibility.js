/**
 * What each person may see and do at each stage of a certificate.
 * The storage engine applies these rules to everything it hands out. In the trial that engine
 * runs on the server (netlify/lib/engine.mjs), so an image that is not due never leaves it.
 */
import { isFinalized } from './approvalState.js';

/** Settings that hold signature and stamp images. They are never part of the general settings. */
export const IMAGE_SETTINGS = [
    'general_manager_signature', 'directorSignature', 'signature_1',
    'assistant_planning_signature', 'visaSignature', 'signature_2',
    'official_signature', 'signature_3',
    'official_seal', 'stamp', 'official_stamp'
];

/** Written only by the approval engine. Never accepted from a form, a page or a request. */
export const ENGINE_KEYS = [
    'assistantSnapshot', 'managerSnapshot', 'approvedSnapshot', 'workflowHistory', 'voidedApprovals',
    'corrections', 'requiresIssue', 'issuedAt', 'issuedBy', 'engineVersion', 'stageRules',
    'legacyCorruptionDetected', 'legacyGlitchMark', 'legacyGlitchMessage'
];

export const EDITABLE_STATUSES = ['DRAFT', 'RETURNED_FOR_EDIT', 'REJECTED'];

const omit = (object, keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

const NO_IMAGES = { signature_1: '', signature_2: '', signature_3: '', official_stamp: '' };

export const withoutEngineKeys = (cert = {}) => omit(cert, ENGINE_KEYS);

/** Settings without the image keys (so saving them back erases nothing); hasImages tells which are uploaded. */
export const publicSettings = (settings = {}) => ({
    ...omit(settings, IMAGE_SETTINGS),
    hasImages: Object.fromEntries(IMAGE_SETTINGS.map(key => [key, !!settings[key]]))
});

export const isSystemAdmin = (user) => user?.role === 'SUPER_ADMIN';
export const isOwner = (cert, user) => !!user?.id && cert?.createdBy === user.id;

/** Issued to everyone: approved by all parties and finally issued (or approved before issuing existed). */
export const isReleased = (cert) => isFinalized(cert) && (!!cert.issuedAt || !cert.requiresIssue);

export const canView = (cert, user) => {
    if (!cert || !user?.role) return false;
    if (isSystemAdmin(user) || isOwner(cert, user) || isReleased(cert)) return true;
    if (user.role === 'ASSISTANT_MANAGER') return cert.status !== 'DRAFT';
    if (user.role === 'GENERAL_MANAGER') return cert.status === 'APPROVED_BY_ASSISTANT' || isFinalized(cert);
    return false;
};

/** Before approval only the preparer and the system administrator may change or delete it. */
export const canEdit = (cert, user) => EDITABLE_STATUSES.includes(cert?.status || 'DRAFT') && (isSystemAdmin(user) || isOwner(cert, user));

const withoutImages = (snapshot) => (snapshot ? omit(snapshot, ['visaSignature', 'directorSignature', 'officialSignature', 'stamp']) : snapshot);

/** The certificate as its stage allows it to be shown: images of approvals that are not in force are removed. */
export const visibleCertificate = (cert) => {
    if (!cert) return null;
    const next = { ...cert };
    if (cert.voidedApprovals) {
        next.voidedApprovals = cert.voidedApprovals.map(v => ({ ...v, assistantSnapshot: withoutImages(v.assistantSnapshot), managerSnapshot: withoutImages(v.managerSnapshot) }));
    }
    if (isFinalized(cert)) return next;

    delete next.managerSnapshot;
    delete next.approvedSnapshot;
    const visa = cert.status === 'APPROVED_BY_ASSISTANT' ? cert.assistantSnapshot?.visaSignature || cert.certificateSnapshot?.signature_2 || '' : '';
    if (cert.status !== 'APPROVED_BY_ASSISTANT') delete next.assistantSnapshot;
    if (cert.certificateSnapshot) next.certificateSnapshot = { ...cert.certificateSnapshot, ...NO_IMAGES, signature_2: visa };
    return next;
};

/** Returning or rejecting voids the approvals in force. They leave the certificate but stay on record. */
export const voidApprovals = (cert, { user, reason, stage }) => {
    const { assistantSnapshot, managerSnapshot, ...rest } = cert;
    if (!assistantSnapshot && !managerSnapshot) return rest;
    return {
        ...rest,
        certificateSnapshot: { ...rest.certificateSnapshot, ...NO_IMAGES },
        voidedApprovals: [...(cert.voidedApprovals || []), {
            at: new Date().toISOString(), stage, reason, by: { id: user.id, name: user.name, role: user.role },
            ...(assistantSnapshot ? { assistantSnapshot } : null),
            ...(managerSnapshot ? { managerSnapshot } : null)
        }]
    };
};
