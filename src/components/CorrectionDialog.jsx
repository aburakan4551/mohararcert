import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Save, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { dbService } from '../services/db';
import TemplateRenderer from '../engine/TemplateRenderer/TemplateRenderer';
import { buildCertificateContext, getApprovedRenderSettings, resolveCertificateTemplate } from '../engine/CertificateView/certificateView';
import { CORRECTABLE, readCorrectable, readFormInputs, readStyles, applyCorrection, currentRevision } from '../engine/CertificateView/correction';
import { isTextField } from '../engine/DesignEngine/templateDesign';
import TextStyleControls from './TextStyleControls';
import { Button } from '../ui/components/Button';

const LONG = ['certificate_header_text', 'reasonText', 'certificate_closing_text'];

/** System administrator only. Saving keeps the certificate approved and issued; no new signature is requested. */
export default function CorrectionDialog({ cert, onClose, onSaved }) {
    const { settings } = useAuth();
    const original = useMemo(() => ({ values: readCorrectable(cert), form: readFormInputs(cert), styles: readStyles(cert) }), [cert]);
    const [values, setValues] = useState(original.values);
    const [formValues, setFormValues] = useState(Object.fromEntries(original.form.map(f => [f.name, f.value])));
    const [styles, setStyles] = useState(original.styles);
    const [activeUid, setActiveUid] = useState(original.styles.find(isTextField)?._uid || '');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [width, setWidth] = useState(700);
    const boxRef = useRef(null);

    useEffect(() => {
        const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
        ro.observe(boxRef.current);
        return () => ro.disconnect();
    }, []);

    const input = { values, formValues, styles };
    let result = { cert, changes: [] }, problem = '';
    try { result = applyCorrection(cert, input); } catch (e) { problem = e.message; }

    const titles = [...new Set([...(cert.approvedSnapshot.settings.official_titles || []), ...(settings?.official_titles || []), original.values.prefix])].filter(Boolean);

    const close = () => { if (!result.changes.length || window.confirm('لديك تصحيحات غير محفوظة. هل تريد تركها؟')) onClose(); };
    const handleSave = async () => {
        setSaving(true);
        try {
            await dbService.correct(cert.id, input, { reason, expectedRevision: currentRevision(cert) });
            await onSaved();
        } catch (e) {
            alert(e.message);
            setSaving(false);
        }
    };

    const label = { display: 'flex', flexDirection: 'column', gap: '5px', fontSize: 'var(--text-micro)', fontWeight: 800, color: 'var(--text-secondary)' };
    const box = { padding: '8px 10px', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', fontWeight: 600, width: '100%' };
    const set = (key) => (e) => setValues(v => ({ ...v, [key]: e.target.value }));

    return createPortal(
        <div role="dialog" aria-modal="true" aria-label="تصحيح شهادة معتمدة" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg-page)', display: 'flex', flexDirection: 'column', direction: 'rtl', fontFamily: 'var(--font-sans)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 20px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-default)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>تصحيح شهادة معتمدة #{cert.serial}</strong>
                <span style={{ flex: 1, fontSize: 'var(--text-micro)', fontWeight: 700, color: 'var(--text-muted)' }}>تبقى الشهادة معتمدة بتوقيعاتها الحالية، وتُحفظ النسخة السابقة في سجل التصحيحات.</span>
                <Button size="sm" variant="primary" leftIcon={Save} onClick={handleSave} isLoading={saving} disabled={!!problem || !result.changes.length}>حفظ التصحيح</Button>
                <Button size="sm" variant="outline" leftIcon={X} onClick={close}>إغلاق</Button>
            </div>
            <div style={{ flex: 1, overflow: 'hidden', display: 'grid', gridTemplateColumns: '380px minmax(0, 1fr)' }}>
                <div style={{ overflowY: 'auto', padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px', borderLeft: '1px solid var(--border-default)', background: 'var(--bg-surface)' }}>
                    {Object.entries(CORRECTABLE).filter(([key]) => !(key === 'prefix' && cert.nameVerbatim)).map(([key, text]) => (
                        <label key={key} style={label}>{key === 'recipientName' && cert.nameVerbatim ? 'اسم المستفيد ولقبه (يُطبع كما يُكتب)' : text}
                            {key === 'prefix' ? (
                                <select name={key} value={values[key]} onChange={set(key)} style={box}>
                                    <option value="">بدون</option>
                                    {titles.map(t => <option key={t} value={t}>{t}</option>)}
                                </select>
                            ) : LONG.includes(key)
                                ? <textarea name={key} rows={key === 'reasonText' ? 5 : 2} value={values[key]} onChange={set(key)} style={{ ...box, resize: 'vertical' }} />
                                : <input name={key} value={values[key]} onChange={set(key)} style={box} />}
                        </label>
                    ))}
                    {original.form.map(f => (
                        <label key={f.name} style={label}>{f.label}
                            <input name={`form-${f.name}`} value={formValues[f.name]} onChange={e => setFormValues(v => ({ ...v, [f.name]: e.target.value }))} style={box} />
                        </label>
                    ))}
                    <details style={{ borderTop: '1px solid var(--border-default)', paddingTop: '12px' }}>
                        <summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: 'var(--text-label)', color: 'var(--text-primary)', marginBottom: '12px' }}>تصحيح التنسيق (هذه الشهادة فقط)</summary>
                        <TextStyleControls fields={styles} original={original.styles} activeUid={activeUid} onSelect={setActiveUid} onChange={setStyles} />
                    </details>
                    <label style={{ ...label, borderTop: '1px solid var(--border-default)', paddingTop: '12px' }}>سبب التصحيح (يظهر في السجل)
                        <input name="reason" value={reason} onChange={e => setReason(e.target.value)} style={box} />
                    </label>
                </div>
                <div style={{ overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {problem && <div role="alert" style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-danger-bg)', color: 'var(--color-danger)', fontWeight: 700, fontSize: 'var(--text-label)' }}>{problem}</div>}
                    <div ref={boxRef} style={{ width: '100%', flexShrink: 0, overflow: 'hidden', border: '1px solid var(--border-default)' }}>
                        <TemplateRenderer template={resolveCertificateTemplate(result.cert)} dataContext={buildCertificateContext(result.cert)} settings={getApprovedRenderSettings(result.cert, settings)} width={width} />
                    </div>
                    {result.changes.length > 0 && <ChangeList changes={result.changes} />}
                </div>
            </div>
        </div>,
        document.body
    );
}

export function ChangeList({ changes }) {
    return (
        <div data-testid="changes" style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--text-micro)', color: 'var(--text-secondary)' }}>
            {changes.map((c, i) => (
                <div key={i} style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--bg-subtle)', overflowWrap: 'anywhere' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{c.label}</strong>
                    <div>السابق: {c.from || '—'}</div>
                    <div>الجديد: {c.to || '—'}</div>
                </div>
            ))}
        </div>
    );
}
