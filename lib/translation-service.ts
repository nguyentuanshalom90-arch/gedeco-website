import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sanitizeProductHtml } from "@/lib/sanitize-product-html";

type TranslationPayload = Record<string, string>;

type ProductSource = {
  id: string;
  slug: string;
  title: string;
  description: string;
  summaryHtml: string;
  contentHtml: string;
  priceText: string;
  stockText: string;
  imageAlt: string;
  imageCaption: string;
  shipperImageAlt: string;
  shipperImageCaption: string;
  ogImageAlt: string;
  metaTitle: string | null;
  metaDescription: string | null;
  gallery: Array<{ id: string; altText: string; caption: string }>;
  categoryName: string;
  categoryNameEn: string;
  updatedAt: Date;
};

type ArticleSource = {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string | null;
  content: string | null;
  imageAlt: string | null;
  imageCaption: string | null;
  ogImageAlt: string | null;
  tags: string[];
  metaTitle: string | null;
  metaDescription: string | null;
  focusKeyword: string | null;
  updatedAt: Date;
};

type ProjectSource = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string | null;
  imageAlt: string | null;
  imageCaption: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  updatedAt: Date;
};

type SimpleContentSource = {
  id: string;
  label: string;
  value: string;
  altText?: string;
  imageCaption?: string;
  h1?: string;
  metaTitle?: string;
  metaDescription?: string;
  updatedAt: Date;
};

export type SitePageSource = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  sections: unknown;
  metaTitle: string | null;
  metaDescription: string | null;
  updatedAt: Date;
};

function hashSource(value: unknown) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function limitSeoText(value: string, maxLength: number) {
  return value.trim().slice(0, maxLength).trim();
}

function preserveSourceCase(source: string, translated: string) {
  // Keep the translation provider's casing. Presentation/content attributes
  // must not be rewritten by the translation layer.
  return translated;
}

type TranslationProviderConfig = {
  provider: "libretranslate" | "google-cloud-translation" | "google-gtx";
  baseUrl: string;
  key?: string;
};

function getProviderConfig(): TranslationProviderConfig {
  const provider = (process.env.TRANSLATION_PROVIDER || "google-gtx").trim().toLowerCase();
  if (provider === "google" || provider === "google-cloud" || provider === "google-cloud-translation") {
    const key = process.env.GOOGLE_TRANSLATE_API_KEY?.trim();
    if (!key) throw new Error("Google Translation chưa được cấu hình API key.");
    return { provider: "google-cloud-translation", baseUrl: "https://translation.googleapis.com/language/translate/v2", key };
  }
  if (provider === "google-gtx" || provider === "google-public") {
    return { provider: "google-gtx", baseUrl: "https://translate.googleapis.com/translate_a/single" };
  }
  if (provider !== "libretranslate") throw new Error(`Translation provider không được hỗ trợ: ${provider}`);
  return {
    provider: "libretranslate",
    baseUrl: (process.env.LIBRETRANSLATE_URL || "http://127.0.0.1:5000").replace(/\/$/, ""),
    key: process.env.LIBRETRANSLATE_API_KEY?.trim() || undefined,
  };
}

