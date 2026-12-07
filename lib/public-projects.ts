import { prisma } from "@/lib/prisma";
import { optimizedStaticMediaUrl } from "@/lib/static-media";
export async function listEnglishProjects() {
  const rows = await prisma.project.findMany({ where: { OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishedAt: { lte: new Date() } }] }, orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }] });
  const translations = await prisma.translationEntry.findMany({ where: { entityType: "PROJECT", locale: "en", entityId: { in: rows.map((row) => row.id) }, status: "TRANSLATED" } });
  const byId = new Map(translations.map((translation) => [translation.entityId, translation]));
  return rows.map((row) => { const translation = byId.get(row.id); const payload = translation?.payload && typeof translation.payload === "object" && !Array.isArray(translation.payload) ? translation.payload as Record<string, unknown> : {}; return { row, translation, title: typeof payload.title === "string" && payload.title.trim() ? payload.title : row.title, excerpt: typeof payload.excerpt === "string" ? payload.excerpt : row.excerpt || "", content: typeof payload.content === "string" ? payload.content : row.content || row.excerpt || "", slug: translation?.slug || row.slug, imageUrl: optimizedStaticMediaUrl(row.imageUrl) || "/assets/service-export.optimized.webp", imageAlt: typeof payload.imageAlt === "string" ? payload.imageAlt : row.imageAlt || row.title, imageCaption: typeof payload.imageCaption === "string" ? payload.imageCaption : row.imageCaption || "" }; });
}
