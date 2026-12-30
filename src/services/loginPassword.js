// Checks the shared login password against a salted PBKDF2 hash, so the password itself
// is never in the code or the built files. This is a browser-side check, not real
// authentication: anyone can read or bypass client code.
const fromBase64 = (value) => Uint8Array.from(atob(value), c => c.charCodeAt(0));

export const verifyLoginPassword = async (password) => {
    const [iterations, salt, expected] = (import.meta.env.VITE_LOGIN_PASSWORD_HASH || '').trim().split(':');
    if (!Number(iterations) || !salt || !expected) {
        throw new Error('لم يُضبط الدخول في هذه النسخة: متغير البيئة VITE_LOGIN_PASSWORD_HASH غير موجود أو غير صالح');
    }
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations: Number(iterations) }, key, 256
    );
    return btoa(String.fromCharCode(...new Uint8Array(bits))) === expected;
};
