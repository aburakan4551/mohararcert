import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import TemplateRenderer from '../engine/TemplateRenderer/TemplateRenderer';
import { useAuth } from '../context/AuthContext';
import { templateService, auditService } from '../services/db';
import { buildCertificateContext, getApprovedRenderSettings, resolveCertificateTemplate } from '../engine/CertificateView/certificateView';
import { getPrintBlocker, canUseLetterhead } from '../engine/ApprovalEngine/approvalState';
import { printCertificatePages } from '../utils/pdfExport';
import { Button } from '../ui/components/Button';

const PREVIEW_WIDTH = 760;

/**
 * Print preview for one or many certificates, in the given order.
 * Nothing is written to the certificates or templates: letterhead is only a way of rendering.
 */
export default function CertificatePrintDialog({ certs, letterhead = false, notice = '', onClose }) {
    const { user, settings } = useAuth();
    const pagesRef = useRef(null);
    const [templates, setTemplates] = useState(null);
    const [onLetterhead, setOnLetterhead] = useState(letterhead);
    const [printing, setPrinting] = useState(false);

    useEffect(() => { templateService.getAll().then(t => setTemplates(t || [])); }, []);

    // notice: superseded versions can be looked at but not printed
    const blocked = notice || certs.map(getPrintBlocker).find(Boolean);
    const pages = templates ? certs.map(cert => ({ cert, template: resolveCertificateTemplate(cert, templates) })) : [];

    const handlePrint = async () => {
        setPrinting(true);
        try {
            const nodes = [...pagesRef.current.querySelectorAll('#certificate-print-wrapper')];
            await printCertificatePages(nodes, certs.length === 1 ? `شهادة ${certs[0].serial}` : `شهادات (${certs.length})`);
            await auditService.log('PRINT_CERTIFICATE', user,
                `${onLetterhead ? 'طباعة على الورق الرسمي' : 'طباعة النموذج الكامل'}: ${certs.map(c => c.serial).join('، ')}`, certs.length === 1 ? certs[0].id : '');
        } catch (e) {
            alert('تعذرت الطباعة: ' + e.message);
        } finally {
            setPrinting(false);
        }
    };

    const modes = [{ value: false, label: 'النموذج الكامل المعتمد' }, ...(canUseLetterhead(user) ? [{ value: true, label: 'الورق الرسمي' }] : [])];

    return createPortal(
        <div role="dialog" aria-modal="true" aria-label="معاينة الطباعة" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg-page)', display: 'flex', flexDirection: 'column', direction: 'rtl', fontFamily: 'var(--font-sans)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', padding: '12px 20px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-default)' }}>
                <strong style={{ color: 'var(--text-primary)', fontSize: 'var(--text-body-sm)' }}>معاينة الطباعة ({certs.length})</strong>
                <div style={{ display: 'flex', gap: '6px' }}>
                    {modes.map(m => (
                        <Button key={String(m.value)} size="sm" variant={onLetterhead === m.value ? 'secondary' : 'ghost'} aria-pressed={onLetterhead === m.value} onClick={() => setOnLetterhead(m.value)}>{m.label}</Button>
                    ))}
                </div>
                <span style={{ flex: 1, minWidth: '200px', fontSize: 'var(--text-micro)', fontWeight: 700, color: blocked ? 'var(--color-danger)' : 'var(--text-muted)' }}>
                    {blocked ? `للمعاينة فقط — ${blocked}` : 'اختر في نافذة الطباعة: ورق A4 أفقي، المقياس 100%، بلا هوامش.'}
                </span>
                <Button size="sm" variant="primary" leftIcon={Printer} onClick={handlePrint} isLoading={printing} disabled={!!blocked || !templates}>طباعة</Button>
                <Button size="sm" variant="outline" leftIcon={X} onClick={onClose}>إغلاق</Button>
            </div>
            <div ref={pagesRef} style={{ flex: 1, overflow: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
                {pages.map(({ cert, template }) => (
                    <div key={cert.id} style={{ flexShrink: 0, border: '1px solid var(--border-default)' }}>
                        <TemplateRenderer
                            template={template}
                            dataContext={buildCertificateContext(cert)}
                            settings={getApprovedRenderSettings(cert, settings)}
                            width={PREVIEW_WIDTH}
                            letterhead={onLetterhead}
                        />
                    </div>
                ))}
            </div>
        </div>,
        document.body
    );
}
