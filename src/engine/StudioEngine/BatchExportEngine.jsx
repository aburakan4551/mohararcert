/**
 * Exports many approved certificates as one merged PDF, or as a ZIP with one PDF each.
 * Every page is rendered by the same TemplateRenderer as the preview, one at a time.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Zip, ZipPassThrough } from 'fflate';
import TemplateRenderer from '../TemplateRenderer/TemplateRenderer';
import { ensureCertificateFonts } from '../TypographyEngine/certificateLayout';
import { printedFonts } from '../FormEngine/fieldAppearance';
import { buildCertificateContext, getApprovedRenderSettings, resolveCertificateTemplate, certificateFileName } from '../CertificateView/certificateView';
import { getPrintBlocker } from '../ApprovalEngine/approvalState';

const SIZES = {
    landscape: { px: [1122.5, 793.7], mm: [297, 210] },
    portrait: { px: [793.7, 1122.5], mm: [210, 297] }
};

const saveBlob = (blob, filename) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};

/** Renders each certificate in turn and hands its JPEG to onPage(cert, image, orientation, index). */
async function renderPages(certs, { templates, settings, letterhead, onProgress }, onPage) {
    if (!certs.length) throw new Error('لا توجد شهادات مكتملة للتصدير');
    const blocked = certs.find(getPrintBlocker);
    if (blocked) throw new Error(`الشهادة ${blocked.serial}: ${getPrintBlocker(blocked)}`);

    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-9999px;top:0;background:#fff';
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
        for (let i = 0; i < certs.length; i++) {
            const cert = certs[i];
            const template = resolveCertificateTemplate(cert, templates);
            if (!template) throw new Error(`قالب الشهادة ${cert.serial} غير متوفر`);
            await ensureCertificateFonts([...(template.pages?.[0]?.fields || template.fields || []), ...printedFonts(cert.formFields)]);
            const orientation = template.orientation === 'landscape' ? 'landscape' : 'portrait';
            const [w, h] = SIZES[orientation].px;
            host.style.width = `${w}px`;
            host.style.height = `${h}px`;

            flushSync(() => root.render(
                <TemplateRenderer key={cert.id} template={template} dataContext={buildCertificateContext(cert)}
                    settings={getApprovedRenderSettings(cert, settings)} width={w} letterhead={letterhead} />
            ));
            await Promise.all([...host.querySelectorAll('img')].map(img => img.decode().catch(() => {
                throw new Error(`تعذر تحميل صورة في الشهادة ${cert.serial}`);
            })));
            // Let the renderer's font-ready pass settle before capturing
            await new Promise(res => setTimeout(res, 30));

            const canvas = await html2canvas(host.firstElementChild, {
                scale: 3,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false,
                // Skip cloning the rest of the app for every page
                ignoreElements: el => el.parentElement === document.body && el !== host
            });
            const image = canvas.toDataURL('image/jpeg', 0.98);
            canvas.width = 0;
            canvas.height = 0;
            await onPage(cert, image, orientation, i);
            onProgress?.(i + 1, certs.length);
        }
    } finally {
        root.unmount();
        host.remove();
    }
}

const newPdf = (orientation) => new jsPDF({ orientation, unit: 'mm', format: 'a4' });
const drawPage = (pdf, image, orientation) => pdf.addImage(image, 'JPEG', 0, 0, ...SIZES[orientation].mm);

export async function exportBatchPDF(certs, filename, options) {
    let pdf = null;
    await renderPages(certs, options, (cert, image, orientation) => {
        if (pdf) pdf.addPage('a4', orientation);
        else pdf = newPdf(orientation);
        drawPage(pdf, image, orientation);
    });
    saveBlob(pdf.output('blob'), filename);
}

export async function exportBatchZIP(certs, filename, options) {
    const chunks = [];
    let failure = null;
    const zip = new Zip((err, chunk) => { if (err) failure = err; else chunks.push(chunk); });
    await renderPages(certs, options, (cert, image, orientation, i) => {
        const pdf = newPdf(orientation);
        drawPage(pdf, image, orientation);
        const entry = new ZipPassThrough(`${certificateFileName(cert, i)}.pdf`); // JPEG pages do not compress further
        zip.add(entry);
        entry.push(new Uint8Array(pdf.output('arraybuffer')), true);
    });
    zip.end();
    if (failure) throw failure;
    saveBlob(new Blob(chunks, { type: 'application/zip' }), filename);
}
