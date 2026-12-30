/**
 * Colours, fonts and alignment of certificate texts, with a live preview.
 * Every save adds a template version. The approved model is never overwritten: saving from it
 * creates a separate custom design. Approved certificates carry their own copy and do not change.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, History } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { templateService, auditService } from '../services/db';
import TemplateRenderer from '../engine/TemplateRenderer/TemplateRenderer';
import TextStyleControls from '../components/TextStyleControls';
import { isProtectedTemplate, templateFields, withFields, copyTemplate, isTextField } from '../engine/DesignEngine/templateDesign';
import { formatApprovalTime } from '../engine/ApprovalEngine/approvalState';
import { Card, CardContent } from '../ui/cards/Card';
import { Button } from '../ui/components/Button';
import PageHeader from '../ui/layouts/PageHeader';

const SAMPLES = {
    short: { label: 'نص قصير', recipient_name: 'الأستاذ / سعد الحربي', reason: 'نظير جهوده المتميزة في خدمة المستفيدين.' },
    normal: { label: 'نص متوسط', recipient_name: 'الأستاذة / نورة بنت عبدالله الشمري', reason: 'نظيراً لجهودها المميزة في تطوير الخدمات الصحية بالمنطقة والتي ساهمت في رفع مستوى رضا المستفيدين وتحسين جودة البيانات.' },
    long: { label: 'نص طويل', recipient_name: 'الدكتور / عبدالرحمن بن عبدالعزيز بن محمد بن سليمان آل إبراهيم العتيبي', reason: 'نظيراً لجهوده المميزة في قيادة فرق العمل الميدانية وتطوير إجراءات السلامة وتدريب الكوادر الصحية، ومشاركته في إعداد الخطط التشغيلية والأدلة الإرشادية المعتمدة، وحرصه الدائم على رفع مستوى الخدمة المقدمة للمستفيدين في جميع مرافق المنطقة، وما أبداه من التزام وتعاون مثمر مع كافة الإدارات.' }
};

export default function CertificateDesigner() {
    const { id } = useParams();
    const { user } = useAuth();
    const navigate = useNavigate();
    const [templates, setTemplates] = useState([]);
    const [fields, setFields] = useState([]);
    const [activeUid, setActiveUid] = useState('');
    const [sample, setSample] = useState('normal');
    const [copyName, setCopyName] = useState('');
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [width, setWidth] = useState(700);
    const previewRef = useRef(null);

    const template = templates.find(t => t.id === id) || null;
    const isProtected = isProtectedTemplate(template);
    const saved = useMemo(() => templateFields(template), [template]);
    const dirty = JSON.stringify(saved) !== JSON.stringify(fields);

    const load = async () => {
        const list = (await templateService.getAll()) || [];
        setTemplates(list);
        return list;
    };
    useEffect(() => { load(); }, []);
    useEffect(() => {
        if (!templates.length) return;
        if (!template) {
            navigate(`/design/${(templates.find(t => t.isOfficial) || templates[0]).id}`, { replace: true });
            return;
        }
        setFields(saved);
        setActiveUid(uid => (saved.some(f => f._uid === uid) ? uid : saved.find(isTextField)?._uid || ''));
        setCopyName(`${template.name} - تصميم مخصص`);
    }, [template, templates.length]);

    useEffect(() => {
        const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
        if (previewRef.current) ro.observe(previewRef.current);
        return () => ro.disconnect();
    }, []);
    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const confirmLeave = () => !dirty || window.confirm('لديك تغييرات غير محفوظة. هل تريد تركها؟');

    const handleSave = async () => {
        setSaving(true);
        try {
            if (isProtected) {
                if (!copyName.trim()) throw new Error('أدخل اسم التصميم المخصص');
                const created = await templateService.create(copyTemplate(template, copyName.trim(), user.id, fields));
                await auditService.log('TEMPLATE_DESIGN', user, `إنشاء تصميم مخصص «${created.name}» من «${template.name}»`, created.id);
                setFields(saved); // the approved model stays as it is
                await load();
                navigate(`/design/${created.id}`);
                setMessage(`أُنشئ التصميم «${created.name}» بالإصدار 1. النموذج المعتمد لم يتغير.`);
            } else {
                const { fields: f, pages } = withFields(template, fields);
                const updated = await templateService.update(template.id, { fields: f, ...(pages ? { pages } : null), changelog: note.trim() || 'تعديل الألوان والخطوط والمحاذاة' });
                await load();
                setMessage(`حُفظ الإصدار ${updated.version}. الشهادات المعتمدة أو المرفوعة سابقاً تبقى على إصدارها.`);
            }
            setNote('');
        } catch (e) {
            alert('تعذر الحفظ: ' + e.message);
        } finally {
            setSaving(false);
        }
    };

    const label = { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--text-micro)', fontWeight: 800, color: 'var(--text-secondary)' };
    const input = { padding: '8px 10px', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', fontWeight: 600, width: '100%' };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <PageHeader title="تخصيص تصميم الشهادة" subtitle="ألوان النصوص والخطوط والمحاذاة مع معاينة مباشرة. كل حفظ ينشئ إصداراً جديداً." />

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(270px, 330px) minmax(0, 1fr)', gap: '16px', alignItems: 'start' }}>
                <Card>
                    <CardContent style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <label style={label}>القالب
                            <select value={id || ''} onChange={e => { if (confirmLeave()) { setMessage(''); navigate(`/design/${e.target.value}`); } }} style={input}>
                                {templates.map(t => <option key={t.id} value={t.id}>{t.name} — إصدار {t.version || 1}</option>)}
                            </select>
                        </label>

                        <TextStyleControls fields={fields} original={saved} activeUid={activeUid} onSelect={setActiveUid}
                            onChange={next => { setMessage(''); setFields(next); }} />

                        <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {isProtected ? (
                                <label style={label}>
                                    <span>هذا هو النموذج المعتمد من المدير العام ولا يُعدَّل. تُحفظ تغييراتك في تصميم مستقل باسم:</span>
                                    <input value={copyName} onChange={e => setCopyName(e.target.value)} style={input} />
                                </label>
                            ) : (
                                <label style={label}>وصف التغيير (اختياري)
                                    <input value={note} onChange={e => setNote(e.target.value)} style={input} />
                                </label>
                            )}
                            <Button variant="primary" size="sm" leftIcon={Save} onClick={handleSave} disabled={!dirty || saving}>
                                {isProtected ? 'حفظ كتصميم مخصص' : `حفظ كإصدار ${(template?.version || 1) + 1}`}
                            </Button>
                            {message && <div role="status" style={{ fontSize: 'var(--text-micro)', fontWeight: 700, color: 'var(--color-success)' }}>{message}</div>}
                        </div>

                        {(template?.versionHistory || []).length > 0 && (
                            <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <strong style={{ ...label, flexDirection: 'row', alignItems: 'center' }}><History size={14} /> الإصدارات السابقة</strong>
                                <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    {[...template.versionHistory].reverse().map((v, i) => (
                                        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: 'var(--text-micro)', color: 'var(--text-muted)', fontWeight: 600 }}>
                                            <span>إصدار {v.version} — {formatApprovalTime(v.updatedAt)}</span>
                                            <Button size="xs" variant="ghost" onClick={() => { if (confirmLeave()) { setFields(v.fields || []); setMessage(`يُعرض الإصدار ${v.version}. احفظ لاعتماده كإصدار جديد.`); } }}>عرض واستعادة</Button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <div style={{ position: 'sticky', top: '80px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: 'var(--text-micro)', fontWeight: 800, color: 'var(--text-muted)' }}>المعاينة المباشرة{dirty ? ' — تغييرات غير محفوظة' : ''}</span>
                        <span style={{ flex: 1 }} />
                        {Object.entries(SAMPLES).map(([key, s]) => <Button key={key} size="xs" variant={sample === key ? 'secondary' : 'ghost'} onClick={() => setSample(key)}>{s.label}</Button>)}
                    </div>
                    <div ref={previewRef} style={{ width: '100%', overflow: 'hidden', border: '1px solid var(--border-default)' }}>
                        {template && fields.length > 0 && (
                            <TemplateRenderer template={withFields(template, fields)} width={width}
                                dataContext={{ status: 'DESIGN', ...SAMPLES[sample], recipient_verbatim: true, certificate_title: 'شهادة شكر وتقدير', serial_number: '202600001', date: new Date().toLocaleDateString('ar-SA', { dateStyle: 'long' }) }} />
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
