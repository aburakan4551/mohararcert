/**
 * Signature and stamp images that used to be public files. They are now uploaded in the
 * identity settings (signatures by the system administrator only) and are never part of the site files.
 *
 * Old data may still name these paths. Only the original file, recognised by its SHA-256,
 * may take their place: another image would change what an approved certificate shows.
 */
const RETIRED_ASSETS = {
    '/preset-assets/signatures/director-signature.jpeg': '4268bc7cb4a47f93542eaa633fbaebf7323e20a0732e5bea1f7e4c55371e15fb',
    '/preset-assets/visas/abu-bandar-visa.png': '9a2906e835df642f11379c30624c21e8decf469a6b25fd0790b6b8a7055d6b4e',
    '/preset-assets/stamps/institutional-excellence-stamp.png': '45076957c53e7b0ea0a6235ccc586fe1828bfafc6f013d3d801a0beecf0e98fd'
};

export const isRetiredAsset = (value) => typeof value === 'string' && Object.hasOwn(RETIRED_ASSETS, value);

/** True when any value inside `data` still names a retired file. */
export const hasRetiredAsset = (data) => (data && typeof data === 'object'
    ? Object.values(data).some(hasRetiredAsset)
    : isRetiredAsset(data));

/** The retired path whose original file is `dataUrl`, or null. */
export const matchRetiredAsset = async (dataUrl) => {
    const base64 = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl || '')?.[1];
    if (!base64 || !globalThis.crypto?.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
    const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    return Object.keys(RETIRED_ASSETS).find(path => RETIRED_ASSETS[path] === hash) || null;
};
