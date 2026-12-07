import pg from "pg";
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || "postgresql://postgres:password@localhost:5432/gedeco" });
await client.connect();
await client.query(`ALTER TYPE "TranslationEntity" ADD VALUE IF NOT EXISTS 'PROJECT'`);
await client.query(`CREATE TABLE IF NOT EXISTS "Project" ("id" TEXT PRIMARY KEY, "slug" TEXT NOT NULL UNIQUE, "title" TEXT NOT NULL, "excerpt" TEXT, "content" TEXT, "imageUrl" TEXT, "imageAlt" TEXT, "imageCaption" TEXT, "status" "ArticleStatus" NOT NULL DEFAULT 'DRAFT', "metaTitle" TEXT, "metaDescription" TEXT, "canonicalUrl" TEXT, "robotsIndex" BOOLEAN NOT NULL DEFAULT true, "robotsFollow" BOOLEAN NOT NULL DEFAULT true, "isFeatured" BOOLEAN NOT NULL DEFAULT false, "sortOrder" INTEGER NOT NULL DEFAULT 0, "publishedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
await client.query(`CREATE INDEX IF NOT EXISTS "Project_status_isFeatured_sortOrder_idx" ON "Project"("status", "isFeatured", "sortOrder")`);
console.log("project schema applied");
await client.end();
