import pg from "pg";
import crypto from "node:crypto";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres:password@localhost:5432/gedeco" });
await client.connect();
async function translate(text) {
  if (!text?.trim()) return text || "";
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx"); url.searchParams.set("sl", "vi"); url.searchParams.set("tl", "en"); url.searchParams.set("dt", "t"); url.searchParams.set("q", text);
  const response = await fetch(url); if (!response.ok) throw new Error(`translation ${response.status}`);
  const payload = await response.json(); return Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0].map((part) => Array.isArray(part) ? part[0] : "").join("") : text;
}
const { rows } = await client.query(`SELECT * FROM "Project" WHERE "slug" NOT LIKE 'du-an-kiem-thu%' ORDER BY "sortOrder" ASC`);
for (const row of rows) {
  const [title, excerpt, content, imageAlt] = await Promise.all([translate(row.title), translate(row.excerpt), translate(row.content), translate(row.imageAlt)]);
  const slug = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
  const payload = { title, excerpt, content, imageAlt, imageCaption: await translate(row.imageCaption), metaTitle: title.slice(0, 65), metaDescription: (excerpt || title).slice(0, 160) };
  const sourceHash = crypto.createHash("sha256").update(JSON.stringify({ title: row.title, excerpt: row.excerpt, content: row.content, imageAlt: row.imageAlt, imageCaption: row.imageCaption, metaTitle: null, metaDescription: null })).digest("hex");
  await client.query(`INSERT INTO "TranslationEntry" ("id","entityType","entityId","locale","slug","payload","sourceUpdatedAt","sourceHash","status","provider","manualOverride","translatedAt","updatedAt") VALUES ($1,'PROJECT',$2,'en',$3,$4,$5,$6,'TRANSLATED','google-gtx',false,NOW(),NOW()) ON CONFLICT ("entityType","entityId","locale") DO UPDATE SET "slug"=EXCLUDED."slug","payload"=EXCLUDED."payload","sourceUpdatedAt"=EXCLUDED."sourceUpdatedAt","sourceHash"=EXCLUDED."sourceHash","status"='TRANSLATED',"provider"='google-gtx',"manualOverride"=false,"errorMessage"=NULL,"translatedAt"=NOW(),"updatedAt"=NOW()`, [crypto.randomUUID(), row.id, slug, payload, row.updatedAt, sourceHash]);
  console.log(row.slug, "->", slug);
}
await client.end();