async function translateText(text: string, config: TranslationProviderConfig) {
  if (!text.trim()) return text;
  const translateWithMyMemory = async () => {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", text);
    url.searchParams.set("langpair", "vi|en");
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const payload = await response.json().catch(() => ({})) as { responseData?: { translatedText?: string } };
    const translated = payload.responseData?.translatedText?.trim();
    if (!response.ok || !translated) throw new Error(`MyMemory Translation trả về ${response.status}.`);
    return preserveSourceCase(text, translated);
  };
  if (config.provider === "google-gtx") {
    const url = new URL(config.baseUrl);
    url.searchParams.set("client", "gtx");
    url.searchParams.set("sl", "vi");
    url.searchParams.set("tl", "en");
    url.searchParams.set("dt", "t");
    url.searchParams.set("format", "text");
    url.searchParams.set("q", text);
    let lastError = "Google Translation không phản hồi.";
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
        if (response.ok) {
          const payload = await response.json() as unknown;
          const translated = Array.isArray(payload) && Array.isArray(payload[0])
            ? payload[0].filter((part): part is unknown[] => Array.isArray(part)).map((part) => typeof part[0] === "string" ? part[0] : "").join("")
            : "";
          if (!translated.trim()) throw new Error("Google Translation không trả về bản dịch English.");
          return preserveSourceCase(text, translated);
        }
        lastError = `Google Translation trả về ${response.status}.`;
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 3) throw new Error(lastError);
      } catch (error) {
        lastError = error instanceof Error ? error.message : "Google Translation gặp lỗi mạng.";
        if (attempt === 3) {
          try { return await translateWithMyMemory(); } catch {}
          throw new Error(lastError);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    }
    throw new Error(lastError);
  }
  if (config.provider === "google-cloud-translation") {
    const response = await fetch(`${config.baseUrl}?key=${encodeURIComponent(config.key || "")}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ q: text, source: "vi", target: "en", format: "text" }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    const payload = (await response.json().catch(() => ({}))) as { data?: { translations?: Array<{ translatedText?: string }> }; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message || `Google Translation trả về ${response.status}.`);
    const translated = payload.data?.translations?.[0]?.translatedText?.trim();
    if (!translated) throw new Error("Google Translation không trả về bản dịch English.");
    return preserveSourceCase(text, translated);
  }

  const form = new URLSearchParams({ q: text, source: "vi", target: "en", format: "text" });
  if (config.key) form.set("api_key", config.key);
  const response = await fetch(`${config.baseUrl}/translate`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { translatedText?: string; error?: string };
  if (!response.ok) throw new Error(payload.error || `LibreTranslate trả về ${response.status}.`);
  const translated = payload.translatedText?.trim();
  if (!translated) throw new Error("LibreTranslate không trả về bản dịch English.");
  return preserveSourceCase(text, translated);
}

export async function translateAutomatically(text: string) {
  return translateText(text, getProviderConfig());
}

async function translateMany(texts: string[], config: TranslationProviderConfig, concurrency = 3) {
  const results = new Array<string>(texts.length);
  let nextIndex = 0;
  async function worker() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= texts.length) return;
      results[index] = await translateText(texts[index], config);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, texts.length) }, () => worker()));
  return results;
}

async function translateHtml(html: string, config: TranslationProviderConfig) {
  if (!html.trim()) return html;
  // Normalize the source markup before sending text nodes to the provider.
  // Legacy editor records can contain malformed quoted styles; translating
  // that raw string lets the provider leak attribute fragments into visible
  // text (for example `Roman">` or `password?`).
  const sourceHtml = sanitizeProductHtml(html);
  const parts = sourceHtml.split(/(<[^>]+>)/g);
  const translated: string[] = [];
  for (const part of parts) {
    if (!part || /^<[^>]+>$/.test(part) || !part.trim()) translated.push(part);
    else {
      // Translation providers commonly trim input. Preserve whitespace at tag
      // boundaries so a formatted word does not join the previous sentence
      // (for example `accepted<span>return</span>`).
      const leading = part.match(/^\s*/)?.[0] || '';
      const trailing = part.match(/\s*$/)?.[0] || '';
      const core = part.slice(leading.length, part.length - trailing.length || undefined);
      translated.push(`${leading}${await translateText(core, config)}${trailing}`);
    }
  }
  return sanitizeProductHtml(translated.join(""));
}

export async function translateProduct(source: ProductSource) {
  const config = getProviderConfig();
  const title = await translateText(source.title, config);
  const description = await translateText(source.description, config);
  const summaryHtml = await translateHtml(source.summaryHtml, config);
  const contentHtml = await translateHtml(source.contentHtml, config);
  const priceText = await translateText(source.priceText, config);
  const stockText = await translateText(source.stockText, config);
  const imageAlt = await translateText(source.imageAlt, config);
  const imageCaption = await translateText(source.imageCaption, config);
  const shipperImageAlt = await translateText(source.shipperImageAlt, config);
  const shipperImageCaption = await translateText(source.shipperImageCaption, config);
  const ogImageAlt = await translateText(source.ogImageAlt, config);
  const metaTitle = limitSeoText(await translateText(source.metaTitle || source.title, config), 65);
  const metaDescription = limitSeoText(await translateText(source.metaDescription || source.description, config), 160);
  const translatedCategory = source.categoryNameEn.trim() ? source.categoryNameEn.trim() : await translateText(source.categoryName, config);
  const galleryPairs: Array<readonly [string, string]> = [];
  for (const item of source.gallery) {
    galleryPairs.push([`galleryAlt_${item.id}`, await translateText(item.altText, config)] as const);
    galleryPairs.push([`galleryCaption_${item.id}`, await translateText(item.caption, config)] as const);
  }
  return {
    provider: config.provider,
    payload: { title, description, summaryHtml, contentHtml, priceText, stockText, imageAlt, imageCaption, shipperImageAlt, shipperImageCaption, ogImageAlt, metaTitle, metaDescription, ...Object.fromEntries(galleryPairs), category: translatedCategory },
    slug: slugify(title),
  };
}

export async function translateArticle(source: ArticleSource) {
  const config = getProviderConfig();
  const [title, category, excerpt, imageAlt, imageCaption, ogImageAlt, metaTitle, metaDescription, focusKeyword] = await translateMany([
    source.title,
    source.category,
    source.excerpt || "",
    source.imageAlt || source.title,
    source.imageCaption || "",
    source.ogImageAlt || source.imageAlt || source.title,
    source.metaTitle || source.title,
    source.metaDescription || source.excerpt || "",
    source.focusKeyword || "",
  ], config);
  const content = await translateHtml(source.content || "", config);
  const tags = await translateMany(source.tags, config);
  return { provider: config.provider, payload: { title, category, excerpt, content, imageAlt, imageCaption, ogImageAlt, metaTitle: limitSeoText(metaTitle, 65), metaDescription: limitSeoText(metaDescription, 160), focusKeyword, tags: JSON.stringify(tags) }, slug: slugify(title) };
}

type TranslationEntityType = "PRODUCT" | "NEWS_ARTICLE" | "PROJECT" | "SITE_PAGE" | "SITE_CONTENT" | "SITE_CHROME";

async function saveFailure(entityType: TranslationEntityType, entityId: string, sourceUpdatedAt: Date, sourceHash: string, errorMessage: string) {
  const current = await prisma.translationEntry.findUnique({
    where: { entityType_entityId_locale: { entityType, entityId, locale: "en" } },
  });
  const hasUsablePreviousTranslation = Boolean(
    current?.slug &&
      current.payload &&
      typeof current.payload === "object" &&
      Object.keys(current.payload as Record<string, unknown>).length > 0,
  );
  if (hasUsablePreviousTranslation) {
    // Keep the last known-good English page public when a refresh fails. The
    // old sourceHash is intentionally retained so a later save retries.
    return prisma.translationEntry.update({
      where: { id: current!.id },
      data: {
        status: "TRANSLATED",
        errorMessage: `Automatic translation refresh failed; previous translation retained. ${errorMessage}`,
      },
    });
  }
  return prisma.translationEntry.upsert({
    where: { entityType_entityId_locale: { entityType, entityId, locale: "en" } },
    create: { entityType, entityId, locale: "en", payload: {}, sourceUpdatedAt, sourceHash, status: "FAILED", errorMessage },
    update: { sourceUpdatedAt, sourceHash, status: "FAILED", errorMessage },
  });
}

async function syncSimpleContentTranslation(entityType: "SITE_CONTENT" | "SITE_CHROME", source: SimpleContentSource, options?: { force?: boolean }) {
  const sourceHash = hashSource({ label: source.label, value: source.value, altText: source.altText || "", imageCaption: source.imageCaption || "", h1: source.h1 || "", metaTitle: source.metaTitle || "", metaDescription: source.metaDescription || "" });
  const current = await prisma.translationEntry.findUnique({ where: { entityType_entityId_locale: { entityType, entityId: source.id, locale: "en" } } });
  if (current?.manualOverride && !options?.force) return current;
  const currentPayload = current?.payload && typeof current.payload === "object" ? current.payload as Record<string, unknown> : {};
  const sourceValueHasMarkup = /<(?:span|strong|em|u|br|i|b|div)\b/i.test(source.value);
  const translatedValue = typeof currentPayload.value === "string" ? currentPayload.value : "";
  const translationLostMarkup = sourceValueHasMarkup && translatedValue.trim().length > 0 && !/<(?:span|strong|em|u|br|i|b|div)\b/i.test(translatedValue);
  // Older SITE_CONTENT translations were generated as plain text even when
  // the Vietnamese source contained inline formatting. Treat those entries
  // as stale so the HTML-preserving translator restores per-range styles.
  if (!options?.force && current?.sourceHash === sourceHash && current.status === "TRANSLATED" && !translationLostMarkup) return current;
  try {
    const config = getProviderConfig();
    const [label, value, altText, imageCaption, h1, metaTitle, metaDescription] = await Promise.all([
      translateText(source.label, config),
      translateHtml(source.value, config),
      translateText(source.altText || "", config),
      translateText(source.imageCaption || "", config),
      translateText(source.h1 || "", config),
      translateText(source.metaTitle || "", config),
      translateText(source.metaDescription || "", config),
    ]);
    return prisma.translationEntry.upsert({
      where: { entityType_entityId_locale: { entityType, entityId: source.id, locale: "en" } },
      create: { entityType, entityId: source.id, locale: "en", payload: { label, value, altText, imageCaption, h1, metaTitle, metaDescription }, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: config.provider, translatedAt: new Date() },
      update: { payload: { label, value, altText, imageCaption, h1, metaTitle, metaDescription }, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: config.provider, manualOverride: false, errorMessage: null, translatedAt: new Date() },
    });
  } catch (error) {
    return saveFailure(entityType, source.id, source.updatedAt, sourceHash, error instanceof Error ? error.message : "Unknown translation error.");
  }
}

export function syncSiteContentTranslation(source: SimpleContentSource, options?: { force?: boolean }) {
  return syncSimpleContentTranslation("SITE_CONTENT", source, options);
}

export function syncSiteChromeTranslation(source: SimpleContentSource, options?: { force?: boolean }) {
  return syncSimpleContentTranslation("SITE_CHROME", source, options);
}

export async function syncProductTranslation(source: ProductSource, options?: { force?: boolean }) {
  const force = Boolean(options?.force);
  const sourceHash = hashSource({ title: source.title, description: source.description, summaryHtml: source.summaryHtml, contentHtml: source.contentHtml, priceText: source.priceText, stockText: source.stockText, imageAlt: source.imageAlt, imageCaption: source.imageCaption, shipperImageAlt: source.shipperImageAlt, shipperImageCaption: source.shipperImageCaption, ogImageAlt: source.ogImageAlt, metaTitle: source.metaTitle, metaDescription: source.metaDescription, gallery: source.gallery.map((item) => ({ id: item.id, altText: item.altText, caption: item.caption })), categoryName: source.categoryName, categoryNameEn: source.categoryNameEn });
  const current = await prisma.translationEntry.findUnique({ where: { entityType_entityId_locale: { entityType: "PRODUCT", entityId: source.id, locale: "en" } } });
  if (current?.manualOverride && !options?.force) return current;
  const currentPayload = current?.payload && typeof current.payload === "object" ? current.payload as Record<string, unknown> : {};
  const hasSummaryTranslation = !source.summaryHtml.trim() || (typeof currentPayload.summaryHtml === "string" && currentPayload.summaryHtml.trim().length > 0);
  const hasContentTranslation = !source.contentHtml.trim() || (typeof currentPayload.contentHtml === "string" && currentPayload.contentHtml.trim().length > 0);
  if (!force && current?.sourceHash === sourceHash && current.status === "TRANSLATED" && hasSummaryTranslation && hasContentTranslation) return current;
  try {
    const translated = await translateProduct(source);
    return prisma.translationEntry.upsert({
      where: { entityType_entityId_locale: { entityType: "PRODUCT", entityId: source.id, locale: "en" } },
      create: { entityType: "PRODUCT", entityId: source.id, locale: "en", slug: translated.slug, payload: translated.payload, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: translated.provider, translatedAt: new Date() },
      update: { slug: translated.slug, payload: translated.payload, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: translated.provider, manualOverride: false, errorMessage: null, translatedAt: new Date() },
    });
  } catch (error) {
    return saveFailure("PRODUCT", source.id, source.updatedAt, sourceHash, error instanceof Error ? error.message : "Unknown translation error.");
  }
}

export async function syncArticleTranslation(source: ArticleSource, options?: { force?: boolean }) {
  const force = Boolean(options?.force);
  const sourceHash = hashSource({ title: source.title, category: source.category, excerpt: source.excerpt, content: source.content, imageAlt: source.imageAlt, imageCaption: source.imageCaption, ogImageAlt: source.ogImageAlt, tags: source.tags, metaTitle: source.metaTitle, metaDescription: source.metaDescription, focusKeyword: source.focusKeyword });
  const current = await prisma.translationEntry.findUnique({ where: { entityType_entityId_locale: { entityType: "NEWS_ARTICLE", entityId: source.id, locale: "en" } } });
  if (current?.manualOverride && !options?.force) return current;
  if (!force && current?.sourceHash === sourceHash && current.status === "TRANSLATED") return current;
  try {
    const translated = await translateArticle(source);
    return prisma.translationEntry.upsert({
      where: { entityType_entityId_locale: { entityType: "NEWS_ARTICLE", entityId: source.id, locale: "en" } },
      create: { entityType: "NEWS_ARTICLE", entityId: source.id, locale: "en", slug: translated.slug, payload: translated.payload, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: translated.provider, translatedAt: new Date() },
      update: { slug: translated.slug, payload: translated.payload, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: translated.provider, manualOverride: false, errorMessage: null, translatedAt: new Date() },
    });
  } catch (error) {
    return saveFailure("NEWS_ARTICLE", source.id, source.updatedAt, sourceHash, error instanceof Error ? error.message : "Unknown translation error.");
  }
}

export async function syncProjectTranslation(source: ProjectSource, options?: { force?: boolean }) {
  const force = Boolean(options?.force);
  const sourceHash = hashSource({ title: source.title, excerpt: source.excerpt, content: source.content, imageAlt: source.imageAlt, imageCaption: source.imageCaption, metaTitle: source.metaTitle, metaDescription: source.metaDescription });
  const current = await prisma.translationEntry.findUnique({ where: { entityType_entityId_locale: { entityType: "PROJECT", entityId: source.id, locale: "en" } } });
  if (current?.manualOverride && !options?.force) return current;
  if (!force && current?.sourceHash === sourceHash && current.status === "TRANSLATED") return current;
  try {
    const config = getProviderConfig();
    const [title, excerpt, content, imageAlt, imageCaption, metaTitle, metaDescription] = await Promise.all([
      translateText(source.title, config), translateHtml(source.excerpt || "", config), translateHtml(source.content || "", config),
      translateText(source.imageAlt || source.title, config), translateText(source.imageCaption || "", config),
      translateText(source.metaTitle || source.title, config), translateText(source.metaDescription || source.excerpt || "", config),
    ]);
    const slug = slugify(title);
    return prisma.translationEntry.upsert({
      where: { entityType_entityId_locale: { entityType: "PROJECT", entityId: source.id, locale: "en" } },
      create: { entityType: "PROJECT", entityId: source.id, locale: "en", slug, payload: { title, excerpt, content, imageAlt, imageCaption, metaTitle: limitSeoText(metaTitle, 65), metaDescription: limitSeoText(metaDescription, 160) }, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: config.provider, translatedAt: new Date() },
      update: { slug, payload: { title, excerpt, content, imageAlt, imageCaption, metaTitle: limitSeoText(metaTitle, 65), metaDescription: limitSeoText(metaDescription, 160) }, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: config.provider, manualOverride: false, errorMessage: null, translatedAt: new Date() },
    });
  } catch (error) {
    return saveFailure("PROJECT", source.id, source.updatedAt, sourceHash, error instanceof Error ? error.message : "Unknown translation error.");
  }
}

const nonTranslatableKeys = new Set(["type", "id", "slug", "href", "url", "image", "imageUrl", "src", "altText"]);

async function translatePageValue(value: unknown, config: TranslationProviderConfig, key?: string): Promise<unknown> {
  if (typeof value === "string") return key && nonTranslatableKeys.has(key) ? value : translateText(value, config);
  if (Array.isArray(value)) return Promise.all(value.map((item) => translatePageValue(item, config)));
  if (value && typeof value === "object") {
    const entries = await Promise.all(Object.entries(value as Record<string, unknown>).map(async ([entryKey, entryValue]) => [entryKey, await translatePageValue(entryValue, config, entryKey)] as const));
    return Object.fromEntries(entries);
  }
  return value;
}

export async function translateSitePage(source: SitePageSource) {
  const config = getProviderConfig();
  const [title, excerpt, metaTitle, metaDescription, sections] = await Promise.all([
    translateText(source.title, config),
    translateText(source.excerpt || "", config),
    translateText(source.metaTitle || source.title, config),
    translateText(source.metaDescription || source.excerpt || "", config),
    translatePageValue(source.sections, config),
  ]);
  return { provider: config.provider, payload: { title, excerpt, metaTitle, metaDescription, sections: sections as Prisma.InputJsonValue }, slug: source.slug };
}

export async function syncSitePageTranslation(source: SitePageSource, options?: { force?: boolean }) {
  const sourceHash = hashSource({ slug: source.slug, title: source.title, excerpt: source.excerpt, sections: source.sections, metaTitle: source.metaTitle, metaDescription: source.metaDescription });
  const current = await prisma.translationEntry.findUnique({ where: { entityType_entityId_locale: { entityType: "SITE_PAGE", entityId: source.id, locale: "en" } } });
  if (current?.manualOverride && !options?.force) return current;
  if (!options?.force && current?.sourceHash === sourceHash && current.status === "TRANSLATED") return current;
  try {
    const translated = await translateSitePage(source);
    return prisma.translationEntry.upsert({
      where: { entityType_entityId_locale: { entityType: "SITE_PAGE", entityId: source.id, locale: "en" } },
      create: { entityType: "SITE_PAGE", entityId: source.id, locale: "en", slug: translated.slug, payload: translated.payload, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: translated.provider, translatedAt: new Date() },
      update: { slug: translated.slug, payload: translated.payload, sourceUpdatedAt: source.updatedAt, sourceHash, status: "TRANSLATED", provider: translated.provider, manualOverride: false, errorMessage: null, translatedAt: new Date() },
    });
  } catch (error) {
    return saveFailure("SITE_PAGE", source.id, source.updatedAt, sourceHash, error instanceof Error ? error.message : "Unknown translation error.");
  }
}
