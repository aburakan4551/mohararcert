/**
 * The managers' trial (Netlify Deploy Previews only, see netlify.toml). This flag is not a
 * secret and opens nothing: accounts, certificates, approvals and signature images are kept
 * and checked on the server (netlify/lib). It only selects the server provider.
 */
export const IS_TRIAL = import.meta.env?.VITE_TRIAL_MODE === '1';
