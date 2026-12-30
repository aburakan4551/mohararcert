// Browser side of the trial sign-in. The session is a signed cookie that scripts cannot read;
// the user and role shown here are only ever what the server answers.
const RECHECK_MS = 10000;
let last = { user: null, at: 0 };

const call = async (path, options) => {
    let res;
    try {
        res = await fetch(`/api/trial/${path}`, { credentials: 'same-origin', cache: 'no-store', ...options });
    } catch (e) {
        throw new Error('تعذر الاتصال بخادم الدخول. حاول من جديد.');
    }
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
};

const remember = (user) => {
    last = { user, at: Date.now() };
    return user;
};

export const trialLogin = async (username, password) => {
    const { ok, status, body } = await call('login', { method: 'POST', body: JSON.stringify({ username, password }) });
    if (ok && body.user) return remember(body.user);
    throw new Error(status === 429 ? 'محاولات كثيرة. انتظر دقيقة ثم حاول من جديد.' : body.error || 'تعذر تسجيل الدخول');
};

/** The signed-in user according to the server, or null. */
export const trialUser = async ({ fresh = false } = {}) => {
    if (!fresh && last.user && Date.now() - last.at < RECHECK_MS) return last.user;
    const { ok, body } = await call('session');
    return remember(ok ? body.user : null);
};

export const trialLogout = async () => {
    remember(null);
    await call('session', { method: 'DELETE' });
};
