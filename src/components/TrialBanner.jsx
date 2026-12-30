import React from 'react';

// Fixed height, so the fixed sidebar and sticky top bar can start right below it
const CSS = `
:root { --trial-banner: 34px; }
@media (max-width: 900px) { :root { --trial-banner: 62px; } }
.trial-banner { position: sticky; top: 0; z-index: 200; height: var(--trial-banner); display: flex; align-items: center; justify-content: center;
    padding: 0 16px; background: #9a3412; color: #ffffff; font: 700 12px/1.6 var(--font-sans); text-align: center; direction: rtl; }
.sidebar-rail { top: var(--trial-banner) !important; height: calc(100vh - var(--trial-banner)) !important; }
.topbar { top: var(--trial-banner) !important; }
`;

/** Always visible in the managers' trial: what the data is and where it stays. */
export default function TrialBanner() {
    return (
        <>
            <style>{CSS}</style>
            <div role="note" className="trial-banner">
                نسخة تجربة: البيانات محفوظة على خادم التجربة ويراها أصحاب الحسابات التجريبية حسب أدوارهم. لا تُدخل بيانات حقيقية، ولا ترفع توقيعاً أو ختماً رسمياً.
            </div>
        </>
    );
}
