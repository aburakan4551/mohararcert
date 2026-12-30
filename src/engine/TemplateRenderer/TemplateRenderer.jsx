/**
 * 🖼️ TemplateRenderer.jsx
 * The core engine that renders a Smart Template using predefined fields and runtime data.
 * Does NOT allow moving or editing. It simply displays the result.
 *
 * Dynamic Binding System:
 *   All field values are resolved via resolveFieldValue() from FieldEngine.
 *   Fields with a bindingKey read their value from system-settings at render time.
 *   This means: changing identity settings in SystemSettings instantly updates ALL templates.
 */

import React, { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getFieldMeta, resolveFieldValue, resolveDynamicField, getLayerZIndex, formatAddressedName } from '../FieldEngine/FieldEngine';
import { computeCertificateLayout, ensureCertificateFonts } from '../TypographyEngine/certificateLayout';
import { printedTextCss, printedFonts } from '../FormEngine/fieldAppearance';
import { useAuth } from '../../context/AuthContext';
import { isRetiredAsset } from '../../config/retiredAssets';

/* A4 Paper Dimensions at 96dpi */
const A4_LANDSCAPE_W = 1122.5; // 297mm at 96dpi
const A4_LANDSCAPE_H = 793.7;  // 210mm at 96dpi
const A4_PORTRAIT_W  = 793.7;  // 210mm at 96dpi
const A4_PORTRAIT_H  = 1122.5; // 297mm at 96dpi

// Form inputs that duplicate a field already printed by the template itself
const MAPPED_TEMPLATE_FIELDS = {
    recipientName: 'recipient_name',
    reasonText: 'reason',
    issueDate: 'date',
    certificateNumber: 'serial_number'
};

// Keeps forms like "جهوده/ا" and "له/لها" on one line instead of breaking after the slash
const keepSlashedWords = (text) => String(text).split(/([^\s/]{1,20}\/[^\s/]{1,20})/).map((part, i) => (
    i % 2 ? <span key={i} style={{ whiteSpace: 'nowrap' }}>{part}</span> : part
));

