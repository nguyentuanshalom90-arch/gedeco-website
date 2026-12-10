import { prisma } from "@/lib/prisma";
import { cache } from "react";
import { dynamicSeed } from "@/lib/dashboard/site-content-seed";
import { ensureSiteContentSeeded } from "@/lib/site-content-seeding";
import { optimizedStaticMediaUrl } from "@/lib/static-media";
import { contentPageScope } from "@/lib/dashboard/cms-scope";

type PublicSiteContentOptions = { raw?: boolean };

function plainTextForInitialRender(value: string) {
  // Rich text can be encoded more than once by older CMS saves. Decode all
  // layers before deciding whether the value contains markup; otherwise the
  // browser briefly paints strings such as "&lt;span ...&gt;" as visible HTML
  // until the client runtime fetches and applies the formatted value.
  let decoded = value;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = decoded
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&#x27;/gi, "'");
    if (next === decoded) break;
    decoded = next;
  }
  if (!/<(?:span|strong|em|u|br|i|b|div)\b/i.test(decoded)) return decoded;
  return decoded
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/[ \t]+\n/g, "\n");
}

function initialRenderValues(values: Record<string, string>) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, plainTextForInitialRender(value)]));
}

export const getPublicSiteContent = cache(async function getPublicSiteContent(pageKey: string, locale: "vi" | "en" = "vi", options: PublicSiteContentOptions = {}) {
  await ensureSiteContentSeeded();
  const [page, allRows] = await Promise.all([
    prisma.siteContentPage.findUnique({ where: { pageKey } }),
    prisma.siteDynamicContent.findMany({ where: contentPageScope(pageKey), orderBy: [{ kind: "asc" }, { sortOrder: "asc" }] }),
  ]);
  const rows = allRows.filter((row) => row.isVisible);
  const existingKeys = new Set(allRows.map((row) => `${row.kind}.${row.sectionKey}.${row.fieldKey}`));
  const dynamicRows = rows.filter((row) => row.kind === "DYNAMIC");
  const staticRows = rows.filter((row) => row.kind === "STATIC");
  let autoValues = Object.fromEntries(dynamicRows.filter((row) => row.autoSelector && row.contentType !== "IMAGE").map((row) => [row.autoSelector as string, row.value]));
  const autoMedia = Object.fromEntries(dynamicRows.filter((row) => row.autoSelector && row.contentType === "IMAGE").map((row) => [row.autoSelector as string, { url: optimizedStaticMediaUrl(row.imageUrl || ""), altText: row.altText || "" }]));
  const values = Object.fromEntries(dynamicRows.map((row) => [`${row.sectionKey}.${row.fieldKey}`, row.value]));
  const media = Object.fromEntries(rows.filter((row) => row.imageUrl).map((row) => [`${row.kind === "STATIC" ? "static." : ""}${row.sectionKey}.${row.fieldKey}`, { url: optimizedStaticMediaUrl(row.imageUrl), altText: row.altText || "", caption: row.imageCaption || "" }]));
  const textStyles = Object.fromEntries(rows.filter((row) => row.textStyle && row.contentType !== "IMAGE").map((row) => [`${row.kind === "STATIC" ? "static." : ""}${row.autoSelector || `${row.sectionKey}.${row.fieldKey}`}`, row.textStyle]));
  for (const [seedPage, sectionKey, fieldKey, , value] of dynamicSeed) {
    const key = `DYNAMIC.${sectionKey}.${fieldKey}`;
    if (seedPage === pageKey && !existingKeys.has(key)) values[`${sectionKey}.${fieldKey}`] = value;
  }
  if (locale === "en") {
    const translatedKeys: string[] = [];
    const ids = [...dynamicRows.map((row) => row.id), ...staticRows.map((row) => row.id)];
    let entries = ids.length ? await prisma.translationEntry.findMany({ where: { entityType: "SITE_CONTENT", locale: "en", entityId: { in: ids } } }) : [];
    let byId = new Map(entries.map((entry) => [entry.entityId, entry]));
    // Never translate during a public page render. Translation providers can be
    // slow or unavailable, and blocking SSR here made every English page wait
    // for provider timeouts. CRUD flows keep translations synchronized; public
    // pages read the last saved translation and fall back to the page defaults.
    for (const row of dynamicRows) {
      const payload = byId.get(row.id)?.payload;
      if (payload && typeof payload === "object" && typeof (payload as Record<string, unknown>).value === "string") { values[`${row.sectionKey}.${row.fieldKey}`] = (payload as Record<string, string>).value; translatedKeys.push(`${row.sectionKey}.${row.fieldKey}`); }
      if (row.autoSelector && row.contentType !== "IMAGE") {
        if (payload && typeof payload === "object" && typeof (payload as Record<string, unknown>).value === "string") autoValues[row.autoSelector] = (payload as Record<string, string>).value;
        else delete autoValues[row.autoSelector];
      }
      if (payload && typeof payload === "object" && media[`${row.sectionKey}.${row.fieldKey}`]) media[`${row.sectionKey}.${row.fieldKey}`] = { ...media[`${row.sectionKey}.${row.fieldKey}`], altText: typeof (payload as Record<string, unknown>).altText === "string" ? (payload as Record<string, string>).altText : media[`${row.sectionKey}.${row.fieldKey}`].altText, caption: typeof (payload as Record<string, unknown>).imageCaption === "string" ? (payload as Record<string, string>).imageCaption : media[`${row.sectionKey}.${row.fieldKey}`].caption };
    }
    const staticValues = Object.fromEntries(staticRows.map((row) => {
      const payload = byId.get(row.id)?.payload;
      return [`${row.sectionKey}.${row.fieldKey}`, payload && typeof payload === "object" && typeof (payload as Record<string, unknown>).value === "string" ? (payload as Record<string, string>).value : row.value];
    }));
    const firstPayload = entries.find((entry) => entry.payload && typeof entry.payload === "object")?.payload as Record<string, unknown> | undefined;
    for (const row of staticRows) if (byId.get(row.id)) translatedKeys.push(`${row.sectionKey}.${row.fieldKey}`);
    for (const row of staticRows) {
      const payload = byId.get(row.id)?.payload;
      const key = `static.${row.sectionKey}.${row.fieldKey}`;
      if (payload && typeof payload === "object" && media[key]) media[key] = { ...media[key], altText: typeof (payload as Record<string, unknown>).altText === "string" ? (payload as Record<string, string>).altText : media[key].altText, caption: typeof (payload as Record<string, unknown>).imageCaption === "string" ? (payload as Record<string, string>).imageCaption : media[key].caption };
    }
    for (const row of dynamicRows) {
      if (!row.autoSelector || row.contentType !== "IMAGE") continue;
      const asset = media[`${row.sectionKey}.${row.fieldKey}`];
      if (asset) autoMedia[row.autoSelector] = { url: asset.url, altText: asset.altText };
    }
    return { page: page ? { ...page, h1: typeof firstPayload?.h1 === "string" && firstPayload.h1 ? firstPayload.h1 : page.h1, metaTitle: typeof firstPayload?.metaTitle === "string" && firstPayload.metaTitle ? firstPayload.metaTitle : page.metaTitle, metaDescription: typeof firstPayload?.metaDescription === "string" && firstPayload.metaDescription ? firstPayload.metaDescription : page.metaDescription } : page, values: options.raw ? values : initialRenderValues(values), richValues: values, staticValues: options.raw ? staticValues : initialRenderValues(staticValues), richStaticValues: staticValues, autoValues: options.raw ? autoValues : initialRenderValues(autoValues), autoMedia, media, textStyles, translatedKeys };
  }
  const staticValues = Object.fromEntries(staticRows.map((row) => [`${row.sectionKey}.${row.fieldKey}`, row.value]));
  return {
    page,
    values: options.raw ? values : initialRenderValues(values),
    richValues: values,
    staticValues: options.raw ? staticValues : initialRenderValues(staticValues),
    richStaticValues: staticValues,
    media,
    autoValues: options.raw ? autoValues : initialRenderValues(autoValues),
    autoMedia,
    textStyles,
    translatedKeys: [] as string[],
  };
});
