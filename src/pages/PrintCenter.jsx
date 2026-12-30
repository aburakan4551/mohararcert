/**
 * Bulk printing, PDF/ZIP export and final issue of certificates.
 * Certificates whose approvals are incomplete can be selected but are always left out, with the reason shown.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Printer, FileText, FileArchive, ShieldCheck, Eye } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { dbService, templateService, auditService } from '../services/db';
import { getRecipientDisplayName } from '../engine/FieldEngine/FieldEngine';
import { sortByBatchOrder } from '../engine/CertificateView/certificateView';
import { getApprovalStage, getMissingImages, getPrintBlocker, canUseLetterhead, STAGE } from '../engine/ApprovalEngine/approvalState';
import { exportBatchPDF, exportBatchZIP } from '../engine/StudioEngine/BatchExportEngine';
import SignatureStatus from '../components/SignatureStatus';
import CertificatePrintDialog from '../components/CertificatePrintDialog';
import { Card, CardContent } from '../ui/cards/Card';
import { Button } from '../ui/components/Button';
import { Badge } from '../ui/feedback/Badge';
import PageHeader from '../ui/layouts/PageHeader';

export default function PrintCenter() {
    const { user, settings } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const batchId = searchParams.get('batch') || '';

    const [certs, setCerts] = useState([]);
    const [selected, setSelected] = useState(new Set());
    const [letterhead, setLetterhead] = useState(false);
    const [printing, setPrinting] = useState(null);
    const [progress, setProgress] = useState(null);
    const [excluded, setExcluded] = useState([]);

    const load = async () => {
        const all = await dbService.getAll();
        // Creators work on their own certificates; approvers see all of them
        setCerts(sortByBatchOrder(all.filter(c => user.role !== 'CREATOR' || c.createdBy === user.id)));
    };
    useEffect(() => { load(); }, []);

    const batches = useMemo(() => {
        const map = new Map();
        certs.forEach(c => {
            if (!c.batchId) return;
            const b = map.get(c.batchId) || { id: c.batchId, name: c.batchName || c.event, count: 0 };
            b.count += 1;
            map.set(c.batchId, b);
        });
        return [...map.values()];
    }, [certs]);

    const visible = useMemo(() => certs.filter(c => !batchId || c.batchId === batchId), [certs, batchId]);
    useEffect(() => { setSelected(new Set(visible.map(c => c.id))); setExcluded([]); }, [visible]);

    const chosen = visible.filter(c => selected.has(c.id));
    const printable = chosen.filter(c => !getPrintBlocker(c));
    const busy = !!progress;

    /** Returns the certificates to process and reports the ones left out. */
    const takeEligible = () => {
        setExcluded(chosen.filter(getPrintBlocker).map(c => ({ cert: c, reason: getPrintBlocker(c) })));
        return printable;
    };

    const runExport = async (kind) => {
        const list = takeEligible();
        if (!list.length) return;
        setProgress({ done: 0, total: list.length });
        try {
            const templates = await templateService.getAll();
            const options = { templates, settings, letterhead, onProgress: (done, total) => setProgress({ done, total }) };
            const base = `شهادات-${list.length}${letterhead ? '-ورق-رسمي' : ''}-${new Date().toISOString().slice(0, 10)}`;
            if (kind === 'zip') await exportBatchZIP(list, `${base}.zip`, options);
            else await exportBatchPDF(list, `${base}.pdf`, options);
            await auditService.log('EXPORT_PDF', user, `تصدير جماعي (${kind.toUpperCase()}) لعدد ${list.length} شهادة`);
        } catch (e) {
            alert('فشل التصدير: ' + e.message);
        } finally {
            setProgress(null);
        }
    };

    const handlePrintAll = () => {
        const list = takeEligible();
        if (list.length) setPrinting(list);
    };

    const handleIssue = async () => {
        const list = takeEligible().filter(c => getApprovalStage(c) !== STAGE.ISSUED);
        if (!list.length) return alert('لا توجد ضمن المحدد شهادات مكتملة بانتظار الإصدار.');
        const incomplete = list.filter(c => getMissingImages(c).length).length;
        if (!window.confirm(`تأكيد الإصدار النهائي لعدد ${list.length} شهادة؟${incomplete ? `\n\nتنبيه: ${incomplete} منها تنقصها صورة توقيع أو ختم.` : ''}`)) return;
        try {
            for (const c of list) await dbService.issue(c.id, user);
        } catch (e) {
            alert(e.message);
        } finally {
            await load();
        }
    };

    const toggle = (id) => setSelected(prev => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    const cell = { padding: '10px 12px', fontSize: 'var(--text-label)', color: 'var(--text-primary)', textAlign: 'right' };
    const radio = { display: 'flex', alignItems: 'center', gap: '6px', fontSize: 'var(--text-label)', fontWeight: 700, color: 'var(--text-secondary)', cursor: 'pointer' };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <PageHeader title="الطباعة والإصدار الجماعي" subtitle="طباعة الشهادات المكتملة أو تصديرها دفعة واحدة، بترتيب الأسماء في الملف." />

            <Card>
                <CardContent style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '18px' }}>
                        <select aria-label="الدفعة" value={batchId} onChange={e => setSearchParams(e.target.value ? { batch: e.target.value } : {})}
                            style={{ padding: '8px 12px', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontWeight: 600 }}>
                            <option value="">كل الشهادات ({certs.length})</option>
                            {batches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.count})</option>)}
                        </select>
                        <label style={radio}><input type="radio" name="mode" checked={!letterhead} onChange={() => setLetterhead(false)} /> النموذج الكامل المعتمد</label>
                        {canUseLetterhead(user) && (
                            <label style={radio}><input type="radio" name="mode" checked={letterhead} onChange={() => setLetterhead(true)} /> الطباعة على الورق الرسمي</label>
                        )}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                        <Button size="sm" variant="primary" leftIcon={Printer} onClick={handlePrintAll} disabled={busy || !chosen.length}>طباعة الكل</Button>
                        <Button size="sm" variant="outline" leftIcon={FileText} onClick={() => runExport('pdf')} disabled={busy || !chosen.length}>PDF جماعي</Button>
                        <Button size="sm" variant="outline" leftIcon={FileArchive} onClick={() => runExport('zip')} disabled={busy || !chosen.length}>تنزيل ZIP</Button>
                        <Button size="sm" variant="accent" leftIcon={ShieldCheck} onClick={handleIssue} disabled={busy || !chosen.length}>إصدار نهائي للمحدد</Button>
                        <span data-testid="selection-summary" style={{ fontSize: 'var(--text-micro)', fontWeight: 700, color: 'var(--text-muted)' }}>
                            المحدد: {chosen.length} — المكتمل: {printable.length} — المستبعد: {chosen.length - printable.length}
                        </span>
                        {progress && <span role="status" style={{ fontSize: 'var(--text-label)', fontWeight: 800, color: 'var(--color-primary-600)' }}>جارٍ التصدير {progress.done} من {progress.total}</span>}
                    </div>
                    {excluded.length > 0 && (
                        <div role="alert" data-testid="excluded" style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', color: 'var(--text-primary)', fontSize: 'var(--text-micro)', fontWeight: 700, maxHeight: '160px', overflowY: 'auto' }}>
                            <p style={{ marginBottom: '6px' }}>استُبعدت {excluded.length} شهادة غير مكتملة:</p>
                            {excluded.map(({ cert, reason }) => <div key={cert.id}>{cert.serial} — {getRecipientDisplayName(cert)}: {reason}</div>)}
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-default)', background: 'var(--bg-subtle)' }}>
                                <th style={cell}>
                                    <input type="checkbox" aria-label="تحديد الكل" checked={visible.length > 0 && chosen.length === visible.length}
                                        onChange={e => setSelected(new Set(e.target.checked ? visible.map(c => c.id) : []))} />
                                </th>
                                {['الرقم', 'المستفيد', 'الحالة', 'التوقيعات', ''].map((h, i) => <th key={i} style={{ ...cell, fontWeight: 800 }}>{h}</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(c => {
                                const stage = getApprovalStage(c);
                                return (
                                    <tr key={c.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                        <td style={cell}><input type="checkbox" aria-label={`تحديد ${c.serial}`} checked={selected.has(c.id)} onChange={() => toggle(c.id)} /></td>
                                        <td style={cell}>{c.serial}</td>
                                        <td data-testid="recipient" style={{ ...cell, fontWeight: 700 }}>{getRecipientDisplayName(c)}</td>
                                        <td style={cell}><Badge variant={stage.variant} dot>{stage.label}</Badge></td>
                                        <td style={cell}><SignatureStatus cert={c} compact /></td>
                                        <td style={cell}><Button size="xs" variant="ghost" leftIcon={Eye} onClick={() => navigate(`/approvals/${c.id}`)}>التفاصيل</Button></td>
                                    </tr>
                                );
                            })}
                            {!visible.length && <tr><td colSpan={6} style={{ ...cell, textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>لا توجد شهادات</td></tr>}
                        </tbody>
                    </table>
                </div>
            </Card>

            {printing && <CertificatePrintDialog certs={printing} letterhead={letterhead} onClose={() => setPrinting(null)} />}
        </div>
    );
}
