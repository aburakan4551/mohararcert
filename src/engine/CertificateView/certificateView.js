/** What a stored certificate shows. Shared by every preview, print and export so they cannot diverge. */
import { getRecipientDisplayName } from '../FieldEngine/FieldEngine.js';
import { isFrozen, getFrozenTemplate } from './approvedSnapshot.js';

export const buildCertificateContext = (stored) => {
    // Approved certificates show the texts frozen at approval
    const frozen = isFrozen(stored) ? stored.approvedSnapshot.context : null;
    const cert = frozen ? { ...stored, ...frozen } : stored;
    const name = getRecipientDisplayName(cert);
    return {
        recipientName: name,
        event: cert.event,
        date: cert.date,
        serial: cert.serial,
        recipient_name: name,
        recipient_verbatim: cert.nameVerbatim === true,
        certificate_title: frozen?.certificate_title || 'شهادة شكر وتقدير',
        reason: cert.reasonText || cert.event,
        serial_number: cert.serial,
        qr_code: cert.showQR ? `CERT:${cert.serial}|${name}|STATUS:${frozen?.qrStatus || cert.status}` : '',
        certificateSnapshot: cert.certificateSnapshot,
        assistantSnapshot: cert.assistantSnapshot,
        managerSnapshot: cert.managerSnapshot,
        formFields: cert.formFields,
        formValues: cert.formValues,
        status: cert.status
    };
};

/** Approved certificates use only their frozen settings; the live ones apply until approval. */
export const getApprovedRenderSettings = (cert, settings) => (isFrozen(cert)
    // The snapshot already includes the manager's frozen texts, and carries later corrections
    ? { ...cert.managerSnapshot, ...cert.approvedSnapshot.settings }
    : { ...settings, ...(cert.managerSnapshot || cert.assistantSnapshot) });

export const resolveCertificateTemplate = (cert, templates = []) =>
    (isFrozen(cert) && getFrozenTemplate(cert)) || cert.frozenTemplate || templates.find(t => t.id === cert.templateId) || null;

/** File name from the recipient, without the characters Windows forbids (names may contain "/"). */
export const certificateFileName = (cert, index) => {
    const name = getRecipientDisplayName(cert).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
    const order = index === undefined ? '' : `${String(index + 1).padStart(3, '0')}-`;
    return `${order}${name || 'شهادة'}-${String(cert.serial || '').replace(/[^\w-]+/g, '')}`;
};

/** Newest batch first; inside a batch, the order of the names in the Excel file. */
export const sortByBatchOrder = (certs) => [...certs].sort((a, b) => {
    const ka = a.batchCreatedAt || a.createdAt || '';
    const kb = b.batchCreatedAt || b.createdAt || '';
    if (ka !== kb) return ka < kb ? 1 : -1;
    return (a.batchIndex ?? 0) - (b.batchIndex ?? 0);
});
