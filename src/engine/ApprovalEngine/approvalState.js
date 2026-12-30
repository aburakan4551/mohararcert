/**
 * Approval state of a certificate, derived from its append-only workflowHistory.
 * Nothing here is stored: certificates approved before this module existed are only read.
 */

import { isRetiredAsset, hasRetiredAsset } from '../../config/retiredAssets.js';

export const PARTIES = [
    { id: 'preparer',  label: 'معد المعاملة', stage: 'PENDING_APPROVAL' },
    { id: 'assistant', label: 'المساعد',       stage: 'APPROVED_BY_ASSISTANT' },
    { id: 'manager',   label: 'المدير العام',  stage: 'FINAL_APPROVED' }
];

export const STAGE = {
    DRAFT:     { id: 'DRAFT',     label: 'مسودة',               variant: 'neutral' },
    RETURNED:  { id: 'RETURNED',  label: 'مُعادة للتعديل',       variant: 'danger' },
    REJECTED:  { id: 'REJECTED',  label: 'مرفوضة',              variant: 'danger' },
    AWAITING:  { id: 'AWAITING',  label: 'بانتظار التوقيع',      variant: 'warning' },
    COMPLETE:  { id: 'COMPLETE',  label: 'مكتملة التوقيعات',     variant: 'info' },
    READY:     { id: 'READY',     label: 'جاهزة للطباعة',        variant: 'success' },
    ISSUED:    { id: 'ISSUED',    label: 'صادرة نهائياً',        variant: 'success' }
};

const ROLE_FOR_STAGE = {
    PENDING_APPROVAL: ['CREATOR', 'SUPER_ADMIN'],
    APPROVED_BY_ASSISTANT: ['ASSISTANT_MANAGER', 'SUPER_ADMIN'],
    FINAL_APPROVED: ['GENERAL_MANAGER', 'SUPER_ADMIN'],
    RETURNED_FOR_EDIT: ['ASSISTANT_MANAGER', 'GENERAL_MANAGER', 'SUPER_ADMIN'],
    REJECTED: ['ASSISTANT_MANAGER', 'GENERAL_MANAGER', 'SUPER_ADMIN'],
    ARCHIVED: ['SUPER_ADMIN']
};

const ALLOWED_FROM = {
    PENDING_APPROVAL: ['DRAFT', 'RETURNED_FOR_EDIT'],
    APPROVED_BY_ASSISTANT: ['PENDING_APPROVAL'],
    FINAL_APPROVED: ['APPROVED_BY_ASSISTANT'],
    RETURNED_FOR_EDIT: ['PENDING_APPROVAL', 'APPROVED_BY_ASSISTANT'],
    REJECTED: ['PENDING_APPROVAL', 'APPROVED_BY_ASSISTANT'],
    ARCHIVED: ['FINAL_APPROVED']
};

export const isFinalized = (cert) => cert?.status === 'FINAL_APPROVED' || cert?.status === 'ARCHIVED';

/** Signatures of the current round: a return or rejection voids the ones before it (they stay in the history). */
export const getSignatures = (cert) => {
    const signed = {};
    (cert?.workflowHistory || []).forEach(step => {
        if (step.stage === 'RETURNED_FOR_EDIT' || step.stage === 'REJECTED') {
            PARTIES.forEach(p => { delete signed[p.id]; });
            return;
        }
        const party = PARTIES.find(p => p.stage === step.stage);
        if (party) signed[party.id] = { at: step.timestamp, by: step.user, role: step.role };
    });

    // Older records may lack history entries; the status proves the approvals that led to it
    const reached = ['PENDING_APPROVAL', 'APPROVED_BY_ASSISTANT', 'FINAL_APPROVED'].indexOf(cert?.status === 'ARCHIVED' ? 'FINAL_APPROVED' : cert?.status);
    const fallback = {
        preparer: { at: null, by: cert?.creatorName },
        assistant: { at: cert?.assistantSnapshot?.approvedAt || null, by: cert?.assistantSnapshot?.visaName },
        manager: { at: cert?.managerSnapshot?.approvedAt || null, by: cert?.managerSnapshot?.directorName }
    };

    return PARTIES.map((p, i) => {
        const entry = i <= reached ? (signed[p.id] || fallback[p.id]) : null;
        return { ...p, signed: !!entry, at: entry?.at || null, by: entry?.by || '', role: entry?.role };
    });
};

const IMAGE_CHECKS = [
    { ids: ['general_manager_signature', 'manager_signature'], label: 'توقيع المدير العام', get: c => c.managerSnapshot?.directorSignature || c.certificateSnapshot?.signature_1 },
    { ids: ['assistant_planning_signature', 'assistant_signature'], label: 'توقيع المساعد', get: c => c.assistantSnapshot?.visaSignature || c.certificateSnapshot?.signature_2 },
    { ids: ['official_seal', 'official_stamp'], label: 'الختم الرسمي', get: c => c.managerSnapshot?.stamp || c.certificateSnapshot?.official_stamp }
];