const TemplateRenderer = forwardRef(({ template, dataContext, width = 800, settings: customSettings, letterhead = false }, ref) => {
    const containerRef = useRef(null);
    const textNodes = useRef({});
    const [layout, setLayout] = useState({});
    const [fontsReady, setFontsReady] = useState('');

    let authSettings = null;
    try {
        const auth = useAuth();
        authSettings = auth ? auth.settings : null;
    } catch (e) {
        // Safe fallback in headless off-screen exports
    }
    const settings = customSettings || authSettings || {};

    // Orientation-aware sizing
    const orientation = template?.orientation || 'portrait';
    const isPortrait = orientation === 'portrait';
    const BASE_WIDTH = isPortrait ? A4_PORTRAIT_W : A4_LANDSCAPE_W;
    const aspectRatio = isPortrait ? (A4_PORTRAIT_W / A4_PORTRAIT_H) : (A4_LANDSCAPE_W / A4_LANDSCAPE_H);
    const height = width / aspectRatio;
    const BASE_HEIGHT = BASE_WIDTH / aspectRatio;

    // The page is always laid out at its real A4 size and zoomed as a whole, so line
    // breaks in a small preview are exactly those of the exported PDF.
    const viewScale = width / BASE_WIDTH;
    const scale = 1;

    // ── Resolve fields for the current page ───────────────────────────────
    // Multi-page: for single-page preview just use page 0
    const pageFields = (template?.pages?.length > 0 && template.pages[0]?.fields) || template?.fields || [];
    // Official paper: no certificate title, and the remaining texts share its space
    const activeFields = letterhead ? pageFields.filter(f => f.fieldId !== 'certificate_title') : pageFields;

    const fieldKey = (field, idx) => field._uid || String(idx);
    const getTextValue = (field, meta) => {
        const value = resolveFieldValue(field, meta, dataContext, settings);
        if (value && field.nameFormat === 'addressed' && !dataContext?.recipient_verbatim) {
            return formatAddressedName(value, settings.official_titles || settings.prefixes);
        }
        return value || `[${meta.label}]`;
    };

    const autoFitFields = activeFields
        .map((field, idx) => ({ field, key: fieldKey(field, idx), meta: getFieldMeta(field.fieldId) }))
        .filter(({ field, meta }) => field.autoFit && !field.hidden && (meta?.type === 'text' || meta?.type === 'textarea'));
    const layoutSignature = JSON.stringify(autoFitFields.map(({ field, meta }) => [field, getTextValue(field, meta)]));

    const usedFonts = [...activeFields, ...printedFonts(dataContext?.formFields)];
    const fontSignature = usedFonts.map(f => `${f.fontWeight || ''} ${f.fontFamily || ''}`).join('|');
    useEffect(() => {
        let alive = true;
        ensureCertificateFonts(usedFonts).then(() => { if (alive) setFontsReady(fontSignature); });
        return () => { alive = false; };
    }, [fontSignature]);

    useLayoutEffect(() => {
        const items = autoFitFields
            .map(({ field, key, meta }) => ({ field, key, node: textNodes.current[key], baseSize: field.fontSize || meta.defaultFontSize }))
            .filter(i => i.node);
        setLayout(items.length ? computeCertificateLayout(items, BASE_HEIGHT, letterhead) : {});
    }, [layoutSignature, fontsReady, BASE_HEIGHT, letterhead]);

    if (!template) {
        return (
            <div style={{ width, height, background: 'var(--bg-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                لا يوجد قالب محدد
            </div>
        );
    }

    return (
        <div
            ref={(node) => {
                containerRef.current = node;
                if (typeof ref === 'function') ref(node);
                else if (ref) ref.current = node;
            }}
            id="certificate-print-wrapper"
            data-orientation={orientation}
            data-locked={['FINAL_APPROVED', 'ARCHIVED', 'DESIGN'].includes(dataContext?.status) ? undefined : 'true'}
            style={{
                width: `${width}px`,
                height: `${height}px`,
                position: 'relative',
                background: '#ffffff',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-card)',
                direction: 'rtl',
                userSelect: 'none',
                // Keep the paper independent from the app's light/dark theme
                colorScheme: 'light',
                color: '#111111'
            }}
        >
        <div style={{
            position: 'absolute', top: 0, left: 0,
            width: `${BASE_WIDTH}px`, height: `${BASE_HEIGHT}px`,
            transform: viewScale === 1 ? 'none' : `scale(${viewScale})`,
            transformOrigin: 'top left'
        }}>
            {/* Background Image — supports both background (base64) and backgroundUrl */}
            {/* letterhead: the paper already carries the logo and decorations, so print text and signatures only */}
            {!letterhead && (template.background || template.backgroundUrl) && (
                <img
                    src={template.background || template.backgroundUrl}
                    alt="Template Background"
                    style={{
                        position: 'absolute',
                        top: 0, left: 0,
                        width: '100%', height: '100%',
                        objectFit: 'fill',
                        zIndex: 0,
                        pointerEvents: 'none'
                    }}
                />
            )}

            {/* Dynamic Fields */}
            {activeFields.map((field, idx) => {
                const meta = getFieldMeta(field.fieldId);
                if (!meta) return null;
                if (field.hidden) return null;

                // ── Unified value resolution via FieldEngine ──────────────
                const value = resolveFieldValue(field, meta, dataContext, settings);
                const key = fieldKey(field, idx);
                const fitted = field.autoFit ? layout[key] : null;

                // Base positioning style
                const baseStyle = {
                    position: 'absolute',
                    top: fitted?.top !== undefined ? `${fitted.top}px` : `${field.y}%`,
                    left: `${field.x}%`,
                    transform: `translate(-50%, -50%) rotate(${field.rotation || 0}deg)`,
                    opacity: field.opacity || 1,
                    zIndex: getLayerZIndex(field),
                };

                // ── Render Text or Textarea ───────────────────────────────
                if (meta.type === 'text' || meta.type === 'textarea') {
                    const fontSize = fitted?.fontSize || (field.fontSize || meta.defaultFontSize) * scale;
                    const letterSpacing = field.letterSpacing ? `${field.letterSpacing * scale}px` : 'normal';
                    const displayValue = getTextValue(field, meta);
                    return (
                        <div key={key} ref={node => { textNodes.current[key] = node; }} style={{
                            ...baseStyle,
                            ...(field.autoFit ? { overflowWrap: 'break-word', textWrap: 'balance' } : null),
                            color: field.color || meta.defaultColor,
                            fontFamily: field.fontFamily || meta.defaultFontFamily,
                            fontWeight: field.fontWeight || meta.defaultWeight,
                            fontSize: `${fontSize}px`,
                            textAlign: field.align || 'center',
                            whiteSpace: 'pre-wrap',
                            width: field.width ? `${field.width * scale}px` : '100%',
                            lineHeight: field.lineHeight || 1.6,
                            letterSpacing: letterSpacing
                        }}>
                            {field.underline ? (
                                <span style={{
                                    display: 'inline-block',
                                    lineHeight: 1.4,
                                    paddingBottom: '2px',
                                    borderBottom: `2.5px solid ${field.underlineColor || field.color || meta.defaultColor}`
                                }}>{displayValue}</span>
                            ) : (field.autoFit ? keepSlashedWords(displayValue) : displayValue)}
                        </div>
                    );
                }

                // ── Render Image (Signature/Stamp/Seal) ───────────────────
                if (meta.type === 'image') {
                    const imgWidth  = (field.width  || meta.defaultWidth)  * scale;
                    const imgHeight = (field.height || meta.defaultHeight) * scale;

                    if (!value || isRetiredAsset(value)) return null; // Don't render empty image zones or removed files

                    return (
                        <img
                            key={field._uid || idx}
                            src={value}
                            alt={meta.label}
                            style={{
                                ...baseStyle,
                                width: `${imgWidth}px`,
                                height: `${imgHeight}px`,
                                objectFit: 'contain'
                            }}
                        />
                    );
                }

                // ── Render QR Code ────────────────────────────────────────
                if (meta.type === 'qr') {
                    const qrSize = (field.width || meta.defaultWidth) * scale;
                    if (!value) return null;
                    return (
                        <div key={field._uid || idx} style={{ ...baseStyle, background: '#fff', padding: '4px', borderRadius: '8px' }}>
                            <QRCodeSVG value={value} size={qrSize} />
                        </div>
                    );
                }

                return null;
            })}

            {/* Dynamic Form Fields Overlay */}
            {(dataContext?.formFields || []).map((field) => {
                const printedAs = MAPPED_TEMPLATE_FIELDS[field.certificateMapping];
                if (printedAs && dataContext?.[printedAs] && activeFields.some(f => f.fieldId === printedAs && !f.hidden)) return null;

                const isDynamic = ['signer_name', 'signer_title', 'approver_name', 'approver_title', 'signature_1', 'signature_2', 'signature_3', 'official_stamp'].includes(field.dynamicType || field.name);
                
                let value = '';
                if (isDynamic) {
                    value = resolveDynamicField(field.dynamicType || field.name, dataContext, settings);
                } else {
                    const valuesSource = dataContext?.formValues || dataContext || {};
                    value = valuesSource[field.name] ?? '';
                }

                if (!value) return null;

                const baseW = isPortrait ? 793.7 : 1122.5;
                const baseH = isPortrait ? 1122.5 : 793.7;

                const pctX = (field.x / baseW) * 100;
                const pctY = (field.y / baseH) * 100;
                const pctW = (field.width / baseW) * 100;
                const pctH = (field.height / baseH) * 100;

                const isImageField = field.type === 'signature' || field.type === 'stamp' || field.type === 'image';

                if (isImageField) {
                    return (
                        <img
                            key={field.id}
                            src={value}
                            alt={field.label}
                            style={{
                                position: 'absolute',
                                left: `${pctX}%`,
                                top: `${pctY}%`,
                                width: `${pctW}%`,
                                height: `${pctH}%`,
                                objectFit: 'contain',
                                zIndex: getLayerZIndex(field)
                            }}
                        />
                    );
                }

                // Font size scaling (base 14px, or if field height is taller we can scale slightly)
                const fontSize = 14 * scale;

                return (
                    <div
                        key={field.id}
                        style={{
                            position: 'absolute',
                            left: `${pctX}%`,
                            top: `${pctY}%`,
                            width: `${pctW}%`,
                            height: `${pctH}%`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-start',
                            textAlign: 'right',
                            color: '#1e293b', // Sleek dark slate color for premium print look
                            fontFamily: 'Cairo, sans-serif',
                            fontSize: `${fontSize}px`,
                            fontWeight: 700,
                            whiteSpace: 'pre-wrap',
                            overflow: 'hidden',
                            zIndex: getLayerZIndex(field),
                            direction: 'rtl',
                            ...printedTextCss(field)
                        }}
                    >
                        {value}
                    </div>
                );
            })}
        </div>
        </div>
    );
});

export default TemplateRenderer;
