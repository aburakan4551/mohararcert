/**
 * Independent copy of everything an approved certificate shows, taken once at approval.
 * From then on rendering reads only this copy (plus the signature snapshots stored on the
 * certificate): identity settings and templates are never consulted again.
 */

const TEXT_FIELDS = ['recipientName', 'prefix', 'nameVerbatim', 'reasonText', 'event', 'date', 'serial', 'showQR'];

/** Settings without images (signatures/stamp have their own snapshots) and without access rules. */
const freezeSettings = (settings = {}) => Object.fromEntries(
    Object.entries(settings).filter(([key, value]) =>
        key !== 'rbacSettings' && value !== undefined && !(typeof value === 'string' && value.startsWith('data:')))
);

const withoutHistory = ({ versionHistory, ...template }) => JSON.parse(JSON.stringify(template));

/** Copy of a template for a certificate: design only, without its change log. */
export const pinTemplate = (template) => (template ? withoutHistory(template) : null);

export const isFrozen = (cert) => !!cert?.approvedSnapshot;

export const createApprovedSnapshot = (cert, settings, template) => ({
    version: 1,
    frozenAt: new Date().toISOString(),
    context: {
        ...Object.fromEntries(TEXT_FIELDS.filter(k => cert[k] !== undefined).map(k => [k, cert[k]])),
        certificate_title: 'شهادة شكر وتقدير',
        qrStatus: 'FINAL_APPROVED'
    },
    // Values frozen at approval by earlier versions win over today's settings
    settings: freezeSettings({ ...settings, ...cert.managerSnapshot }),
    templateVersion: template?.version || null,
    ...(cert.frozenTemplate ? null : { template: pinTemplate(template) }),
    backgrounds: {} // url → embedded copy, filled by embedBackgrounds
});

const templateOf = (cert) => cert.frozenTemplate || cert.approvedSnapshot?.template;

const backgroundUrls = (template) => [template?.background, template?.backgroundUrl, ...(template?.pages || []).map(p => p.backgroundUrl)]
    .filter(url => url && !url.startsWith('data:'));

/** Background files the certificate still depends on. */
export const missingBackgrounds = (cert) => (isFrozen(cert)
    ? [...new Set(backgroundUrls(templateOf(cert)))].filter(url => !cert.approvedSnapshot.backgrounds?.[url])
    : []);

/** The approved design, with file backgrounds replaced by the embedded copies. */
export const getFrozenTemplate = (cert) => {
    const template = templateOf(cert);
    const copies = cert.approvedSnapshot?.backgrounds || {};
    if (!template || !Object.keys(copies).length) return template || null;
    const swap = (url) => copies[url] || url;
    return {
        ...template,
        ...(template.background ? { background: swap(template.background) } : null),
        ...(template.backgroundUrl ? { backgroundUrl: swap(template.backgroundUrl) } : null),
        ...(template.pages ? { pages: template.pages.map(p => (p.backgroundUrl ? { ...p, backgroundUrl: swap(p.backgroundUrl) } : p)) } : null)
    };
};

/** Fetches files as data URIs. A file that cannot be read is skipped and retried on the next start. */
export const readAsDataUrls = async (urls) => {
    const out = {};
    await Promise.all(urls.map(async (url) => {
        try {
            const res = await fetch(url);
            const blob = await res.blob();
            if (!res.ok || !blob.type.startsWith('image/')) return;
            out[url] = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
        } catch (e) { /* offline or blocked: the original file is still used */ }
    }));
    return out;
};
