import React, { useId, useState } from 'react';
import { resolveDynamicField } from '../engine/FieldEngine/FieldEngine';
import {
    isCustomized, isDynamicField, isImageField, overridesOf, placeholderOf, sampleValue,
    textCss, inputBoxCss, dynamicBoxCss, dynamicTextCss
} from '../engine/FormEngine/fieldAppearance';

/**
 * One form field inside its positioned box. The designer's canvas, the preview and the published form all
 * draw fields with this component, so what is designed is what is filled in.
 * `design`: not editable; `sample` shows an example value in it.
 */
export default function FormFieldView({ field, scale, settings, value = '', onChange, design = false, sample = false }) {
    const uid = useId();
    const [focused, setFocused] = useState(false);

    if (isDynamicField(field)) return <DynamicField field={field} scale={scale} settings={settings} design={design} />;

    const shown = design ? (sample ? sampleValue(field) : '') : value;
    // An empty input is dressed as its placeholder, so both texts are formatted separately in every input type
    const part = shown === '' ? 'placeholder' : 'value';
    const multiline = field.type === 'textarea';
    const { lineHeight, ...text } = textCss(field, part, scale, design);
    const placeholder = placeholderOf(field);

    const props = {
        id: uid,
        value: shown,
        required: field.required,
        'aria-label': field.showLabel ? undefined : field.label,
        'aria-describedby': field.helpText ? `${uid}-help` : undefined,
        className: `form-field-input${part === 'placeholder' && overridesOf(field, 'placeholder').color ? ' has-placeholder-color' : ''}`,
        onChange: e => onChange?.(e.target.value),
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
        style: {
            width: '100%', height: '100%', outline: 'none', direction: 'rtl', transition: design ? 'none' : 'all 0.15s',
            ...inputBoxCss(field, scale, focused, design),
            ...text,
            ...(multiline ? { lineHeight, resize: 'none' } : null)
        }
    };

    const control = multiline ? <textarea {...props} placeholder={placeholder} />
        : field.type === 'select' ? (
            <select {...props}>
                <option value="">{placeholder}</option>
                {(field.options || []).map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
        )
        : field.type === 'date' ? <input {...props} type="date" />
        : <input {...props} type={field.type === 'number' ? 'number' : 'text'} placeholder={placeholder} />;

    return (
        // React 18 passes the attribute through only as a string
        <div {...(design ? { inert: '' } : null)} style={{ position: 'relative', width: '100%', height: '100%' }}>
            {field.showLabel && (
                <label htmlFor={uid} data-part="label" style={{ position: 'absolute', bottom: '100%', insetInline: 0, paddingBottom: `${4 * scale}px`, direction: 'rtl', display: 'block', ...textCss(field, 'label', scale, true) }}>
                    {field.label}{field.required ? ' *' : ''}
                </label>
            )}
            {control}
            {field.helpText && (
                <div id={`${uid}-help`} data-part="help" style={{ position: 'absolute', top: '100%', insetInline: 0, paddingTop: `${3 * scale}px`, direction: 'rtl', whiteSpace: 'pre-wrap', ...textCss(field, 'help', scale, true) }}>
                    {field.helpText}
                </div>
            )}
        </div>
    );
}

function DynamicField({ field, scale, settings, design }) {
    const value = resolveDynamicField(field.dynamicType || field.name, design ? { status: 'DESIGN' } : {}, settings);
    const box = { width: '100%', height: '100%', boxSizing: 'border-box', ...dynamicBoxCss(field, scale) };

    if (!isImageField(field)) return <div style={{ ...box, ...dynamicTextCss(field, scale) }}>{value || `[${field.label}]`}</div>;
    if (value) return <img src={value} alt={field.label} draggable={false} style={{ ...box, objectFit: 'contain' }} />;
    const missing = <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 800 }}>{field.label}{design ? ' (غير متوفر)' : ' (بعد الاعتماد)'}</span>;
    return isCustomized(field, 'box') ? <div style={box}>{missing}</div> : missing;
}
