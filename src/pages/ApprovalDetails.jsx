import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { dbService, templateService, auditService, notificationService } from '../services/db';
import TemplateRenderer from '../engine/TemplateRenderer/TemplateRenderer';
import { exportSinglePDF, printElements } from '../utils/pdfExport';
import { ExportEngine } from '../engine/StudioEngine/ExportEngine';
import { buildCertificateContext, getApprovedRenderSettings, resolveCertificateTemplate } from '../engine/CertificateView/certificateView';
import { isFrozen } from '../engine/CertificateView/approvedSnapshot';
import { getApprovalStage, getMissingImages, getLostImageBlocker, canUseLetterhead, formatApprovalTime, STAGE } from '../engine/ApprovalEngine/approvalState';
import CorrectionDialog from '../components/CorrectionDialog';
import CorrectionHistory from '../components/CorrectionHistory';
import SignatureStatus from '../components/SignatureStatus';
import CertificatePrintDialog from '../components/CertificatePrintDialog';
import { getRecipientDisplayName } from '../engine/FieldEngine/FieldEngine';
import {
    ArrowRight, CheckCircle, AlertTriangle, FileText, Clock,
    MessageSquare, ShieldAlert, Sparkles, Printer, Download,
    ShieldCheck, XCircle,
    FilePenLine,
} from 'lucide-react';
import { logger } from '../utils/debug';
import { motion } from 'framer-motion';

// Presentation imports
import { Card, CardHeader, CardContent } from '../ui/cards/Card';
import { Button } from '../ui/components/Button';
import { Badge } from '../ui/feedback/Badge';
import { Textarea, Label } from '../ui/forms/Input';

const STATUS_MAP = {
    DRAFT:                { label: 'مسودة',                variant: 'neutral' },
    PENDING_APPROVAL:     { label: 'انتظار تأشير المساعد', variant: 'warning' },
    APPROVED_BY_ASSISTANT:{ label: 'معتمد من المساعد',     variant: 'info'    },
    FINAL_APPROVED:       { label: 'معتمد نهائياً',         variant: 'success' },
    RETURNED_FOR_EDIT:    { label: 'مُعاد للتعديل',         variant: 'danger'  },
    REJECTED:             { label: 'مرفوض',                 variant: 'danger'  },
    ARCHIVED:             { label: 'مؤرشف',                 variant: 'neutral' },
};

const getStatusBadge = (status) => {
    const s = STATUS_MAP[status] || { label: '—', variant: 'neutral' };
    return <Badge variant={s.variant} dot>{s.label}</Badge>;
};

