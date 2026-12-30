/**
 * The managers' trial (Netlify Deploy Previews only, see netlify.toml). This flag is not a
 * secret and opens nothing: accounts, passwords and sessions are checked on the server
 * (netlify/lib/trial.mjs). It only selects the server sign-in and the sample data.
 */
export const IS_TRIAL = import.meta.env?.VITE_TRIAL_MODE === '1';

const svg = (width, height, body) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Tahoma, Arial, sans-serif" text-anchor="middle">${body}</svg>`
)}`;

const signature = (text) => svg(360, 124, `<rect x="4" y="4" width="352" height="116" rx="10" fill="none" stroke="#9a3412" stroke-width="3" stroke-dasharray="10 7"/><text x="180" y="76" font-size="38" fill="#9a3412">${text}</text>`);
const SIGNATURE = signature('توقيع تجريبي');
const VISA = signature('تأشيرة تجريبية');
const STAMP = svg(300, 300, '<circle cx="150" cy="150" r="142" fill="none" stroke="#9a3412" stroke-width="5"/><circle cx="150" cy="150" r="112" fill="none" stroke="#9a3412" stroke-width="3"/><text x="150" y="145" font-size="40" fill="#9a3412">ختم تجريبي</text><text x="150" y="190" font-size="26" fill="#9a3412">غير رسمي</text>');

/** Clearly marked samples, so a trial certificate never carries an official signature or stamp. */
export const TRIAL_IMAGES = {
    general_manager_signature: SIGNATURE, directorSignature: SIGNATURE, signature_1: SIGNATURE,
    assistant_planning_signature: VISA, visaSignature: VISA, signature_2: VISA,
    official_seal: STAMP, stamp: STAMP, official_stamp: STAMP
};
