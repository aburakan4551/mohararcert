import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Copy, Download, Lock, Paintbrush } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { templateService, auditService } from '../../../services/db';
import { matchesReference } from '../../../services/templateLock';
import TemplateRenderer from '../../../engine/TemplateRenderer/TemplateRenderer';
import { ExportEngine } from '../../../engine/StudioEngine/ExportEngine';
import { getFieldMeta } from '../../../engine/FieldEngine/FieldEngine';
import { templateFields, copyTemplate } from '../../../engine/DesignEngine/templateDesign';
import { findCertificateFont } from '../../../config/certificateFonts';
import { Card } from '../../cards/Card';
import { Button } from '../../components/Button';

const SAMPLE = {
    status: 'DESIGN',
    recipient_name: 'ياسر بن سلمان المطيري', certificate_title: 'شهادة شكر وتقدير',
    reason: 'لمشاركتكم المتميزة في نجاح مبادرة التحول الرقمي وحوكمة البيانات لوزارة الصحة.', serial_number: '202600888'
};
const ALIGN = { right: 'يمين', center: 'وسط', left: 'يسار' };

/** Read-only page shown by the template studio for the Director General's approved model. */
export default function ProtectedTemplateView({ template }) {
    const { user, settings } = useAuth();
    const navigate = useNavigate();
    const boxRef = useRef(null);
    const [width, setWidth] = useState(700);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
        ro.observe(boxRef.current);
        return () => ro.disconnect();
    }, []);

    const run = async (action) => {
        setBusy(true);
        try { await action(); } catch (e) { alert(e.message); } finally { setBusy(false); }
    };
    const handleCopy = () => run(async () => {
        const copy = await templateService.create(copyTemplate(template, `${template.name} - نسخة`, user.id));
        await auditService.log('TEMPLATE_DESIGN', user, `إنشاء نسخة مستقلة «${copy.name}» من «${template.name}»`, copy.id);
        navigate(`/design/${copy.id}`);
    });
    const handleExport = () => run(() => ExportEngine.exportHeadless(template, SAMPLE, settings, { filename: `${template.name}.pdf`, format: 'pdf' }));

    const cell = { padding: '8px 10px', textAlign: 'right', fontSize: 'var(--text-micro)', color: 'var(--text-primary)', whiteSpace: 'nowrap' };
    const intact = matchesReference(template);

    return (
        <div data-testid="protected-template" style={{ minHeight: '100vh', background: 'var(--bg-page)', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', direction: 'rtl', fontFamily: 'var(--font-sans)' }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <Button size="sm" variant="outline" leftIcon={ArrowRight} onClick={() => navigate('/studio')}>العودة للقوالب</Button>
                <h1 style={{ fontSize: 'var(--text-subtitle)', fontWeight: 900, color: 'var(--text-primary)', flex: 1 }}>{template.name} — إصدار {template.version || 1}</h1>
                <Button size="sm" variant="outline" leftIcon={Download} onClick={handleExport} disabled={busy}>تصدير نموذج PDF</Button>
                <Button size="sm" variant="outline" leftIcon={Copy} onClick={handleCopy} disabled={busy}>إنشاء نسخة مستقلة</Button>
                <Button size="sm" variant="primary" leftIcon={Paintbrush} onClick={() => navigate(`/design/${template.id}`)}>تخصيص تصميم الشهادة</Button>
            </div>

            <div role="note" style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '12px 16px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', border: '1px solid var(--color-warning-border)', color: 'var(--text-primary)', fontSize: 'var(--text-label)', fontWeight: 700 }}>
                <Lock size={18} style={{ flexShrink: 0, color: 'var(--color-warning)' }} />
                <div>
                    <p>نموذج المدير العام المعتمد — للقراءة فقط. يمكن استخدامه في الإصدار والطباعة والتصدير، ولا يمكن تعديله أو حذفه.</p>
                    <p style={{ marginTop: '4px', color: intact ? 'var(--color-success)' : 'var(--color-danger)' }}>
                        {intact ? 'مطابق للتصميم المرجعي المعتمد.' : 'تنبيه: عُدّل هذا النموذج قبل قفله، ويختلف عن التصميم المرجعي. راجعه قبل الاستخدام.'}
                    </p>
                </div>
            </div>

            <div ref={boxRef} style={{ width: '100%', maxWidth: '1122px', alignSelf: 'center', overflow: 'hidden', border: '1px solid var(--border-default)' }}>
                <TemplateRenderer template={template} dataContext={SAMPLE} width={width} />
            </div>

            <Card>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead><tr style={{ background: 'var(--bg-subtle)' }}>{['العنصر', 'الخط', 'الحجم', 'اللون', 'المحاذاة', 'الموضع %', 'الأبعاد'].map(h => <th key={h} style={{ ...cell, fontWeight: 800 }}>{h}</th>)}</tr></thead>
                        <tbody>
                            {templateFields(template).map(f => (
                                <tr key={f._uid} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                                    <td style={{ ...cell, fontWeight: 700 }}>{getFieldMeta(f.fieldId)?.label || f.fieldId}</td>
                                    <td style={cell}>{f.fontFamily ? findCertificateFont(f.fontFamily)?.label || f.fontFamily : '—'}</td>
                                    <td style={cell}>{f.fontSize || '—'}</td>
                                    <td style={cell}>{f.color ? <><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: f.color, verticalAlign: 'middle', marginInlineEnd: 6 }} />{f.color}</> : '—'}</td>
                                    <td style={cell}>{f.fontSize ? ALIGN[f.align || 'center'] : '—'}</td>
                                    <td style={cell} dir="ltr">{f.x}, {f.y}</td>
                                    <td style={cell} dir="ltr">{f.width} × {f.height}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Card>
        </div>
    );
}
