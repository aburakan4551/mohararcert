/**
 * Bulk printing, PDF/ZIP export and final issue of certificates.
 * Certificates whose approvals are incomplete can be selected but are always left out, with the reason shown.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Printer, FileText, FileArchive, ShieldCheck, Eye, RefreshCw, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { dbService, templateService } from '../services/db';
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

const LOAD_TIMEOUT = 45000;
const TIMEOUT_MESSAGE = 'استغرق الاتصال بالخادم وقتاً أطول من المعتاد.';

export default function PrintCenter() {
    const { user, settings } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const batchId = searchParams.get('batch') || '';

    // null until the first successful load, so an empty list is never assumed
    const [loaded, setLoaded] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const lastRequest = useRef(0);
    const certs = useMemo(() => loaded || [], [loaded]);
    const [selected, setSelected] = useState(new Set());
    const [letterhead, setLetterhead] = useState(false);
    const [printing, setPrinting] = useState(null);
    const [progress, setProgress] = useState(null);
    const [excluded, setExcluded] = useState([]);

    const load = async () => {
        const request = ++lastRequest.current;
        const isCurrent = () => request === lastRequest.current;
        let timer;
        setLoading(true);
        setLoadError('');
        try {
            const all = await Promise.race([
                dbService.getAll(),
                new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(TIMEOUT_MESSAGE)), LOAD_TIMEOUT); })
            ]);
            if (!Array.isArray(all)) throw new Error('وصل رد غير مكتمل من الخادم.');
            // Creators work on their own certificates; approvers see all of them
            if (isCurrent()) setLoaded(sortByBatchOrder(all.filter(c => user.role !== 'CREATOR' || c.createdBy === user.id)));
        } catch (e) {
            if (isCurrent()) setLoadError(e.message || 'تعذر الاتصال بالخادم.');
        } finally {
            clearTimeout(timer);
            if (isCurrent()) setLoading(false);
        }
    };
    useEffect(() => { load(); return () => { lastRequest.current++; }; }, []);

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
            await dbService.authorizeOutput(list.map(c => c.id), letterhead ? 'LETTERHEAD-PDF' : kind.toUpperCase());
            const templates = await templateService.getAll();
            const options = { templates, settings, letterhead, onProgress: (done, total) => setProgress({ done, total }) };
            const base = `شهادات-${list.length}${letterhead ? '-ورق-رسمي' : ''}-${new Date().toISOString().slice(0, 10)}`;
            if (kind === 'zip') await exportBatchZIP(list, `${base}.zip`, options);
            else await exportBatchPDF(list, `${base}.pdf`, options);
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
            await dbService.issueMany(list.map(c => c.id), user);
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
                            <option value="">كل الشهادات{loaded ? ` (${certs.length})` : ''}</option>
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
                {loadError && (
                    <div role="alert" data-testid="load-error" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: loaded ? '12px 16px' : '40px 16px', color: 'var(--color-danger)', fontSize: 'var(--text-label)', fontWeight: 700 }}>
                        <AlertCircle size={18} aria-hidden="true" />
                        <span>{loaded ? 'تعذر تحديث القائمة، والمعروض آخر نسخة وصلت.' : 'تعذر تحميل الشهادات.'} {loadError}</span>
                        <Button size="sm" variant="outline" leftIcon={RefreshCw} onClick={load}>إعادة المحاولة</Button>
                    </div>
                )}
                <div style={{ overflowX: 'auto' }} aria-busy={loading}>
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
                            {!visible.length && loading && (
                                <tr><td colSpan={6} style={{ ...cell, padding: '40px', color: 'var(--text-secondary)', fontWeight: 700 }}>
                                    <span role="status" data-testid="loading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
                                        <span aria-hidden="true" style={{ width: '18px', height: '18px', borderRadius: '50%', border: '2px solid var(--border-strong)', borderTopColor: 'var(--color-primary-600)', animation: 'spin 0.8s linear infinite' }} />
                                        جارٍ تحميل الشهادات...
                                    </span>
                                </td></tr>
                            )}
                            {!visible.length && !loading && !loadError && <tr><td colSpan={6} style={{ ...cell, textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>لا توجد شهادات</td></tr>}
                        </tbody>
                    </table>
                </div>
            </Card>

            {printing && <CertificatePrintDialog certs={printing} letterhead={letterhead} onClose={() => setPrinting(null)} />}
        </div>
    );
}
