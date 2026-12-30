/**
 * pdfExport.js
 *
 * All exports go through captureCleanCanvas() which:
 *  1. Clones the certificate element (class: certificate-wrapper)
 *  2. Places it in an off-screen container with natural A4 dimensions
 *  3. Strips any CSS transform / scale that the preview adds
 *  4. Captures with html2canvas at 3× scale (~300 DPI)
 *  5. Embeds the result in a jsPDF A4-landscape document
 *
 * This guarantees that print == preview == PDF regardless of the
 * browser zoom level or the on-screen scale factor.
 */
import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'
import { ensureCertificateFonts } from '../engine/TypographyEngine/certificateLayout'
import { printFontFaceCss } from '../config/certificateFonts'

const A4_PORTRAIT_W_MM  = 210
const A4_PORTRAIT_H_MM  = 297
const A4_LANDSCAPE_W_MM = 297
const A4_LANDSCAPE_H_MM = 210

/**
 * Resolves orientation from element's data-orientation attribute or its child.
 * Defaults to 'portrait' for backward compatibility with old templates.
 */
/** TemplateRenderer marks every certificate that has no final approval. */
function assertUnlocked(elements) {
    if (elements.filter(Boolean).some(el => el.dataset?.locked || el.querySelector('[data-locked]'))) {
        throw new Error('التصدير والطباعة متاحان بعد اعتماد المدير العام فقط')
    }
}

function resolveOrientation(element) {
    const attr = element.dataset?.orientation
        || element.querySelector('[data-orientation]')?.dataset?.orientation
        || 'portrait'
    return attr === 'landscape' ? 'landscape' : 'portrait'
}

/**
 * captureCleanCanvas
 *
 * Creates an off-screen, unscaled copy of the certificate element,
 * captures it at 3× resolution, then tears down the clone.
 *
 * @param {HTMLElement} originalElement  – the .certificate-wrapper node
 * @returns {Promise<HTMLCanvasElement>}
 */
async function captureCleanCanvas(originalElement) {
    await ensureCertificateFonts()
    const orientation = resolveOrientation(originalElement)
    const isPortrait = orientation === 'portrait'
    const cssW = isPortrait ? '210mm' : '297mm'
    const cssH = isPortrait ? '297mm' : '210mm'

    const wrapper = document.createElement('div')
    wrapper.style.cssText = [
        'position:fixed',
        'top:-9999px',
        'left:-9999px',
        `width:${cssW}`,
        `height:${cssH}`,
        'background:#fff',
        'overflow:hidden',
        'direction:rtl',
    ].join(';')

    // Deep clone preserves inline styles, images (base64), etc.
    const clone = originalElement.cloneNode(true)
    // Remove any scale/transform that the preview wrapper may have added
    clone.style.transform = 'none'
    clone.style.margin = '0'
    clone.style.width = cssW
    clone.style.height = cssH

    wrapper.appendChild(clone)
    document.body.appendChild(wrapper)

    try {
        return await html2canvas(clone, {
            scale: 3,       // ≈ 300 DPI at 96 dpi screen
            useCORS: true,
            allowTaint: true,
            backgroundColor: '#ffffff',
            logging: false,
        })
    } finally {
        document.body.removeChild(wrapper)
    }
}

