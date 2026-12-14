import crypto from "node:crypto";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const endpoint = "https://api.mymemory.translated.net/get";
const cache = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const hash = (value) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fallbackTranslations = new Map([
  ["Nhãn xem chi tiết sản phẩm", "Product details label"], ["Xem chi tiết", "View details"],
  ["Bộ lọc tất cả sản phẩm", "All products filter"], ["Tất cả", "All"],
  ["Nhãn sắp xếp sản phẩm", "Product sort label"], ["Sắp xếp", "Sort"],
  ["Sắp xếp mặc định", "Default sort"], ["Mặc định", "Default"],
  ["Tên A–Z", "Name A–Z"], ["Tên Z–A", "Name Z–A"],
  ["Sắp xếp tên A-Z", "Sort by name A-Z"], ["Sắp xếp tên Z-A", "Sort by name Z-A"],
  ["Gợi ý tìm sản phẩm", "Product search hint"], ["Tìm sản phẩm...", "Search products..."],
  ["Nhãn đặt lại bộ lọc", "Reset filter label"], ["Đặt lại", "Reset"],
  ["Trạng thái tìm sản phẩm", "Product search status"], ["Đang tìm...", "Searching..."],
  ["Đơn vị số lượng sản phẩm", "Product count unit"], ["sản phẩm", "products"],
  ["Nhãn trang trước sản phẩm", "Previous products page label"], ["Trang trước", "Previous"],
  ["Nhãn trang sau sản phẩm", "Next products page label"], ["Trang sau", "Next"],
  ["Trạng thái không có sản phẩm", "No products status"], ["Không tìm thấy sản phẩm phù hợp", "No matching products found"],
  ["Gợi ý khi không có sản phẩm", "No products hint"], ["Thử từ khóa khác hoặc đặt lại bộ lọc.", "Try another keyword or reset the filter."],
  ["Nhãn xem toàn bộ sản phẩm", "View all products label"], ["Xem tất cả sản phẩm", "View all products"],
  ["Nhãn tình trạng sản phẩm", "Product status label"], ["Tình trạng:", "Status:"],
  ["Nhãn mô tả sản phẩm", "Product description label"], ["MÔ TẢ SẢN PHẨM", "PRODUCT DESCRIPTION"],
  ["Tiêu đề sản phẩm liên quan", "Related products title"], ["SẢN PHẨM LIÊN QUAN", "RELATED PRODUCTS"],
  ["Nhãn sản phẩm liên quan trước", "Previous related product label"], ["Sản phẩm trước", "Previous product"],
  ["Nhãn sản phẩm liên quan sau", "Next related product label"], ["Sản phẩm tiếp theo", "Next product"],
  ["Nhãn ảnh sản phẩm đang cập nhật", "Product image loading label"], ["Hình ảnh đang cập nhật", "Image loading"],
  ["Hình ảnh sản phẩm đang cập nhật", "Product image loading"],
  ["Nhãn ảnh sản phẩm đang cập nhật", "Product image loading label"], ["Hình ảnh đang được cập nhật", "Image is being updated"],
  ["Nhãn ảnh sản phẩm sắp cập nhật", "Product image update label"], ["Hình ảnh đang cập nhật", "Image updating"],
]);

async function translateText(input) {
  const source = String(input || "");
  if (!source.trim()) return source;
  if (cache.has(source)) return cache.get(source);
  const chunks = source.length > 900 ? (source.match(/.{1,800}(?:\s+|$)/g) || [source]) : [source];
  const translated = [];
  for (const chunk of chunks) {
    const url = new URL(endpoint);
    url.searchParams.set("langpair", "vi|en");
    url.searchParams.set("q", chunk);
    let result = "";
    for (let attempt = 0; attempt < 2 && !result; attempt += 1) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
        const payload = response.ok ? await response.json() : null;
        result = payload?.responseData?.translatedText?.trim() || "";
      } catch {}
      if (!result) await sleep(500 * (attempt + 1));
    }
    if (!result.trim()) {
      const fallback = fallbackTranslations.get(chunk.trim());
      if (fallback) result = fallback;
      else throw new Error(`Không dịch được: ${source.slice(0, 80)}`);
    }
    translated.push(result);
  }
  const value = translated.join("");
  cache.set(source, value);
  return value;
}

