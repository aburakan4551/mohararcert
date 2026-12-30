import React, { useEffect, useRef, useState } from 'react';
import { AlignRight, AlignCenter, AlignLeft, RotateCcw, Underline, Minus, Plus, Undo2, Copy } from 'lucide-react';
import { FORM_FONTS } from '../config/certificateFonts';
import {
    LIMITS, MIN_WIDTH, MIN_HEIGHT, clamp, parseHex, weightIn, textPartsOf, isPartShown, isCustomized, isDynamicField,
    effectiveOf, placeholderOf, setPart, resetPart, resetAppearance, applyToFields, resizeField, neededHeight, contrastOf
} from '../engine/FormEngine/fieldAppearance';
import { Button } from '../ui/components/Button';

const PART_LABELS = { label: 'العنوان', value: 'النص المدخل', placeholder: 'النص التوضيحي', help: 'النص المساعد' };
const WEIGHT_LABELS = { 400: 'عادي', 500: 'متوسط', 700: 'عريض' };
const ALIGN_LABELS = { right: ['يمين', AlignRight], center: ['وسط', AlignCenter], left: ['يسار', AlignLeft] };
const SWATCHES = ['#0f172a', '#475569', '#006b47', '#0fa958', '#1f3a5f', '#1e88e5', '#7a6a2f', '#b91c1c', '#ffffff'];
const DEFAULT_SIZES = { signature: [140, 70], stamp: [110, 110], title: [180, 35] };

/** Arabic digits and the Arabic decimal mark are accepted too. */
const toNumber = (text) => {
    const latin = String(text).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,،]/g, '.').trim();
    return latin === '' ? NaN : Number(latin);
};

/** Typed values apply while they are in range; leaving the box corrects the rest. */
function NumberInput({ label, value, limits, unit = '', onChange }) {
    const [min, max, step] = limits;
    const [draft, setDraft] = useState(null);
    // The shown default is stored too once it is typed: from then on it is the designer's choice
    const applied = useRef(null);
    const round = (n) => Math.round(n * 100) / 100;
    const commit = (n) => { if (Number.isFinite(n)) { const next = round(clamp(n, limits)); if (next !== applied.current) { applied.current = next; onChange(next); } } };
    const nudge = (by) => { setDraft(null); applied.current = null; commit(value + by); };
    const typed = draft === null ? value : toNumber(draft);
    const outside = draft !== null && !(typed >= min && typed <= max);

    return (
        <div className="fa-field">
            <span>{label}{unit && <small> ({unit})</small>}</span>
            <div className="fa-number" data-invalid={outside || undefined}>
                <button type="button" aria-label={`زيادة ${label}`} disabled={value >= max} onClick={() => nudge(step)}><Plus size={12} /></button>
                <input type="text" inputMode="decimal" aria-label={label} aria-invalid={outside} value={draft ?? round(value)}
                    onChange={e => { setDraft(e.target.value); const n = toNumber(e.target.value); if (n >= min && n <= max) commit(n); }}
                    onBlur={() => { if (draft !== null) commit(typed); setDraft(null); applied.current = null; }}
                    onKeyDown={e => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? step : -step); }
                    }} />
                <button type="button" aria-label={`إنقاص ${label}`} disabled={value <= min} onClick={() => nudge(-step)}><Minus size={12} /></button>
            </div>
            {outside && <small role="alert" className="fa-error">من {min} إلى {max}</small>}
        </div>
    );
}

