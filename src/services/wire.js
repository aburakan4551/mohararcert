/**
 * Data between the browser and the server. Certificates repeat the same few images many times;
 * each image travels once, next to the data that refers to it.
 */
const REF = 'wire-image:';
const MIN_LENGTH = 400;

const mapStrings = (value, fn) => {
    if (typeof value === 'string') return fn(value);
    if (Array.isArray(value)) return value.map(v => mapStrings(v, fn));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
    return value;
};

export const packWire = (data) => {
    const ids = new Map();
    const packed = mapStrings(data ?? null, (text) => {
        if (text.length < MIN_LENGTH || !text.startsWith('data:')) return text;
        if (!ids.has(text)) ids.set(text, ids.size);
        return REF + ids.get(text);
    });
    return { data: packed, images: [...ids.keys()] };
};

export const unpackWire = ({ data, images = [] }) => mapStrings(data ?? null, (text) => (
    text.startsWith(REF) ? images[Number(text.slice(REF.length))] ?? '' : text
));