async function translateHtml(input) {
  const parts = String(input || "").split(/(<[^>]+>)/g);
  return (await Promise.all(parts.map((part) => !part || /^<[^>]+>$/.test(part) || !part.trim() ? part : translateText(part)))).join("");
}

async function syncRow(row, entityType, fields) {
  const source = Object.fromEntries(fields.map((field) => [field, row[field] || ""]));
  const sourceHash = hash(source);
  if (row.manualOverride) return "manual";
  if (row.translationId && row.sourceHash === sourceHash && row.status === "TRANSLATED" && row.payload?.value !== undefined) return "current";
  const [label, value, altText, imageCaption, h1, metaTitle, metaDescription] = await Promise.all([
    translateText(source.label), translateHtml(source.value), translateText(source.altText), translateText(source.imageCaption), translateText(source.h1), translateText(source.metaTitle), translateText(source.metaDescription),
  ]);
  const payload = JSON.stringify({ label, value, altText, imageCaption, h1, metaTitle, metaDescription });
  await pool.query(`
    INSERT INTO "TranslationEntry" ("id","entityType","entityId","locale","payload","sourceUpdatedAt","sourceHash","status","provider","manualOverride","translatedAt","updatedAt")
    VALUES ($1,$2,$3,'en',$4,$5,$6,'TRANSLATED','google-gtx',false,NOW(),NOW())
    ON CONFLICT ("entityType","entityId","locale") DO UPDATE SET "payload"=EXCLUDED."payload","sourceUpdatedAt"=EXCLUDED."sourceUpdatedAt","sourceHash"=EXCLUDED."sourceHash","status"='TRANSLATED',"provider"='google-gtx',"manualOverride"=false,"errorMessage"=NULL,"translatedAt"=NOW(),"updatedAt"=NOW()
  `, [row.translationId || crypto.randomUUID(), entityType, row.id, payload, row.updatedAt, sourceHash]);
  return "translated";
}

const contentRows = (await pool.query(`
  SELECT d.*, p."h1", p."metaTitle", p."metaDescription", t."id" AS "translationId", t."sourceHash", t."status", t."manualOverride", t."payload"
  FROM "SiteDynamicContent" d JOIN "SiteContentPage" p ON p."pageKey"=d."pageKey"
  LEFT JOIN "TranslationEntry" t ON t."entityType"='SITE_CONTENT' AND t."entityId"=d."id" AND t."locale"='en'
  ORDER BY d."pageKey", d."sortOrder"
`)).rows;
const chromeRows = (await pool.query(`
  SELECT d.*, t."id" AS "translationId", t."sourceHash", t."status", t."manualOverride", t."payload"
  FROM "SiteChromeContent" d
  LEFT JOIN "TranslationEntry" t ON t."entityType"='SITE_CHROME' AND t."entityId"=d."id" AND t."locale"='en'
  ORDER BY d."area", d."sortOrder"
`)).rows;

const stats = { translated: 0, current: 0, manual: 0, failed: 0 };
for (const row of [...contentRows, ...chromeRows]) {
  const entityType = contentRows.includes(row) ? "SITE_CONTENT" : "SITE_CHROME";
  try {
    const result = await syncRow(row, entityType, ["label", "value", "altText", "imageCaption", ...(entityType === "SITE_CONTENT" ? ["h1", "metaTitle", "metaDescription"] : ["h1", "metaTitle", "metaDescription"])]);
    stats[result] += 1;
  } catch (error) {
    stats.failed += 1;
    console.error(`${entityType}:${row.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
console.log(JSON.stringify({ ...stats, contentRows: contentRows.length, chromeRows: chromeRows.length }));
await pool.end();
