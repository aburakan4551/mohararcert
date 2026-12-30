/**
 * Fonts available to certificate designs. All are bundled (SIL OFL 1.1), so a certificate looks the
 * same on every computer. Never replace a file listed here: approved certificates depend on it.
 */
export const CERTIFICATE_FONTS = [
    { name: 'Cairo Design',   label: 'Cairo',        value: "'Cairo Design', Cairo, sans-serif",   files: { 400: 'cairo-regular.woff', 700: 'cairo-certificate-bold.woff' } },
    { name: 'Almarai Design', label: 'المراعي',       value: "'Almarai Design', Almarai, sans-serif", files: { 400: 'almarai-regular.woff', 700: 'almarai-bold.woff' } },
    { name: 'Naskh Design',   label: 'نسخ (كلاسيكي)', value: "'Naskh Design', 'Noto Naskh Arabic', serif", files: { 400: 'noto-naskh-regular.woff', 700: 'noto-naskh-bold.woff' } }
];

/**
 * Fonts of the form designer. Separate family names: adding a weight here cannot change how a certificate
 * design picks its font. The 500 files are interpolated from the 400 and 700 ones; Almarai has none.
 */
export const FORM_FONTS = [
    { id: 'cairo',   name: 'Cairo Form',   label: 'Cairo',         value: "'Cairo Form', Cairo, sans-serif",     files: { 400: 'cairo-regular.woff', 500: 'cairo-medium.woff', 700: 'cairo-certificate-bold.woff' } },
    { id: 'almarai', name: 'Almarai Form', label: 'المراعي',        value: "'Almarai Form', Almarai, sans-serif", files: { 400: 'almarai-regular.woff', 700: 'almarai-bold.woff' } },
    { id: 'naskh',   name: 'Naskh Form',   label: 'نسخ (كلاسيكي)',  value: "'Naskh Form', 'Noto Naskh Arabic', serif", files: { 400: 'noto-naskh-regular.woff', 500: 'noto-naskh-medium.woff', 700: 'noto-naskh-bold.woff' } }
];

const firstFamily = (stack = '') => stack.split(',')[0].trim().replace(/^['"]|['"]$/g, '');

/** The approved template's face is the bold file of the same Cairo family. */
export const findCertificateFont = (stack) => {
    const name = firstFamily(stack);
    return CERTIFICATE_FONTS.find(f => f.name === (name === 'Cairo Certificate' ? 'Cairo Design' : name)) || null;
};

const face = (origin, name, file, weight) =>
    `@font-face{font-family:'${name}';src:url('${origin}/fonts/${file}') format('woff');font-weight:${weight};font-display:block}`;

export const designFontFaceCss = (origin = '') => [...CERTIFICATE_FONTS, ...FORM_FONTS]
    .flatMap(f => Object.entries(f.files).map(([weight, file]) => face(origin, f.name, file, weight)))
    .join('\n');

// Any page that offers or draws these fonts imports this file, so they are always declared there
if (typeof document !== 'undefined' && !document.getElementById('certificate-design-fonts')) {
    const style = document.createElement('style');
    style.id = 'certificate-design-fonts';
    style.textContent = designFontFaceCss();
    document.head.appendChild(style);
}

/** Everything a standalone print document needs. */
export const printFontFaceCss = (origin) => `${face(origin, 'Cairo Certificate', 'cairo-certificate-bold.woff', 700)}\n${designFontFaceCss(origin)}`;