function ColorInput({ label, value, onChange }) {
    const [draft, setDraft] = useState(null);
    const invalid = draft !== null && !parseHex(draft);
    return (
        <div className="fa-field">
            <span>{label}</span>
            <div className="fa-color">
                <input type="color" aria-label={label} value={value} onChange={e => { setDraft(null); onChange(e.target.value); }} />
                <input type="text" dir="ltr" maxLength={7} spellCheck={false} aria-label={`${label} – كود HEX`} aria-invalid={invalid} data-invalid={invalid || undefined}
                    value={draft ?? value.toUpperCase()}
                    onChange={e => { setDraft(e.target.value); const hex = parseHex(e.target.value); if (hex && e.target.value.replace('#', '').length === 6) onChange(hex); }}
                    onBlur={() => { const hex = draft !== null && parseHex(draft); if (hex && hex !== value) onChange(hex); setDraft(null); }}
                    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            </div>
            <div className="fa-swatches">
                {SWATCHES.map(c => <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={value.toLowerCase() === c} style={{ background: c }} onClick={() => { setDraft(null); onChange(c); }} />)}
            </div>
            {invalid && <small role="alert" className="fa-error">كود غير صحيح، مثال: ‎#0F172A</small>}
        </div>
    );
}

function Choice({ label, options, value, onChange }) {
    return (
        <div className="fa-field">
            <span>{label}</span>
            <div className="fa-choice" role="group" aria-label={label}>
                {options.map(({ id, text, Icon, disabled, title, style }) => (
                    <button key={id} type="button" aria-pressed={id === value} disabled={disabled} title={title} style={style} onClick={() => onChange(id)}>
                        {Icon && <Icon size={14} />}{text}
                    </button>
                ))}
            </div>
        </div>
    );
}

const Section = ({ title, summary, open, disabled, children }) => (
    <details className="fa-section" open={open}>
        <summary><b>{title}</b><small>{summary}</small></summary>
        <fieldset disabled={disabled}>{children}</fieldset>
    </details>
);

/**
 * «تنسيق ومظهر الحقل»: everything about the look of the selected field.
 * onChange(field) replaces this field; onChangeAll(fields) replaces the list (applying one look to many).
 */
export default function FieldAppearanceEditor({ field, fields, selectedIds, page, disabled, part, onPartChange, onChange, onChangeAll }) {
    const [scope, setScope] = useState({ text: true, box: true, size: false, dynamic: false });
    const [undo, setUndo] = useState(null);
    // The offer to undo ends with the next change of any kind
    useEffect(() => { if (undo && undo.after !== fields) setUndo(null); }, [fields, undo]);

    const parts = textPartsOf(field);
    const text = parts.length > 0 && effectiveOf(field, part);
    const box = effectiveOf(field, 'box');
    const shown = isPartShown(field, part);
    const offText = disabled || !shown;
    const setText = (changes) => onChange(setPart(field, part, changes));
    const setBox = (changes) => onChange(setPart(field, 'box', changes));
    const setSize = (size) => onChange(resizeField(field, size, page));
    // A colour alone would stay invisible on fields that have no frame or background yet
    const setBorderColor = (borderColor) => setBox({ borderColor, ...(box.borderWidth === 0 ? { borderWidth: 1 } : null) });
    const setBackground = (background) => setBox({ background, ...(box.opacity === 0 ? { opacity: 100 } : null) });

    const some = selectedIds.length > 1;
    const changeAll = (next) => { onChangeAll(next); setUndo({ before: fields, after: next, count: next.filter((f, i) => f !== fields[i]).length }); };
    const applyAll = () => changeAll(applyToFields(fields, field, { ...scope, ids: some ? selectedIds : null }, page).map((f, i) => (JSON.stringify(f) === JSON.stringify(fields[i]) ? fields[i] : f)));

    const needed = neededHeight(field);
    const [defaultW, defaultH] = isDynamicField(field) ? DEFAULT_SIZES[field.type] || DEFAULT_SIZES.title : [200, 42];
    const font = text && FORM_FONTS.find(f => f.id === text.font);
    const oneLine = part === 'value' && !isDynamicField(field) && field.type !== 'textarea';

    return (
        <section className="fa" dir="rtl" aria-label="تنسيق ومظهر الحقل">
            <header>
                <h4>تنسيق ومظهر الحقل</h4>
                {isCustomized(field) && <span className="fa-badge">منسّق</span>}
            </header>

            {parts.length === 0 && <p className="fa-note">هذا العنصر صورة، فلا ينطبق عليه تنسيق النصوص.</p>}
            {parts.length > 1 && (
                <div className="fa-parts" role="tablist" aria-label="الجزء المراد تنسيقه">
                    {parts.map(p => (
                        <button key={p} type="button" role="tab" aria-selected={p === part} onClick={() => onPartChange(p)}>
                            {PART_LABELS[p]}{isCustomized(field, p) && <i aria-label="منسّق" />}
                        </button>
                    ))}
                </div>
            )}

            {part === 'label' && parts.includes('label') && (
                <label className="fa-check"><input type="checkbox" checked={!!field.showLabel} disabled={disabled} onChange={e => onChange({ ...field, showLabel: e.target.checked })} /> إظهار العنوان فوق الحقل</label>
            )}
            {part === 'placeholder' && parts.includes('placeholder') && field.type !== 'date' && (
                <label className="fa-field"><span>النص التوضيحي داخل الحقل الفارغ</span>
                    <input type="text" aria-label="محتوى النص التوضيحي" disabled={disabled} value={field.placeholder || ''} placeholder={placeholderOf({ ...field, placeholder: '' }).trim() || 'مثال: اكتب الاسم الرباعي'} onChange={e => onChange({ ...field, placeholder: e.target.value })} />
                </label>
            )}
            {part === 'placeholder' && parts.includes('placeholder') && field.type === 'date' && <p className="fa-note">نص صيغة التاريخ يضعه المتصفح، ويمكن تنسيق شكله فقط.</p>}
            {part === 'help' && parts.includes('help') && (
                <label className="fa-field"><span>النص المساعد أسفل الحقل</span>
                    <textarea rows={2} aria-label="محتوى النص المساعد" disabled={disabled} value={field.helpText || ''} placeholder="مثال: كما هو مسجل في الهوية الوطنية" onChange={e => onChange({ ...field, helpText: e.target.value })} />
                </label>
            )}
            {text && !shown && (
                <p className="fa-note" role="status">
                    {part === 'label' ? 'العنوان غير ظاهر فوق الحقل حالياً. فعّل إظهاره لتنسيقه.' : 'اكتب النص أولاً ليظهر في النموذج ثم نسّقه.'}
                </p>
            )}

            {text && (
                <>
                    <Section open title="١. الخط والنص" summary={`${font.label} · ${text.size} · ${WEIGHT_LABELS[weightIn(text.font, text.weight)]}`} disabled={offText}>
                        <label className="fa-field"><span>نوع الخط</span>
                            <select aria-label="نوع الخط" value={text.font} style={{ fontFamily: font.value }} onChange={e => setText({ font: e.target.value })}>
                                {FORM_FONTS.map(f => <option key={f.id} value={f.id} style={{ fontFamily: f.value }}>{f.label}</option>)}
                            </select>
                        </label>
                        <NumberInput key={`size-${field.id}-${part}`} label="حجم الخط" unit="بكسل" value={text.size} limits={LIMITS.size} onChange={size => setText({ size })} />
                        <Choice label="سماكة الخط" value={weightIn(text.font, text.weight)} onChange={weight => setText({ weight })}
                            options={Object.keys(WEIGHT_LABELS).map(Number).map(w => ({ id: w, text: WEIGHT_LABELS[w], disabled: !font.files[w], title: font.files[w] ? undefined : `خط ${font.label} لا يحتوي على وزن متوسط`, style: { fontFamily: font.value, fontWeight: w } }))} />
                        <label className="fa-check"><input type="checkbox" checked={text.underline} onChange={e => setText({ underline: e.target.checked })} /><Underline size={14} /> تسطير النص</label>
                    </Section>

                    <Section title="٢. الألوان" summary={<i className="fa-dot" style={{ background: text.color }} />} disabled={offText}>
                        <ColorInput key={`color-${field.id}-${part}`} label={`لون ${PART_LABELS[part]}`} value={text.color} onChange={color => setText({ color })} />
                        {shown && isCustomized(field) && contrastOf(field, part) < 3 && <p role="alert" className="fa-warning">التباين ضعيف بين لون النص وخلفيته، وقد تصعب قراءته.</p>}
                    </Section>
                </>
            )}

            <Section title={`${text ? '٣. ' : ''}${text ? 'المحاذاة والمسافات' : 'المسافات'}`} summary={text ? ALIGN_LABELS[text.align][0] : ''} disabled={disabled}>
                {text && (
                    <fieldset disabled={!shown}>
                        <Choice label="محاذاة النص" value={text.align} onChange={align => setText({ align })} options={Object.entries(ALIGN_LABELS).map(([id, [label, Icon]]) => ({ id, text: label, Icon }))} />
                        {!(part === 'placeholder' && field.type !== 'textarea') && (
                            <>
                                <NumberInput key={`line-${field.id}-${part}`} label="ارتفاع الأسطر" unit="مضاعف حجم الخط" value={text.lineHeight} limits={LIMITS.lineHeight} onChange={lineHeight => setText({ lineHeight })} />
                                {oneLine && <p className="fa-note">هذا الحقل من سطر واحد، فيظهر أثر ارتفاع الأسطر في الشهادة عند التفاف النص.</p>}
                            </>
                        )}
                    </fieldset>
                )}
                <div className="fa-two">
                    <NumberInput key={`px-${field.id}`} label="مسافة الجانبين" unit="بكسل" value={box.paddingX} limits={LIMITS.paddingX} onChange={paddingX => setBox({ paddingX })} />
                    <NumberInput key={`py-${field.id}`} label="أعلى وأسفل" unit="بكسل" value={box.paddingY} limits={LIMITS.paddingY} onChange={paddingY => setBox({ paddingY })} />
                </div>
            </Section>

            <Section title={`${text ? '٤. ' : ''}الحدود والخلفية`} summary={<><i className="fa-dot" style={{ background: box.opacity ? box.background : 'transparent' }} /><i className="fa-dot" style={{ background: box.borderWidth ? box.borderColor : 'transparent' }} /></>} disabled={disabled}>
                <ColorInput key={`bg-${field.id}`} label="لون الخلفية" value={box.background} onChange={setBackground} />
                <NumberInput key={`op-${field.id}`} label="كثافة الخلفية" unit="٪، والصفر شفاف" value={box.opacity} limits={LIMITS.opacity} onChange={opacity => setBox({ opacity })} />
                <ColorInput key={`bc-${field.id}`} label="لون الإطار" value={box.borderColor} onChange={setBorderColor} />
                <div className="fa-two">
                    <NumberInput key={`bw-${field.id}`} label="سماكة الإطار" unit="بكسل" value={box.borderWidth} limits={LIMITS.borderWidth} onChange={borderWidth => setBox({ borderWidth })} />
                    <NumberInput key={`br-${field.id}`} label="استدارة الزوايا" unit="بكسل" value={box.radius} limits={LIMITS.radius} onChange={radius => setBox({ radius })} />
                </div>
            </Section>

            <Section title={`${text ? '٥. ' : ''}الأبعاد`} summary={<bdi dir="ltr">{field.width} × {field.height}</bdi>} disabled={disabled}>
                <div className="fa-two">
                    <NumberInput key={`w-${field.id}`} label="العرض" unit="بكسل" value={field.width} limits={[MIN_WIDTH, Math.floor(page.width), 1]} onChange={width => setSize({ width })} />
                    <NumberInput key={`h-${field.id}`} label="الارتفاع" unit="بكسل" value={field.height} limits={[MIN_HEIGHT, Math.floor(page.height), 1]} onChange={height => setSize({ height })} />
                </div>
                {needed > field.height && (
                    <p role="alert" className="fa-warning">النص أكبر من ارتفاع الحقل. <button type="button" onClick={() => setSize({ height: needed })}>ملاءمة الارتفاع ({needed})</button></p>
                )}
                <button type="button" className="fa-link" onClick={() => setSize({ width: defaultW, height: defaultH })}>الأبعاد الافتراضية <bdi dir="ltr">({defaultW} × {defaultH})</bdi></button>
            </Section>

            {!disabled && (
                <>
                    <div className="fa-actions">
                        {parts.length > 1 && <Button size="xs" variant="outline" leftIcon={RotateCcw} disabled={!isCustomized(field, part)} onClick={() => onChange(resetPart(field, part))}>استعادة «{PART_LABELS[part]}»</Button>}
                        <Button size="xs" variant="outline" leftIcon={RotateCcw} disabled={!isCustomized(field)} onClick={() => onChange(resetAppearance(field))}>استعادة التنسيق الافتراضي</Button>
                    </div>

                    <details className="fa-section">
                        <summary><b>تنسيق موحد</b><small>{some ? `للمحدد (${selectedIds.length})` : 'لجميع الحقول'}</small></summary>
                        <fieldset>
                            <p className="fa-note">ينقل تنسيق هذا الحقل إلى {some ? 'الحقول المحددة' : 'بقية الحقول'}، دون تغيير الأسماء أو الربط أو المحتوى.</p>
                            {[['text', 'تنسيق النصوص'], ['box', 'الخلفية والإطار والمسافات'], ['size', 'العرض والارتفاع'], ['dynamic', 'يشمل الحقول الديناميكية']]
                                .filter(([k]) => k !== 'text' || parts.length > 0)
                                .map(([k, label]) => <label key={k} className="fa-check"><input type="checkbox" checked={scope[k]} onChange={e => setScope(s => ({ ...s, [k]: e.target.checked }))} /> {label}</label>)}
                            <div className="fa-actions">
                                <Button size="xs" variant="primary" leftIcon={Copy} disabled={fields.length < 2 || !(scope.text || scope.box || scope.size)} onClick={applyAll}>{some ? 'تطبيق على الحقول المحددة' : 'تطبيق على جميع الحقول'}</Button>
                                <Button size="xs" variant="ghost" leftIcon={RotateCcw} disabled={!fields.some(f => isCustomized(f))} onClick={() => changeAll(fields.map(f => (f.appearance ? resetAppearance(f) : f)))}>استعادة الافتراضي للجميع</Button>
                            </div>
                        </fieldset>
                    </details>
                    {undo && undo.after === fields && (
                        <p role="status" className="fa-undo">تغيّر تنسيق {undo.count} من الحقول. <button type="button" onClick={() => { onChangeAll(undo.before); setUndo(null); }}><Undo2 size={12} /> تراجع</button></p>
                    )}
                    <p className="fa-note">{text ? 'على الشهادة المطبوعة ينتقل تنسيق «النص المدخل» فقط' : 'التوقيع والختم يُطبعان على الشهادة كما هما'}، أما الخلفية والإطار فتخص شاشة التعبئة.</p>
                </>
            )}
        </section>
    );
}
