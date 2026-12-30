/**
 * Fonts available to certificate designs. All are bundled (SIL OFL 1.1), so a certificate looks the
 * same on every computer. Never replace a file listed here: approved certificates depend on it.
 */
export const CERTIFICATE_FONTS = [
    { name: 'Cairo Design',   label: 'Cairo',        value: "'Cairo Design', Cairo, sans-serif",   files: { 400: 'cairo-regular.woff', 700: 'cairo-certificate-bold.woff' } },
    { name: 'Almarai Design', label: 'المراعي',       value: "'Almarai Design', Almarai, sans-serif", files: { 400: 'almarai-regular.woff', 700: 'almarai-bold.woff' } },
    { name: 'Naskh Design',   label: 'نسخ (كلاسيكي)', value: "'Naskh Design', 'Noto Naskh Arabic', serif", files: { 400: 'noto-naskh-regular.woff', 700: 'noto-naskh-bold.woff' } }
];

const firstFamily = (stack = '') => stack.split(',')[0].trim().replace(/^['"]|['"]$/g, '');

/** The approved template's face is the bold file of the same Cairo family. */
export const findCertificateFont = (stack) => {
    const name = firstFamily(stack);
    return CERTIFICATE_FONTS.find(f => f.name === (name === 'Cairo Certificate' ? 'Cairo Design' : name)) || null;
};

const face = (origin, name, file, weight) =>
    `@font-face{font-family:'${name}';src:url('${origin}/fonts/${file}') format('woff');font-weight:${weight};font-display:block}`;

export const designFontFaceCss = (origin = '') => CERTIFICATE_FONTS
    .flatMap(f => Object.entries(f.files).map(([weight, file]) => face(origin, f.name, file, weight)))
    .join('\n');

/** Everything a standalone print document needs. */
export const printFontFaceCss = (origin) => `${face(origin, 'Cairo Certificate', 'cairo-certificate-bold.woff', 700)}\n${designFontFaceCss(origin)}`;
