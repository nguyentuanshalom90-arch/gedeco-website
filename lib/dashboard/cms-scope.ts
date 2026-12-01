export const sharedContentPageKey = "__shared_site_content";

export function contentPageScope(pageKey: string) {
  return { OR: [{ pageKey }, { pageKey: sharedContentPageKey, sectionKey: "__auto" }] };
}

export function discoveredPageKey(pageKey: string, area: unknown) {
  return area === "header" || area === "footer" ? sharedContentPageKey : pageKey;
}
