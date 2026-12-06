import crypto from "node:crypto";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const provider = process.env.TRANSLATION_PROVIDER || "google-gtx";
if (provider !== "google-gtx" && provider !== "google-public") throw new Error(`Backfill chỉ cho phép Google GTX, provider hiện tại: ${provider}`);
const base = "https://translate.googleapis.com/translate_a/single";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function tr(text) {
  if (!String(text || "").trim()) return text || "";
  const url = new URL(base);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    url.searchParams.set("client", "gtx"); url.searchParams.set("sl", "vi"); url.searchParams.set("tl", "en"); url.searchParams.set("dt", "t"); url.searchParams.set("format", "text"); url.searchParams.set("q", text);
    const response = await fetch(url);
    if (response.ok) {
      const payload = await response.json();
      const value = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0].map((part) => part?.[0] || "").join("") : "";
      if (value.trim()) return value;
    }
    await sleep(700 * (attempt + 1));
  }
  throw new Error(`Không dịch được: ${String(text).slice(0, 80)}`);
}
async function html(value) {
  const parts = String(value || "").split(/(<[^>]+>)/g);
  const out = [];
  for (const part of parts) out.push(!part || /^<[^>]+>$/.test(part) || !part.trim() ? part : await tr(part));
  return out.join("");
}
const slugify = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
const hash = (value) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const limit = (value, n) => String(value || "").trim().slice(0, n).trim();
async function save(type, id, slug, payload, updatedAt, source) {
  await pool.query(`INSERT INTO "TranslationEntry" ("id","entityType","entityId","locale","slug","payload","sourceUpdatedAt","sourceHash","status","provider","manualOverride","translatedAt","updatedAt") VALUES ($1,$2,$3,'en',$4,$5,$6,$7,'TRANSLATED','google-gtx',false,NOW(),NOW()) ON CONFLICT ("entityType","entityId","locale") DO UPDATE SET "slug"=EXCLUDED."slug","payload"=EXCLUDED."payload","sourceUpdatedAt"=EXCLUDED."sourceUpdatedAt","sourceHash"=EXCLUDED."sourceHash","status"='TRANSLATED',"provider"='google-gtx',"manualOverride"=false,"errorMessage"=NULL,"translatedAt"=NOW(),"updatedAt"=NOW()`, [crypto.randomUUID(), type, id, slug || null, JSON.stringify(payload), updatedAt, hash(source)]);
}
async function translateObject(value, key = "") {
  if (typeof value === "string") return ["type", "id", "slug", "href", "url", "image", "imageUrl", "src", "altText"].includes(key) ? value : tr(value);
  if (Array.isArray(value)) return Promise.all(value.map((item) => translateObject(item)));
  if (value && typeof value === "object") return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await translateObject(v, k)])));
  return value;
}

