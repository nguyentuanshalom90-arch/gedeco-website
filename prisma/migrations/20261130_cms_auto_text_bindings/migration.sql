ALTER TABLE "SiteDynamicContent"
  ADD COLUMN IF NOT EXISTS "autoSelector" TEXT,
  ADD COLUMN IF NOT EXISTS "autoSourceValue" TEXT;

CREATE INDEX IF NOT EXISTS "SiteDynamicContent_pageKey_autoSelector_idx"
  ON "SiteDynamicContent"("pageKey", "autoSelector");