/** Build a jsPDF from a canvas and save */
function canvasToPDF(canvas, filename, orientation = 'portrait') {
    const isPortrait = orientation === 'portrait'
    const w = isPortrait ? A4_PORTRAIT_W_MM : A4_LANDSCAPE_W_MM
    const h = isPortrait ? A4_PORTRAIT_H_MM : A4_LANDSCAPE_H_MM
    const imgData = canvas.toDataURL('image/jpeg', 0.98)
    const pdf = new jsPDF({ orientation: isPortrait ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' })
    pdf.addImage(imgData, 'JPEG', 0, 0, w, h)
    pdf.save(filename)
}

/* ──────────────────────────────────────────────────────────────── */

/**
 * Export a single certificate element to PDF.
 * @param {HTMLElement} element  – .certificate-wrapper DOM node
 * @param {string}      filename
 */
export async function exportSinglePDF(element, filename = 'شهادة.pdf') {
    assertUnlocked([element])
    const orientation = resolveOrientation(element)
    const canvas = await captureCleanCanvas(element)
    canvasToPDF(canvas, filename, orientation)
}

/**
 * Export multiple certificate elements into one merged PDF.
 * @param {HTMLElement[]} elements
 * @param {string}        filename
 * @param {Function}      onProgress  – (done, total) => void
 */
export async function exportMergedPDF(elements, filename = 'شهادات.pdf', onProgress) {
    assertUnlocked(elements)
    // Use orientation from the first valid element
    const firstEl = elements.find(Boolean)
    const orientation = firstEl ? resolveOrientation(firstEl) : 'portrait'
    const isPortrait = orientation === 'portrait'
    const w = isPortrait ? A4_PORTRAIT_W_MM : A4_LANDSCAPE_W_MM
    const h = isPortrait ? A4_PORTRAIT_H_MM : A4_LANDSCAPE_H_MM

    const pdf = new jsPDF({ orientation: isPortrait ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' })

    for (let i = 0; i < elements.length; i++) {
        const el = elements[i]
        if (!el) continue
        const canvas = await captureCleanCanvas(el)
        const imgData = canvas.toDataURL('image/jpeg', 0.95)
        if (i > 0) pdf.addPage()
        pdf.addImage(imgData, 'JPEG', 0, 0, w, h)
        onProgress?.(i + 1, elements.length)
    }
    pdf.save(filename)
}

/**
 * Export multiple certificates as individual PDF files.
 * @param {Array<{element, name, serial}>} items
 * @param {Function} onProgress
 */
export async function exportSeparatePDFs(items, onProgress) {
    for (let i = 0; i < items.length; i++) {
        const { element, name, serial } = items[i]
        if (!element) continue
        const orientation = resolveOrientation(element)
        const canvas = await captureCleanCanvas(element)
        canvasToPDF(canvas, `شهادة-${name || serial || i + 1}.pdf`, orientation)
        onProgress?.(i + 1, items.length)
        // Brief pause to avoid overwhelming the browser
        await new Promise(r => setTimeout(r, 300))
    }
}

/**
 * printElements – open a clean popup window and print one or more
 * certificate elements with zero CSS transform or scaling.
 *
 * @param {HTMLElement[]} elements  – array of .certificate-wrapper nodes
 * @param {string}        title
 */
export function printElements(elements, title = 'طباعة الشهادة') {
    assertUnlocked(elements)
    // Determine orientation from first valid element
    const firstEl = elements.find(Boolean)
    const orientation = firstEl ? resolveOrientation(firstEl) : 'portrait'
    const isPortrait = orientation === 'portrait'
    const pageSize = isPortrait ? 'A4 portrait' : 'A4 landscape'
    const cssW = isPortrait ? '210mm' : '297mm'
    const cssH = isPortrait ? '297mm' : '210mm'

    const printContent = elements
        .filter(Boolean)
        .map(el => el.outerHTML)
        .join('<div style="page-break-after:always"></div>')

    const w = window.open('', '_blank', 'width=1200,height=800')
    w.document.write(`
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
          <meta charset="UTF-8">
          <title>${title}</title>
          <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;800;900&family=Amiri:ital,wght@0,400;0,700;1,400&display=swap" rel="stylesheet">
          <style>
            ${printFontFaceCss(window.location.origin)}
            @page { size: ${pageSize}; margin: 0; }
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              font-family: 'Cairo', sans-serif;
              direction: rtl;
              background: white;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .certificate-a4,
            .certificate-wrapper {
              width: ${cssW} !important;
              height: ${cssH} !important;
              position: relative !important;
              overflow: hidden !important;
              transform: none !important;
              page-break-after: always;
            }
          </style>
        </head>
        <body>${printContent}</body>
        </html>
    `)
    w.document.close()
    // Wait for fonts and base64 images to render
    setTimeout(() => { w.focus(); w.print() }, 900)
}

/**
 * printCertificatePages – print rendered certificates (any preview zoom), one per page and in
 * order, from a hidden frame. Resolves once the browser's print dialog has been handed the job.
 */
export async function printCertificatePages(nodes, title = 'طباعة الشهادات') {
    if (!nodes.length) throw new Error('لا توجد شهادات للطباعة')
    assertUnlocked(nodes)
    await ensureCertificateFonts()

    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.dataset.printFrame = 'true'
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0'
    document.body.appendChild(frame)

    const doc = frame.contentDocument
    doc.open()
    doc.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><base href="${window.location.origin}/">
        <style>
            @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;800;900&family=Amiri:wght@400;700&family=Tajawal:wght@400;700&display=swap');
            ${printFontFaceCss(window.location.origin)}
            @page landscape { size: A4 landscape; margin: 0; }
            @page portrait { size: A4 portrait; margin: 0; }
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .sheet { position: relative; overflow: hidden; break-after: page; }
            .sheet:last-child { break-after: auto; }
            .sheet.landscape { page: landscape; width: 297mm; height: 209.8mm; }
            .sheet.portrait { page: portrait; width: 210mm; height: 296.8mm; }
        </style></head><body></body></html>`)
    doc.close()
    doc.title = title

    // Signatures and stamps repeat on every page: load each embedded image once
    const blobUrls = new Map()
    for (const node of nodes) {
        for (const img of node.querySelectorAll('img[src^="data:"]')) {
            if (!blobUrls.has(img.src)) blobUrls.set(img.src, URL.createObjectURL(await (await fetch(img.src)).blob()))
        }
    }

    nodes.forEach(node => {
        const orientation = resolveOrientation(node)
        const sheet = doc.createElement('div')
        sheet.className = `sheet ${orientation}`
        const copy = doc.importNode(node, true)
        copy.style.width = orientation === 'portrait' ? '793.7px' : '1122.5px'
        copy.style.height = orientation === 'portrait' ? '1122.5px' : '793.7px'
        copy.style.boxShadow = 'none'
        copy.querySelectorAll('img').forEach(img => { if (blobUrls.has(img.src)) img.src = blobUrls.get(img.src) })
        copy.firstElementChild.style.transform = 'none' // undo the preview zoom
        sheet.appendChild(copy)
        doc.body.appendChild(sheet)
    })

    await Promise.race([
        Promise.all([
            ...[...new Set([...doc.querySelectorAll('[style*="font-family"]')].map(el => `${el.style.fontWeight || 400} 24px ${el.style.fontFamily}`))]
                .map(font => doc.fonts.load(font, 'شهادة 123').catch(() => {})),
            ...[...doc.images].map(img => img.decode().catch(() => {}))
        ]),
        new Promise(res => setTimeout(res, 15000))
    ])

    const cleanup = () => {
        frame.remove()
        blobUrls.forEach(url => URL.revokeObjectURL(url))
    }
    frame.contentWindow.addEventListener('afterprint', () => setTimeout(cleanup, 500))
    frame.contentWindow.focus()
    frame.contentWindow.print()
}