export default function ApprovalDetails() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user, settings } = useAuth();

    const [cert,       setCert]       = useState(null);
    const [template,   setTemplate]   = useState(null);
    const [comments,   setComments]   = useState('');
    const [loading,    setLoading]    = useState(true);
    const [processing, setProcessing] = useState(false);
    const [exporting,  setExporting]  = useState(false);
    const [scale,      setScale]      = useState(0.5);
    const [letterheadOpen, setLetterheadOpen] = useState(false);
    const [searchParams] = useSearchParams();
    const [correcting, setCorrecting] = useState(searchParams.get('correct') === '1');

    const certRef            = useRef();
    const previewContainerRef = useRef();

    /* ── Auto Scale for A4 ── */
    useEffect(() => {
        if (loading || !cert) return;
        const isPortrait = template?.orientation === 'portrait';
        const measure = () => {
            const el = previewContainerRef.current;
            if (!el) return;
            const A4_W = (isPortrait ? 210 : 297) * (96 / 25.4);
            const A4_H = (isPortrait ? 297 : 210) * (96 / 25.4);
            setScale(Math.min(el.clientWidth / A4_W, el.clientHeight / A4_H) * 0.94);
        };
        const ro = new ResizeObserver(measure);
        if (previewContainerRef.current) ro.observe(previewContainerRef.current);
        measure();
        return () => ro.disconnect();
    }, [loading, cert, template]);

    const loadCertDetails = async () => {
        setLoading(true);
        try {
            const data = await dbService.getById(id);
            if (!data) { alert('المعاملة غير موجودة'); navigate('/dashboard'); return; }
            setCert(data);
            if (data.frozenTemplate || isFrozen(data)) {
                setTemplate(resolveCertificateTemplate(data));
            } else if (data.templateId) {
                const tpl = await templateService.getById(data.templateId);
                setTemplate(tpl);
            }
        } catch (e) {
            logger.error('خطأ في تحميل بيانات المعاملة', e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { loadCertDetails(); }, [id]);

    const isPortrait = template?.orientation === 'portrait';

    const canTakeDecision = () => {
        if (!cert) return false;
        if (cert.status === 'PENDING_APPROVAL'      && (user.role === 'ASSISTANT_MANAGER' || user.role === 'SUPER_ADMIN')) return true;
        if (cert.status === 'APPROVED_BY_ASSISTANT' && (user.role === 'GENERAL_MANAGER'  || user.role === 'SUPER_ADMIN')) return true;
        return false;
    };

    const handleApprove = async () => {
        setProcessing(true);
        try {
            const dispName = getRecipientDisplayName(cert);
            if (user.role === 'ASSISTANT_MANAGER' || (user.role === 'SUPER_ADMIN' && cert.status === 'PENDING_APPROVAL')) {
                await dbService.approveByAssistant(cert.id, user, comments || 'تم الاعتماد والتأشير بالقبول.');
                await auditService.log('APPROVE_CERTIFICATE', user, `تأشير المعاملة: ${cert.serial}`, cert.id);
                await notificationService.create({ userId: 'usr-3', message: `تأشيرة جديدة بانتظار اعتمادك: ${dispName}`, type: 'approve' });
            } else {
                await dbService.approveFinal(cert.id, user, comments || 'تم الاعتماد النهائي والمصادقة الرسمية.');
                await auditService.log('APPROVE_CERTIFICATE', user, `اعتماد نهائي: ${cert.serial}`, cert.id);
                await notificationService.create({ userId: cert.createdBy, message: `تمت المصادقة النهائية لشهادة: ${dispName}`, type: 'approve' });
            }
            setComments('');
            await loadCertDetails();
        } catch (e) {
            alert('خطأ أثناء الاعتماد: ' + e.message);
        } finally {
            setProcessing(false);
        }
    };

    const handleReturnForEdit = async () => {
        if (!comments) { alert('يرجى كتابة سبب الإعادة'); return; }
        setProcessing(true);
        try {
            await dbService.returnForEdit(cert.id, user, comments);
            await auditService.log('RETURN_FOR_EDIT', user, `إعادة: ${cert.serial}`, cert.id);
            await notificationService.create({ userId: cert.createdBy, message: `تمت إعادة المعاملة ${cert.serial} للتعديل. الملاحظة: ${comments}`, type: 'pending' });
            setComments('');
            await loadCertDetails();
        } catch (e) {
            alert('خطأ أثناء الإعادة: ' + e.message);
        } finally {
            setProcessing(false);
        }
    };

    const handleReject = async () => {
        if (!comments) { alert('يرجى كتابة سبب الرفض'); return; }
        if (!window.confirm('هل أنت متأكد من رفض هذا الطلب نهائياً؟')) return;
        setProcessing(true);
        try {
            await dbService.reject(cert.id, user, comments);
            await auditService.log('REJECT_CERTIFICATE', user, `رفض: ${cert.serial}`, cert.id);
            await notificationService.create({ userId: cert.createdBy, message: `تم رفض طلب اعتماد شهادة: ${getRecipientDisplayName(cert)}`, type: 'reject' });
            setComments('');
            await loadCertDetails();
        } catch (e) {
            alert('خطأ أثناء الرفض: ' + e.message);
        } finally {
            setProcessing(false);
        }
    };

    const getApprovedSettings = () => {
        if (!cert) return settings;
        if (isFrozen(cert)) return getApprovedRenderSettings(cert, settings);

        const merged = { ...settings };
        const status = cert.status || 'DRAFT';

        if (status === 'DRAFT') {
            return {
                ...settings,
                directorSignature: cert.managerSnapshot?.directorSignature || settings?.directorSignature,
                visaSignature: cert.assistantSnapshot?.visaSignature || settings?.visaSignature,
                stamp: cert.managerSnapshot?.stamp || settings?.stamp
            };
        }

        // Under approval flow: strictly enforce snapshot constraints and eliminate settings fallbacks
        if (!cert.assistantSnapshot) {
            merged.assistant_planning_signature = null;
            merged.visaSignature = null;
            merged.signature_2 = null;
        } else {
            merged.assistant_planning_signature = cert.assistantSnapshot.visaSignature;
            merged.visaSignature = cert.assistantSnapshot.visaSignature;
            merged.signature_2 = cert.assistantSnapshot.visaSignature;
            merged.visaName = cert.assistantSnapshot.visaName || merged.visaName;
            merged.visaLabel = cert.assistantSnapshot.visaLabel || merged.visaLabel;
        }

        if (!cert.managerSnapshot) {
            merged.general_manager_signature = null;
            merged.directorSignature = null;
            merged.signature_1 = null;
            merged.stamp = null;
            merged.official_stamp = null;
            merged.official_seal = null;
        } else {
            merged.general_manager_signature = cert.managerSnapshot.directorSignature;
            merged.directorSignature = cert.managerSnapshot.directorSignature;
            merged.signature_1 = cert.managerSnapshot.directorSignature;
            merged.directorName = cert.managerSnapshot.directorName || merged.directorName;
            merged.directorTitle = cert.managerSnapshot.directorTitle || merged.directorTitle;
            
            merged.stamp = cert.managerSnapshot.stamp;
            merged.official_stamp = cert.managerSnapshot.stamp;
            merged.official_seal = cert.managerSnapshot.stamp;
            merged.stampSize = cert.managerSnapshot.stampSize || merged.stampSize;
            merged.stampRotation = cert.managerSnapshot.stampRotation || merged.stampRotation;
        }

        return merged;
    };

    const handleExport = async () => {
        const lost = getLostImageBlocker(cert);
        if (lost) return alert(lost);
        setExporting(true);
        try {
            await auditService.log('EXPORT_PDF', user, `تصدير PDF عبر محرك التصدير الافتراضي: ${cert.serial}`, cert.id);
            
            // certData is the exact context of the on-screen preview (status + approval snapshots)
            await ExportEngine.exportHeadless(
                template,
                certData,
                getApprovedSettings(),
                {
                    filename: `شهادة-${previewName}.pdf`,
                    format: 'pdf'
                }
            );
        } catch (e) {
            alert('فشل تصدير PDF: ' + e.message);
        } finally {
            setExporting(false);
        }
    };

    const handleIssue = async () => {
        const missing = getMissingImages(cert);
        const warning = missing.length ? `\n\nتنبيه: لا توجد صورة لـ: ${missing.join('، ')}.` : '';
        if (!window.confirm(`تأكيد الإصدار النهائي للشهادة ${cert.serial}؟${warning}`)) return;
        setProcessing(true);
        try {
            await dbService.issue(cert.id, user);
            await loadCertDetails();
        } catch (e) {
            alert(e.message);
        } finally {
            setProcessing(false);
        }
    };

    const handlePrint = () => {
        const lost = getLostImageBlocker(cert);
        if (lost) return alert(lost);
        auditService.log('PRINT_CERTIFICATE', user, `طباعة: ${cert.serial}`, cert.id);
        printElements([certRef.current], `شهادة - ${getRecipientDisplayName(cert)}`);
    };

    /* ── Loading Skeleton ── */
    if (loading) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="skeleton" style={{ height: '56px', borderRadius: '14px' }} />
                <div style={{ display: 'grid', gridTemplateColumns: '7fr 5fr', gap: '20px' }}>
                    <div className="skeleton" style={{ height: '480px', borderRadius: '20px' }} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div className="skeleton" style={{ height: '160px', borderRadius: '20px' }} />
                        <div className="skeleton" style={{ height: '160px', borderRadius: '20px' }} />
                        <div className="skeleton" style={{ height: '120px', borderRadius: '20px' }} />
                    </div>
                </div>
            </div>
        );
    }

    const previewName = getRecipientDisplayName(cert);
    const certData = buildCertificateContext(cert);
    const stage = getApprovalStage(cert);
    const canIssue = stage === STAGE.READY || stage === STAGE.COMPLETE;

    const isFinalOrArchived = cert.status === 'FINAL_APPROVED' || cert.status === 'ARCHIVED';

    const canCorrect = user.role === 'SUPER_ADMIN' && isFinalOrArchived && isFrozen(cert);

    console.log(`[APPROVAL FLOW AUDIT - ApprovalDetails]`, {
        certificateStatus: cert.status,
        assistantSnapshotExists: !!cert.assistantSnapshot,
        managerSnapshotExists: !!cert.managerSnapshot,
        directorSignatureSource: cert.status === 'FINAL_APPROVED' || cert.status === 'ARCHIVED' ? (cert.managerSnapshot?.directorSignature ? 'managerSnapshot' : 'none') : 'hidden',
        stampSource: cert.status === 'FINAL_APPROVED' || cert.status === 'ARCHIVED' ? (cert.managerSnapshot?.stamp ? 'managerSnapshot' : 'none') : 'hidden'
    });

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

            {/* ── Header Bar ── */}
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: '16px',
                padding: '14px 20px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-default)',
                borderRadius: '16px',
                boxShadow: 'var(--shadow-surface)',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <button
                        onClick={() => navigate(-1)}
                        style={{
                            width: 36, height: 36,
                            borderRadius: '10px',
                            border: '1.5px solid var(--border-strong)',
                            background: 'var(--bg-subtle)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer',
                            color: 'var(--text-tertiary)',
                            transition: 'all 0.15s',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-muted)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'var(--bg-subtle)'; e.currentTarget.style.color = 'var(--text-tertiary)'; }}
                    >
                        <ArrowRight size={16} />
                    </button>
                    <div>
                        <h2 style={{ fontSize: 'var(--text-subtitle)', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                            تفاصيل المعاملة #{cert.serial}
                        </h2>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px' }}>
                            {getStatusBadge(cert.status)}
                            <Badge variant={stage.variant} dot>{stage.label}</Badge>
                            {cert.corrections?.length > 0 && <Badge variant="info">مصححة — النسخة {cert.corrections.length + 1}</Badge>}
                        </div>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {canUseLetterhead(user) && (
                    <Button variant="outline" size="sm" onClick={() => setLetterheadOpen(true)} leftIcon={Printer}>
                        طباعة على الورق الرسمي
                    </Button>
                )}
                {canCorrect && (
                    <Button variant="outline" size="sm" onClick={() => setCorrecting(true)} leftIcon={FilePenLine}>
                        تصحيح شهادة معتمدة
                    </Button>
                )}
                {canIssue && (
                    <Button variant="accent" size="sm" onClick={handleIssue} disabled={processing} leftIcon={ShieldCheck}>
                        إصدار نهائي
                    </Button>
                )}
                {isFinalOrArchived && (
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <Button variant="outline" size="sm" onClick={handlePrint} leftIcon={Printer}>
                            طباعة
                        </Button>
                        <Button variant="primary" size="sm" onClick={handleExport} isLoading={exporting} leftIcon={Download}>
                            تنزيل PDF
                        </Button>
                    </div>
                )}
                </div>
            </div>

            {correcting && canCorrect && <CorrectionDialog cert={cert} onClose={() => setCorrecting(false)} onSaved={async () => { await loadCertDetails(); setCorrecting(false); }} />}
            {letterheadOpen && <CertificatePrintDialog certs={[cert]} letterhead onClose={() => setLetterheadOpen(false)} />}

            {cert.legacyCorruptionDetected && (
                <div style={{
                    padding: '14px 20px',
                    background: 'var(--color-danger-bg, #fff5f5)',
                    border: '1.5px dashed var(--color-danger, #e53e3e)',
                    borderRadius: '16px',
                    color: 'var(--color-danger, #e53e3e)',
                    fontSize: 'var(--text-body-sm, 13px)',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    boxShadow: '0 2px 8px rgba(229, 62, 62, 0.08)',
                }}>
                    <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                    <span>تنبيه: هذه المعاملة متأثرة بخلل تاريخي في البيانات (فقدان التوقيع أو الختم). تم تجميد الحالة لمنع تلف البيانات الإضافية.</span>
                </div>
            )}

            {/* ── Split Layout: 7/5 ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '7fr 5fr', gap: '20px', alignItems: 'start' }}>

                {/* LEFT: Certificate Preview */}
                <div style={{ position: 'sticky', top: '80px' }}>
                    <Card>
                        {/* Toolbar */}
                        <div style={{
                            padding: '12px 16px',
                            background: 'var(--bg-subtle)',
                            borderBottom: '1px solid var(--border-default)',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{
                                    width: 8, height: 8, borderRadius: '50%',
                                    background: 'var(--color-success)',
                                    animation: 'spin 2s linear infinite',
                                    animationName: 'pulse',
                                    boxShadow: '0 0 6px var(--color-success-border)',
                                }} />
                                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                                    معاينة المستند المباشر
                                </span>
                            </div>
                            <span style={{
                                fontSize: '10px', fontWeight: 700,
                                color: 'var(--color-primary-600)',
                                background: 'var(--color-success-bg)',
                                border: '1px solid var(--color-success-border)',
                                padding: '2px 10px',
                                borderRadius: '999px',
                                letterSpacing: '0.05em',
                            }}>
                                A4 LANDSCAPE
                            </span>
                        </div>

                        {/* Preview Canvas */}
                        <div
                            ref={previewContainerRef}
                            style={{
                                background: 'var(--bg-page)',
                                minHeight: '360px',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                overflow: 'hidden',
                                position: 'relative',
                                padding: '20px',
                            }}
                        >
                            {/* dot pattern */}
                            <div style={{
                                position: 'absolute', inset: 0,
                                backgroundImage: 'radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)',
                                backgroundSize: '20px 20px',
                                pointerEvents: 'none',
                            }} />
                            <div style={{
                                width: `${(isPortrait ? 793.7 : 1122.5) * scale}px`,
                                height: `${(isPortrait ? 1122.5 : 793.7) * scale}px`,
                                position: 'relative',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                zIndex: 2,
                            }}>
                                <div style={{
                                    transform: `scale(${scale})`,
                                    transformOrigin: 'top left',
                                    width: isPortrait ? '793.7px' : '1122.5px',
                                    height: isPortrait ? '1122.5px' : '793.7px',
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                }}>
                                    <TemplateRenderer
                                        ref={certRef}
                                        template={template}
                                        dataContext={certData}
                                        width={isPortrait ? 793.7 : 1122.5}
                                        settings={getApprovedSettings()}
                                    />
                                </div>
                            </div>
                        </div>
                    </Card>
                </div>

                {/* RIGHT: Info + Timeline + Actions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

                    {/* ── Signatures ── */}
                    <Card>
                        <CardHeader>
                            <h3 style={{ fontSize: 'var(--text-body-sm)', fontWeight: 800, color: 'var(--text-primary)' }}>حالة التوقيعات</h3>
                        </CardHeader>
                        <CardContent><SignatureStatus cert={cert} /></CardContent>
                    </Card>

                    <CorrectionHistory cert={cert} onChanged={loadCertDetails} />

                    {/* ── Metadata ── */}
                    <Card>
                        <CardHeader>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <div style={{
                                    width: 32, height: 32,
                                    borderRadius: '10px',
                                    background: 'var(--color-success-bg)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <FileText size={15} style={{ color: 'var(--color-primary-500)' }} />
                                </div>
                                <h3 style={{ fontSize: 'var(--text-body-sm)', fontWeight: 800, color: 'var(--text-primary)' }}>
                                    بيانات المعاملة
                                </h3>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <div style={{ display: 'flex', flexDirection: 'column' }}>
                                {[
                                    { label: 'اسم صاحب الطلب', value: getRecipientDisplayName(cert) },
                                    { label: 'المناسبة / الموضوع', value: cert.event },
                                    { label: 'التاريخ المطبوع', value: cert.date, mono: true },
                                    { label: 'منشئ المعاملة', value: cert.creatorName || 'مستخدم النظام' },
                                    { label: 'التصميم', value: template ? `${template.name} — إصدار ${template.version || 1}` : '' },
                                    { label: 'الحالة الإجرائية', value: getStatusBadge(cert.status), isNode: true },
                                ].map((row, i, arr) => (
                                    <div
                                        key={row.label}
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            padding: '10px 0',
                                            borderBottom: i < arr.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                                            gap: '16px',
                                        }}
                                    >
                                        <span style={{ fontSize: 'var(--text-label)', color: 'var(--text-muted)', fontWeight: 600, flexShrink: 0 }}>
                                            {row.label}
                                        </span>
                                        {row.isNode ? row.value : (
                                            <span style={{
                                                fontSize: 'var(--text-label)',
                                                fontWeight: 700,
                                                color: 'var(--text-primary)',
                                                textAlign: 'left',
                                                fontFamily: row.mono ? 'monospace' : 'inherit',
                                            }}>
                                                {row.value}
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    {/* ── Timeline ── */}
                    <Card>
                        <CardHeader>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <div style={{
                                    width: 32, height: 32,
                                    borderRadius: '10px',
                                    background: 'var(--color-warning-bg)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <Clock size={15} style={{ color: 'var(--color-warning)' }} />
                                </div>
                                <h3 style={{ fontSize: 'var(--text-body-sm)', fontWeight: 800, color: 'var(--text-primary)' }}>
                                    مسار الموافقات
                                </h3>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <div style={{ position: 'relative' }}>
                                {/* Vertical line */}
                                {(cert.workflowHistory || []).length > 1 && (
                                    <div style={{
                                        position: 'absolute',
                                        right: '15px', top: '28px', bottom: '28px',
                                        width: '2px',
                                        background: 'var(--border-default)',
                                    }} />
                                )}

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                                    {(cert.workflowHistory || []).map((step, idx) => {
                                        const isLast = idx === (cert.workflowHistory.length - 1);
                                        const stageLabels = {
                                            DRAFT:               '📝 صياغة المسودة',
                                            PENDING_APPROVAL:    '📤 رفع للاعتماد',
                                            APPROVED_BY_ASSISTANT:'🔏 تأشير المساعد',
                                            FINAL_APPROVED:      '✅ اعتماد نهائي',
                                            RETURNED_FOR_EDIT:   '⚠️ إعادة للتعديل',
                                            REJECTED:            '❌ رفض نهائي',
                                            ISSUED:              '📜 إصدار نهائي',
                                        };

                                        return (
                                            <div key={idx} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                                                {/* Dot */}
                                                <div style={{
                                                    width: 32, height: 32,
                                                    borderRadius: '50%',
                                                    background: isLast ? 'var(--color-success-bg)' : 'var(--bg-muted)',
                                                    border: `2px solid ${isLast ? 'var(--color-primary-500)' : 'var(--border-default)'}`,
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    flexShrink: 0,
                                                    position: 'relative', zIndex: 2,
                                                }}>
                                                    <div style={{
                                                        width: 8, height: 8, borderRadius: '50%',
                                                        background: isLast ? 'var(--color-primary-500)' : 'var(--border-strong)',
                                                    }} />
                                                </div>

                                                <div style={{ flex: 1, minWidth: 0, paddingTop: '4px' }}>
                                                    <div style={{
                                                        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
                                                        gap: '8px', marginBottom: '4px',
                                                    }}>
                                                        <h4 style={{
                                                            fontSize: 'var(--text-label)', fontWeight: 800,
                                                            color: isLast ? 'var(--color-primary-700)' : 'var(--text-secondary)',
                                                        }}>
                                                            {stageLabels[step.stage] || step.stage}
                                                        </h4>
                                                        <span style={{
                                                            fontSize: 'var(--text-micro)', color: 'var(--text-muted)',
                                                            fontWeight: 600, flexShrink: 0,
                                                        }}>
                                                            {formatApprovalTime(step.timestamp)}
                                                        </span>
                                                    </div>
                                                    <p style={{
                                                        fontSize: 'var(--text-micro)', color: 'var(--text-muted)',
                                                        fontWeight: 600, marginBottom: step.comments ? '6px' : 0,
                                                    }}>
                                                        {step.user}
                                                    </p>
                                                    {step.comments && (
                                                        <div style={{
                                                            padding: '8px 12px',
                                                            background: 'var(--bg-subtle)',
                                                            border: '1px solid var(--border-default)',
                                                            borderRadius: '10px',
                                                            fontSize: 'var(--text-micro)',
                                                            color: 'var(--text-tertiary)',
                                                            fontWeight: 500,
                                                            lineHeight: 1.6,
                                                        }}>
                                                            {step.comments}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* ── Decision Panel ── */}
                    {canTakeDecision() ? (
                        <div style={{
                            background: 'var(--bg-surface)',
                            borderRadius: '20px',
                            border: '1px solid var(--border-default)',
                            boxShadow: 'var(--shadow-modal)',
                            overflow: 'hidden',
                        }}>
                            {/* Panel header */}
                            <div style={{
                                padding: '14px 20px',
                                borderBottom: '1px solid var(--border-default)',
                                display: 'flex', alignItems: 'center', gap: '8px',
                            }}>
                                <Sparkles size={15} style={{ color: 'var(--color-warning)' }} />
                                <span style={{ fontSize: 'var(--text-label)', fontWeight: 800, color: 'var(--color-warning)' }}>
                                    لوحة القرار الإداري
                                </span>
                            </div>

                            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {/* Comments Textarea */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <label style={{
                                        fontSize: 'var(--text-label)', fontWeight: 700,
                                        color: 'var(--text-secondary)',
                                    }}>
                                        الملاحظات والمرئيات (تظهر في السجل):
                                    </label>
                                    <textarea
                                        value={comments}
                                        onChange={e => setComments(e.target.value)}
                                        rows={3}
                                        placeholder="اكتب ملاحظاتك أو سبب الإعادة هنا..."
                                        style={{
                                            width: '100%',
                                            background: 'var(--bg-page)',
                                            border: '1.5px solid var(--border-strong)',
                                            borderRadius: '12px',
                                            padding: '12px 14px',
                                            color: 'var(--text-primary)',
                                            fontSize: 'var(--text-label)',
                                            fontFamily: 'var(--font-sans)',
                                            outline: 'none',
                                            resize: 'vertical',
                                            lineHeight: 1.6,
                                            direction: 'rtl',
                                        }}
                                        onFocus={e => { e.target.style.borderColor = 'var(--color-primary-500)'; e.target.style.boxShadow = '0 0 0 3px var(--border-focus-ring)'; }}
                                        onBlur={e => { e.target.style.borderColor = 'var(--border-strong)'; e.target.style.boxShadow = 'none'; }}
                                    />
                                </div>

                                {/* Secondary actions */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                                    <button
                                        onClick={handleReturnForEdit}
                                        disabled={processing}
                                        style={{
                                            padding: '10px',
                                            borderRadius: '10px',
                                            border: '1.5px solid var(--color-warning-border)',
                                            background: 'var(--color-warning-bg)',
                                            color: 'var(--color-warning)',
                                            fontSize: 'var(--text-label)', fontWeight: 800,
                                            cursor: processing ? 'not-allowed' : 'pointer',
                                            fontFamily: 'var(--font-sans)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                                            transition: 'all 0.15s',
                                        }}
                                        onMouseEnter={e => { if (!processing) { e.currentTarget.style.background = 'var(--color-warning-border)'; }}}
                                        onMouseLeave={e => { e.currentTarget.style.background = 'var(--color-warning-bg)'; }}
                                    >
                                        <AlertTriangle size={13} />
                                        إعادة للتعديل
                                    </button>
                                    <button
                                        onClick={handleReject}
                                        disabled={processing}
                                        style={{
                                            padding: '10px',
                                            borderRadius: '10px',
                                            border: '1.5px solid var(--color-danger-border)',
                                            background: 'var(--color-danger-bg)',
                                            color: 'var(--color-danger)',
                                            fontSize: 'var(--text-label)', fontWeight: 800,
                                            cursor: processing ? 'not-allowed' : 'pointer',
                                            fontFamily: 'var(--font-sans)',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                                            transition: 'all 0.15s',
                                        }}
                                        onMouseEnter={e => { if (!processing) { e.currentTarget.style.background = 'var(--color-danger-border)'; }}}
                                        onMouseLeave={e => { e.currentTarget.style.background = 'var(--color-danger-bg)'; }}
                                    >
                                        <XCircle size={13} />
                                        رفض الطلب
                                    </button>
                                </div>

                                {/* Primary Approve */}
                                <button
                                    onClick={handleApprove}
                                    disabled={processing}
                                    style={{
                                        width: '100%',
                                        padding: '14px',
                                        background: processing ? 'var(--color-primary-300)' : 'linear-gradient(135deg, var(--color-primary-700), var(--color-primary-500))',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '12px',
                                        fontSize: 'var(--text-body-sm)', fontWeight: 900,
                                        cursor: processing ? 'not-allowed' : 'pointer',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                                        boxShadow: processing ? 'none' : 'var(--shadow-brand)',
                                        transition: 'all 0.2s',
                                        fontFamily: 'var(--font-sans)',
                                    }}
                                    onMouseEnter={e => { if (!processing) { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = 'var(--shadow-overlay)'; }}}
                                    onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = processing ? 'none' : 'var(--shadow-brand)'; }}
                                >
                                    {processing ? (
                                        <>
                                            <span style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: 'white', animation: 'spin 0.7s linear infinite', display: 'inline-block' }} />
                                            جارٍ المعالجة...
                                        </>
                                    ) : (
                                        <>
                                            <CheckCircle size={16} />
                                            {user.role === 'ASSISTANT_MANAGER'
                                                ? 'التأشير والرفع للمدير العام'
                                                : 'المصادقة والاعتماد النهائي'
                                            }
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div style={{
                            padding: '24px',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-default)',
                            borderRadius: '20px',
                            textAlign: 'center',
                            boxShadow: 'var(--shadow-card)',
                        }}>
                            <div style={{
                                width: 48, height: 48,
                                borderRadius: '14px',
                                background: 'var(--bg-muted)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                margin: '0 auto 12px',
                            }}>
                                <ShieldCheck size={22} style={{ color: 'var(--text-muted)' }} strokeWidth={1.5} />
                            </div>
                            <h4 style={{ fontSize: 'var(--text-body-sm)', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '8px' }}>
                                القرار الإداري مقفل
                            </h4>
                            <p style={{ fontSize: 'var(--text-caption)', color: 'var(--text-muted)', fontWeight: 500, lineHeight: 1.6 }}>
                                {cert.status === 'FINAL_APPROVED'        && 'هذا المستند معتمد نهائياً ومحمي.'}
                                {cert.status === 'REJECTED'              && 'هذا الطلب مرفوض وملفه مغلق.'}
                                {cert.status === 'DRAFT'                 && 'الطلب لا يزال في مرحلة المسودة.'}
                                {cert.status === 'PENDING_APPROVAL'      && user.role === 'GENERAL_MANAGER' && 'بانتظار تأشير المساعد أولاً.'}
                                {cert.status === 'APPROVED_BY_ASSISTANT' && user.role === 'CREATOR'         && 'بانتظار اعتماد المدير العام.'}
                                {cert.status === 'RETURNED_FOR_EDIT'     && 'أُعيد الطلب للمنشئ للتعديل.'}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Responsive */}
            <style>{`
                @media (max-width: 1024px) {
                    .approval-grid { grid-template-columns: 1fr !important; }
                }
            `}</style>
        </div>
    );
}