/** Images the approved template prints but that were not uploaded when the certificate was signed. */
export const getMissingImages = (cert) => {
    const tpl = cert?.frozenTemplate;
    const fields = tpl?.pages?.[0]?.fields || tpl?.fields || [];
    return IMAGE_CHECKS
        .filter(check => fields.some(f => check.ids.includes(f.fieldId) && !f.hidden) && (!check.get(cert) || isRetiredAsset(check.get(cert))))
        .map(check => check.label);
};

export const getApprovalStage = (cert) => {
    switch (cert?.status) {
        case 'PENDING_APPROVAL':
        case 'APPROVED_BY_ASSISTANT': return STAGE.AWAITING;
        case 'RETURNED_FOR_EDIT':     return STAGE.RETURNED;
        case 'REJECTED':              return STAGE.REJECTED;
        case 'ARCHIVED':              return STAGE.ISSUED;
        case 'FINAL_APPROVED':
            // Approved before the explicit issue step existed: already in circulation
            if (cert.issuedAt || !cert.requiresIssue) return STAGE.ISSUED;
            return getMissingImages(cert).length ? STAGE.COMPLETE : STAGE.READY;
        default:                      return STAGE.DRAFT;
    }
};

/** What the certificate is waiting for, shown with every preview before the final approval. */
const WAITING = {
    DRAFT: 'بانتظار اعتماد مساعد المدير العام',
    PENDING_APPROVAL: 'بانتظار اعتماد مساعد المدير العام',
    APPROVED_BY_ASSISTANT: 'بانتظار اعتماد المدير العام',
    RETURNED_FOR_EDIT: 'مُعادة للتعديل، ثم تمر بالاعتماد من جديد',
    REJECTED: 'الطلب مرفوض'
};
export const getWaitingMessage = (cert) => WAITING[cert?.status || 'DRAFT'] || null;

/** An old certificate whose signature or stamp file was removed from the site; null when nothing is lost. */
export const getLostImageBlocker = (cert) => (hasRetiredAsset(cert)
    ? 'صورة التوقيع أو الختم الأصلية غير متاحة. يرفعها مدير النظام من «إعدادات الهوية» فتعود الشهادة كما كانت'
    : null);

/** Why a certificate may not be printed or issued yet; null when it may. */
export const getPrintBlocker = (cert) => {
    if (cert?.status === 'REJECTED') return 'الطلب مرفوض';
    if (cert?.status === 'RETURNED_FOR_EDIT') return 'مُعادة للتعديل ولم تُرفع من جديد';
    const missing = getSignatures(cert).filter(s => !s.signed).map(s => s.label);
    if (missing.length === 0 && isFinalized(cert)) return getLostImageBlocker(cert);
    return `لم يكتمل توقيع: ${missing.join('، ')}`;
};

/** Throws when moving `cert` to `nextStage` would skip a step or is done by the wrong role. */
export const assertTransition = (cert, nextStage, user) => {
    const from = cert.status || 'DRAFT';
    if (!(ALLOWED_FROM[nextStage] || []).includes(from)) {
        throw new Error(nextStage === 'FINAL_APPROVED'
            ? `لا يمكن الاعتماد النهائي قبل اكتمال التوقيعات السابقة (${getPrintBlocker(cert) || 'المعاملة معتمدة مسبقاً'})`
            : 'لا يمكن نقل المعاملة إلى هذه المرحلة من حالتها الحالية');
    }
    if (nextStage === 'ARCHIVED' && cert.requiresIssue && !cert.issuedAt) throw new Error('تُؤرشف الشهادة بعد إصدارها نهائياً');
    if (!(ROLE_FOR_STAGE[nextStage] || []).includes(user?.role)) throw new Error('ليست لديك صلاحية تنفيذ هذا الإجراء على المعاملة');
};

export const assertIssuable = (cert, user) => {
    const blocker = getPrintBlocker(cert);
    if (blocker) throw new Error(`لا يمكن الإصدار النهائي: ${blocker}`);
    if (getApprovalStage(cert) === STAGE.ISSUED) throw new Error('الشهادة صادرة نهائياً من قبل');
    if (!user?.role) throw new Error('يلزم تسجيل الدخول لإصدار الشهادة');
};

export const canUseLetterhead = (user) => ['CREATOR', 'ASSISTANT_MANAGER', 'SUPER_ADMIN'].includes(user?.role);

export const formatApprovalTime = (iso) => iso
    ? new Date(iso).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' })
    : 'التاريخ غير مسجل';
