/**
 * Automatic text fitting for certificates. Works on real DOM measurements taken at the
 * fixed A4 base size, so preview, print and PDF all wrap text identically.
 */

import { designFontFaceCss } from '../../config/certificateFonts.js';

if (typeof document !== 'undefined' && !document.getElementById('certificate-design-fonts')) {
    const style = document.createElement('style');
    style.id = 'certificate-design-fonts';
    style.textContent = designFontFaceCss();
    document.head.appendChild(style);
}

const FLOW_GAP = 8;
const SPREAD_MAX_GAP = 40;
const FLOW_MIN_SCALE = 0.3;
const FONT_SAMPLE = 'شهادة شكر وتقدير 0123';

const WEIGHTS = { normal: 400, bold: 700 };

/** Resolves once the fonts of the given text fields are usable (never rejects: fallbacks still render). */
export const ensureCertificateFonts = async (fields = []) => {
    if (typeof document === 'undefined' || !document.fonts) return;
    const load = Promise.all([
        ...[...new Set([
            "700 24px 'Cairo Certificate'",
            ...fields.filter(f => f.fontFamily).map(f => `${WEIGHTS[f.fontWeight] || f.fontWeight || 700} 24px ${f.fontFamily}`)
        ])].map(font => document.fonts.load(font, FONT_SAMPLE).catch(() => {})),
        document.fonts.ready
    ]).catch(() => {});
    await Promise.race([load, new Promise(res => setTimeout(res, 5000))]);
};

const heightAt = (node, fontSize) => {
    node.style.fontSize = `${fontSize}px`;
    return node.offsetHeight;
};

/**
 * @param {Array<{key, node, field, baseSize}>} items  text fields having autoFit
 * @param {number} pageHeight
 * @param {boolean} [spread]  share the free height evenly between the flow fields (font sizes unchanged)
 * @returns {Object} key → { fontSize, top }  (top = centre of the field in px; flow fields only)
 */
export const computeCertificateLayout = (items, pageHeight, spread = false) => {
    const result = {};

    items.forEach(item => {
        const min = Math.min(item.field.minFontSize || item.baseSize * 0.5, item.baseSize);
        let size = item.baseSize;
        while (size > min && heightAt(item.node, size) > (item.field.height || Infinity)) {
            size = Math.max(min, size - 0.5);
        }
        heightAt(item.node, size);
        result[item.key] = { fontSize: size };
    });

    const flow = items.filter(i => i.field.flow).sort((a, b) => a.field.y - b.field.y);
    if (flow.length === 0) return result;

    const limit = (Math.min(...flow.map(i => i.field.flowLimit || 100)) / 100) * pageHeight;
    const topLimit = (Math.max(...flow.map(i => i.field.flowTop || 0)) / 100) * pageHeight;

    for (let scale = 1; ; scale -= 0.02) {
        const gap = FLOW_GAP * scale;
        const sized = flow.map(({ key, node, field }) => {
            const fontSize = result[key].fontSize * scale;
            return { key, field, fontSize, h: heightAt(node, fontSize) };
        });

        // Preferred: the designer's positions, each field pushed down by the one above it
        let cursor = -Infinity;
        let tops = sized.map(({ field, h }) => {
            const top = Math.max((field.y / 100) * pageHeight - Math.min(h, field.height || h) / 2, cursor);
            cursor = top + h + gap;
            return top;
        });

        // Too long for that: pack the block and centre it in the space available
        if (cursor - gap > limit) {
            const total = sized.reduce((sum, f) => sum + f.h + gap, -gap);
            const free = limit - topLimit - total;
            if (free < 0 && scale > FLOW_MIN_SCALE) continue;
            cursor = topLimit + Math.max(0, free / 2);
            tops = sized.map(({ h }) => {
                const top = cursor;
                cursor += h + gap;
                return top;
            });
        }

        if (spread && flow.every(i => i.field.flowTop)) {
            const text = sized.reduce((sum, f) => sum + f.h, 0);
            const free = limit - topLimit - text;
            // Half a gap above and below the block, a full one between its lines
            const even = Math.max(gap, Math.min(SPREAD_MAX_GAP, free / sized.length));
            cursor = topLimit + Math.max(0, (free - even * (sized.length - 1)) / 2);
            tops = sized.map(({ h }) => {
                const top = cursor;
                cursor += h + even;
                return top;
            });
        }

        sized.forEach((f, i) => { result[f.key] = { fontSize: f.fontSize, top: tops[i] + f.h / 2 }; });
        return result;
    }
};
