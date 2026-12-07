import pg from "pg";
import crypto from "node:crypto";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres:password@localhost:5432/gedeco" });
await client.connect();
await client.query(`DELETE FROM "Project" WHERE "slug" = 'hop-tac-san-pham-tra'`);
const rows = [
  ["phat-trien-nguon-hang-nong-san", "Phát triển nguồn hàng nông sản", "Xây dựng nguồn hàng Việt Nam có chất lượng và giá trị bền vững.", "/assets/service-export.optimized.webp", 0],
  ["hop-tac-phat-trien-vung-tra-thai-nguyen", "Hợp tác phát triển vùng trà Thái Nguyên", "Kết nối vùng nguyên liệu, phát triển nguồn cung chất lượng và đưa tinh hoa trà Việt đến thị trường trong nước, quốc tế.", "/assets/service-sourcing.optimized.webp", 1],
  ["ket-noi-xuat-khau", "Kết nối xuất khẩu", "Đồng hành cùng doanh nghiệp trong chuẩn bị và mở rộng thị trường.", "/assets/news-1.optimized.webp", 2],
];
for (const [slug, title, excerpt, imageUrl, sortOrder] of rows) await client.query(`INSERT INTO "Project" ("id","slug","title","excerpt","content","imageUrl","imageAlt","status","isFeatured","sortOrder","publishedAt","updatedAt") VALUES ($1,$2,$3,$4,$4,$5,$3,'PUBLISHED',true,$6,NOW(),NOW()) ON CONFLICT ("slug") DO UPDATE SET "title"=EXCLUDED."title", "excerpt"=EXCLUDED."excerpt", "content"=EXCLUDED."content", "imageUrl"=EXCLUDED."imageUrl", "imageAlt"=EXCLUDED."imageAlt", "status"=EXCLUDED."status", "isFeatured"=EXCLUDED."isFeatured", "sortOrder"=EXCLUDED."sortOrder", "updatedAt"=NOW()`, [crypto.randomUUID(), slug, title, excerpt, imageUrl, sortOrder]);
console.log("seeded projects", rows.length);
await client.end();