const products = (await pool.query('SELECT p.*, c."name" AS "categoryName", c."nameEn" AS "categoryNameEn" FROM "Product" p JOIN "ProductCategory" c ON c."id"=p."categoryId"')).rows;
for (const p of products) {
  const gallery = (await pool.query('SELECT "id","altText","caption" FROM "ProductMedia" WHERE "productId"=$1 ORDER BY "sortOrder"', [p.id])).rows;
  const [title, description, summaryHtml, contentHtml, priceText, stockText, imageAlt, imageCaption, shipperImageAlt, shipperImageCaption, ogImageAlt, metaTitle, metaDescription, category] = await Promise.all([tr(p.title), tr(p.description), html(p.summaryHtml), html(p.contentHtml), tr(p.priceText), tr(p.stockText), tr(p.imageAlt), tr(p.imageCaption), tr(p.shipperImageAlt), tr(p.shipperImageCaption), tr(p.ogImageAlt), tr(p.metaTitle || p.title), tr(p.metaDescription || p.description), tr(p.categoryName)]);
  const galleryPayload = {};
  for (const item of gallery) { galleryPayload[`galleryAlt_${item.id}`] = await tr(item.altText); galleryPayload[`galleryCaption_${item.id}`] = await tr(item.caption); }
  const source = { title:p.title,description:p.description,summaryHtml:p.summaryHtml,contentHtml:p.contentHtml,priceText:p.priceText,stockText:p.stockText,imageAlt:p.imageAlt,imageCaption:p.imageCaption,shipperImageAlt:p.shipperImageAlt,shipperImageCaption:p.shipperImageCaption,ogImageAlt:p.ogImageAlt,metaTitle:p.metaTitle,metaDescription:p.metaDescription,gallery,categoryName:p.categoryName };
  await save("PRODUCT", p.id, slugify(title), { title, description, summaryHtml, contentHtml, priceText, stockText, imageAlt, imageCaption, shipperImageAlt, shipperImageCaption, ogImageAlt, metaTitle:limit(metaTitle,65), metaDescription:limit(metaDescription,160), category, ...galleryPayload }, p.updatedAt, source);
  console.log(`PRODUCT ${p.id}`);
}
const articles = (await pool.query('SELECT * FROM "NewsArticle"')).rows;
for (const a of articles) {
  const [title, category, excerpt, imageAlt, imageCaption, ogImageAlt, metaTitle, metaDescription, focusKeyword, content] = await Promise.all([tr(a.title), tr(a.category), tr(a.excerpt), tr(a.imageAlt || a.title), tr(a.imageCaption), tr(a.ogImageAlt || a.imageAlt || a.title), tr(a.metaTitle || a.title), tr(a.metaDescription || a.excerpt), tr(a.focusKeyword), html(a.content)]);
  const tags = await Promise.all((a.tags || []).map((tag) => tr(tag)));
  const source = {title:a.title,category:a.category,excerpt:a.excerpt,content:a.content,imageAlt:a.imageAlt,imageCaption:a.imageCaption,ogImageAlt:a.ogImageAlt,tags:a.tags,metaTitle:a.metaTitle,metaDescription:a.metaDescription,focusKeyword:a.focusKeyword};
  await save("NEWS_ARTICLE", a.id, slugify(title), { title, category, excerpt, content, imageAlt, imageCaption, ogImageAlt, metaTitle:limit(metaTitle,65), metaDescription:limit(metaDescription,160), focusKeyword, tags:JSON.stringify(tags) }, a.updatedAt, source);
  console.log(`NEWS_ARTICLE ${a.id}`);
}
const simple = [
  ['SITE_CONTENT', 'SELECT d.*, p."h1", p."metaTitle", p."metaDescription" FROM "SiteDynamicContent" d JOIN "SiteContentPage" p ON p."pageKey"=d."pageKey"', (r) => ({label:r.label,value:r.value,altText:r.altText,imageCaption:r.imageCaption,h1:r.h1,metaTitle:r.metaTitle,metaDescription:r.metaDescription})],
  ['SITE_CHROME', 'SELECT * FROM "SiteChromeContent"', (r) => ({label:r.label,value:r.value,altText:r.altText,imageCaption:r.imageCaption,h1:"",metaTitle:"",metaDescription:""})],
];
for (const [type, query, shape] of simple) for (const r of (await pool.query(query)).rows) {
  const s = shape(r); const [label,value,altText,imageCaption,h1,metaTitle,metaDescription] = await Promise.all([tr(s.label),html(s.value),tr(s.altText),tr(s.imageCaption),tr(s.h1),tr(s.metaTitle),tr(s.metaDescription)]);
  await save(type, r.id, null, {label,value,altText,imageCaption,h1,metaTitle,metaDescription}, r.updatedAt, s);
  console.log(`${type} ${r.id}`);
}
for (const r of (await pool.query('SELECT * FROM "SitePage"')).rows) {
  const [title,excerpt,metaTitle,metaDescription,sections] = await Promise.all([tr(r.title),tr(r.excerpt),tr(r.metaTitle || r.title),tr(r.metaDescription || r.excerpt),translateObject(r.sections)]);
  await save("SITE_PAGE", r.id, r.slug, {title,excerpt,metaTitle,metaDescription,sections}, r.updatedAt, {slug:r.slug,title:r.title,excerpt:r.excerpt,sections:r.sections,metaTitle:r.metaTitle,metaDescription:r.metaDescription});
  console.log(`SITE_PAGE ${r.id}`);
}
console.log('BACKFILL_OK');
await pool.end();
