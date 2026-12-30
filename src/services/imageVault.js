/**
 * Stores each large embedded image once. Certificates carry full copies of the signature and
 * stamp images; without this, a few dozen of them exceed the browser's ~5MB storage limit.
 * packing/unpacking is lossless: callers always see the original data URIs.
 */
const REF = 'image-ref:';
const MIN_LENGTH = 1500;

export const hashText = (str) => {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return `${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}-${str.length}`;
};

export const mapStrings = (value, fn) => {
    if (typeof value === 'string') return fn(value);
    if (Array.isArray(value)) return value.map(v => mapStrings(v, fn));
    if (value && typeof value === 'object') {
        const out = {};
        Object.keys(value).forEach(k => { out[k] = mapStrings(value[k], fn); });
        return out;
    }
    return value;
};

export const packImages = (data, prefix) => mapStrings(data, (str) => {
    if (str.length < MIN_LENGTH || !str.startsWith('data:')) return str;
    let id = hashText(str);
    let existing = localStorage.getItem(prefix + id);
    while (existing && existing !== str) {
        id += 'x';
        existing = localStorage.getItem(prefix + id);
    }
    if (!existing) localStorage.setItem(prefix + id, str);
    return REF + id;
});

export const unpackImages = (data, prefix) => mapStrings(data, (str) => (
    str.startsWith(REF) ? (localStorage.getItem(prefix + str.slice(REF.length)) ?? str) : str
));
