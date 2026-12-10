"use client";

export function CmsOverlayLoader() {
  // Keep the loader in the server-rendered HTML. The overlay self-guards on
  // `cmsPreview=1`; injecting it from useEffect made the preview race with
  // iframe hydration and silently skipped the editor on production.
  return <script src="/cms-overlay.js" defer />;
}
