import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { dbService } from '../services/db';
import { currentRevision, getRevision } from '../engine/CertificateView/correction';
import { formatApprovalTime } from '../engine/ApprovalEngine/approvalState';
import CertificatePrintDialog from './CertificatePrintDialog';
import { ChangeList } from './CorrectionDialog';
import { Card, CardHeader, CardContent } from '../ui/cards/Card';
import { Button } from '../ui/components/Button';

/** Corrections of an approved certificate, separate from its (unchanged) approval history. */
export default function CorrectionHistory({ cert, onChanged }) {
    const { user } = useAuth();
    const [viewing, setViewing] = useState(null);
    if (!cert.corrections?.length) return null;

    const restore = async (revision) => {
        if (!window.confirm(`استعادة النسخة ${revision} لتصبح النسخة الرسمية الحالية؟ ستبقى النسخة الحالية محفوظة في السجل.`)) return;
        try {
            await dbService.restoreRevision(cert.id, revision, { expectedRevision: currentRevision(cert) });
            await onChanged();
        } catch (e) {
            alert(e.message);
        }
    };

    return (
        <Card>
            <CardHeader><h3 style={{ fontSize: 'var(--text-body-sm)', fontWeight: 800, color: 'var(--text-primary)' }}>سجل التصحيحات — النسخة الحالية {currentRevision(cert)}</h3></CardHeader>
            <CardContent>
                <div data-testid="correction-history" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {[...cert.corrections].reverse().map(c => (
                        <div key={c.revision} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ fontSize: 'var(--text-micro)', fontWeight: 700, color: 'var(--text-muted)' }}>
                                <strong style={{ color: 'var(--text-primary)' }}>النسخة {c.revision}{c.restoredFrom ? ` (استعادة النسخة ${c.restoredFrom})` : ''}</strong> — {c.by.name} — {formatApprovalTime(c.at)}
                                {c.reason && <div>السبب: {c.reason}</div>}
                            </div>
                            <ChangeList changes={c.changes} />
                            <div style={{ display: 'flex', gap: '6px' }}>
                                <Button size="xs" variant="outline" onClick={() => setViewing(c.revision - 1)}>عرض النسخة {c.revision - 1}</Button>
                                {user.role === 'SUPER_ADMIN' && <Button size="xs" variant="ghost" onClick={() => restore(c.revision - 1)}>استعادتها</Button>}
                            </div>
                        </div>
                    ))}
                </div>
            </CardContent>
            {viewing && <CertificatePrintDialog certs={[getRevision(cert, viewing)]} notice={`النسخة ${viewing} — نسخة سابقة للمراجعة فقط، وليست النسخة الرسمية الحالية`} onClose={() => setViewing(null)} />}
        </Card>
    );
}
