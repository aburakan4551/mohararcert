// First content of the trial database: marked samples instead of real names, signatures and stamp.
// It stays on the server; a browser receives an image only inside a certificate whose stage allows it.
import { CERTIFICATE_SCREENSHOT_PRESET_SETTINGS } from '../../src/config/certificatePreset.js'
import { MINISTRY_HEADER_TEXT, MINISTRY_CLOSING_TEXT } from '../../src/config/ministryCertificateTemplate.js'

const svg = (width, height, body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Tahoma, Arial, sans-serif" text-anchor="middle">${body}</svg>`
)}`;

const signature = (text) => svg(360, 124, `<rect x="4" y="4" width="352" height="116" rx="10" fill="none" stroke="#9a3412" stroke-width="3" stroke-dasharray="10 7"/><text x="180" y="76" font-size="38" fill="#9a3412">${text}</text>`);
const SIGNATURE = signature('توقيع تجريبي');
const VISA = signature('تأشيرة تجريبية');
const STAMP = svg(300, 300, '<circle cx="150" cy="150" r="142" fill="none" stroke="#9a3412" stroke-width="5"/><circle cx="150" cy="150" r="112" fill="none" stroke="#9a3412" stroke-width="3"/><text x="150" y="145" font-size="40" fill="#9a3412">ختم تجريبي</text><text x="150" y="190" font-size="26" fill="#9a3412">غير رسمي</text>');

const IMAGES = {
    general_manager_signature: SIGNATURE, directorSignature: SIGNATURE, signature_1: SIGNATURE,
    assistant_planning_signature: VISA, visaSignature: VISA, signature_2: VISA,
    official_seal: STAMP, stamp: STAMP, official_stamp: STAMP
};

const MANAGER = 'اسم المدير العام (تجريبي)'
const ASSISTANT = 'اسم المساعد (تجريبي)'
const MANAGER_TITLE = 'مدير عام فرع وزارة الصحة بمنطقة الحدود الشمالية'
const ASSISTANT_TITLE = 'مساعد المدير العام للتخطيط والتحول'

/** Everything the engine would otherwise fill in itself with the regular names. */
export const initialEntries = () => ({
  settings: {
    ...CERTIFICATE_SCREENSHOT_PRESET_SETTINGS,
    orgName: 'وزارة الصحة', orgSubName: 'فرع الوزارة بالحدود الشمالية',
    certificate_header_text: MINISTRY_HEADER_TEXT, certificate_closing_text: MINISTRY_CLOSING_TEXT,
    general_manager_name: MANAGER, directorName: MANAGER, general_manager_title: MANAGER_TITLE, directorTitle: MANAGER_TITLE,
    assistant_planning_name: ASSISTANT, visaName: ASSISTANT, assistant_planning_title: ASSISTANT_TITLE, visaLabel: ASSISTANT_TITLE,
    ...IMAGES
  },
  certificates: [],
  forms: []
})
