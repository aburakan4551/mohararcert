// Browser side of the trial server. The session is a signed cookie that scripts cannot read;
// the user, the role and every certificate are only ever what the server answers.
import { packWire, unpackWire } from './wire.js';

const call = async (path, options) => {
    let res;
    try {
        res = await fetch(`/api/trial/${path}`, { credentials: 'same-origin', cache: 'no-store', ...options });
    } catch (e) {
        throw new Error('تعذر الاتصال بالخادم. حاول من جديد.');
    }
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
};

export const trialLogin = async (username, password) => {
    const { ok, status, body } = await call('login', { method: 'POST', body: JSON.stringify({ username, password }) });
    if (ok && body.user) return body.user;
    throw new Error(status === 429 ? 'محاولات كثيرة. انتظر دقيقة ثم حاول من جديد.' : body.error || 'تعذر تسجيل الدخول');
};

/** The signed-in user according to the server, or null. */
export const trialUser = async () => {
    const { ok, body } = await call('session');
    return ok ? body.user : null;
};

export const trialLogout = () => call('session', { method: 'DELETE' });

/** One action on the server, see netlify/lib/actions.mjs. */
export const trialData = async (action, args = []) => {
    const { ok, status, body } = await call('data', { method: 'POST', body: JSON.stringify({ action, ...packWire(args) }) });
    if (ok) return unpackWire(body);
    if (body.signedOut && window.location.pathname !== '/login') window.location.assign('/login');
    throw new Error(body.error || (status === 413 ? 'حجم البيانات أكبر من المسموح' : 'تعذر تنفيذ الطلب على الخادم'));
};
