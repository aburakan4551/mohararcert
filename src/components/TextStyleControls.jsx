import React from 'react';
import { AlignRight, AlignCenter, AlignLeft, RotateCcw } from 'lucide-react';
import { getFieldMeta } from '../engine/FieldEngine/FieldEngine';
import { CERTIFICATE_FONTS, findCertificateFont } from '../config/certificateFonts';
import { isTextField, styleField, resetField, contrastOnWhite } from '../engine/DesignEngine/templateDesign';
import { Button } from '../ui/components/Button';

const LABELS = {
    certificate_title: 'عنوان الشهادة', certificate_header_text: 'نص المقدمة', recipient_name: 'اسم المستفيد', reason: 'نص الشكر',
    certificate_closing_text: 'نص الخاتمة', wishes_text: 'نص الخاتمة', general_manager_title: 'مسمى المدير العام', general_manager_name: 'اسم المدير العام',
    serial_number: 'الرقم التسلسلي', date: 'التاريخ'
};
const SWATCHES = ['#006b47', '#111111', '#1f3a5f', '#7a6a2f', '#5b1f2a', '#444444'];

/** Colour, font, size, weight, alignment and underline of one certificate text at a time. */
export default function TextStyleControls({ fields, original, activeUid, onSelect, onChange }) {
    const active = fields.find(f => f._uid === activeUid);
    const meta = active && getFieldMeta(active.fieldId);
    const change = (changes) => onChange(styleField(fields, activeUid, changes));

    const label = { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: 'var(--text-micro)', fontWeight: 800, color: 'var(--text-secondary)' };
    const input = { padding: '8px 10px', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface)', color: 'var(--text-primary)', fontFamily: 'var(--font-sans)', fontWeight: 600, width: '100%' };
    const font = active && findCertificateFont(active.fontFamily);
    const color = active?.color || meta?.defaultColor || '#111111';
    const size = Math.round(active?.fontSize || meta?.defaultFontSize || 20);
    const isBold = active ? !(['normal', 'bold'].includes(active.fontWeight) ? active.fontWeight === 'normal' : Number(active.fontWeight || (meta?.defaultWeight === 'normal' ? 400 : 700)) < 600) : true;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div role="tablist" aria-label="النص" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {fields.filter(isTextField).map(f => (
                    <Button key={f._uid} role="tab" aria-selected={f._uid === activeUid} size="xs" variant={f._uid === activeUid ? 'primary' : 'outline'} onClick={() => onSelect(f._uid)}>
                        {LABELS[f.fieldId] || getFieldMeta(f.fieldId).label}
                    </Button>
                ))}
            </div>

            {active && (
                <>
                    <div style={label}>اللون
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input type="color" aria-label="لون النص" value={color} onChange={e => change({ color: e.target.value })} style={{ width: 44, height: 34, padding: 2, border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', background: 'none', cursor: 'pointer' }} />
                            {SWATCHES.map(c => (
                                <button key={c} type="button" aria-label={`لون ${c}`} onClick={() => change({ color: c })}
                                    style={{ width: 24, height: 24, borderRadius: '50%', background: c, cursor: 'pointer', border: color === c ? '3px solid var(--color-primary-500)' : '1px solid var(--border-strong)' }} />
                            ))}
                        </div>
                        {contrastOnWhite(color) < 3 && <span role="alert" style={{ color: 'var(--color-danger)' }}>اللون فاتح وقد لا يُقرأ على الورق الأبيض.</span>}
                    </div>

                    <label style={label}>الخط
                        <select aria-label="الخط" value={font?.value || active.fontFamily || ''} onChange={e => change({ fontFamily: e.target.value })} style={input}>
                            {!font && <option value={active.fontFamily || ''}>{active.fontFamily || meta.defaultFontFamily} (الحالي)</option>}
                            {CERTIFICATE_FONTS.map(f => <option key={f.name} value={f.value}>{f.label}</option>)}
                        </select>
                    </label>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <label style={label}>الحجم: {size}
                            <input type="range" aria-label="حجم الخط" min="10" max="60" value={size} onChange={e => change({ fontSize: Number(e.target.value) })} style={{ accentColor: 'var(--color-primary-600)' }} />
                        </label>
                        <div style={label}>السماكة
                            <div style={{ display: 'flex', gap: '4px' }}>
                                <Button size="xs" variant={isBold ? 'outline' : 'primary'} aria-pressed={!isBold} onClick={() => change({ fontWeight: 400 })}>عادي</Button>
                                <Button size="xs" variant={isBold ? 'primary' : 'outline'} aria-pressed={isBold} onClick={() => change({ fontWeight: 700 })}>عريض</Button>
                            </div>
                        </div>
                    </div>

                    <div style={label}>المحاذاة
                        <div style={{ display: 'flex', gap: '4px' }}>
                            {[['right', 'يمين', AlignRight], ['center', 'وسط', AlignCenter], ['left', 'يسار', AlignLeft]].map(([value, text, Icon]) => (
                                <Button key={value} size="xs" variant={(active.align || 'center') === value ? 'primary' : 'outline'} aria-pressed={(active.align || 'center') === value} leftIcon={Icon} onClick={() => change({ align: value })}>{text}</Button>
                            ))}
                        </div>
                    </div>

                    <label style={{ ...label, flexDirection: 'row', alignItems: 'center' }}>
                        <input type="checkbox" checked={!!active.underline} onChange={e => change({ underline: e.target.checked })} /> تسطير
                    </label>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <Button size="xs" variant="ghost" leftIcon={RotateCcw} onClick={() => onChange(resetField(fields, activeUid, original))}>استعادة هذا النص</Button>
                        <Button size="xs" variant="ghost" onClick={() => onChange(fields.filter(isTextField).reduce((acc, f) => styleField(acc, f._uid, { fontFamily: active.fontFamily }), fields))}>تطبيق الخط على كل النصوص</Button>
                    </div>
                </>
            )}
        </div>
    );
}
