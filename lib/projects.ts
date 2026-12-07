import { prisma } from "@/lib/prisma";
import { optimizedStaticMediaUrl } from "@/lib/static-media";

export const projectFallbacks = [
  ["/assets/service-export.optimized.webp", "Phát triển nguồn hàng nông sản", "Xây dựng nguồn hàng Việt Nam có chất lượng và giá trị bền vững.", "phat-trien-nguon-hang-nong-san"],
  ["/assets/service-sourcing.optimized.webp", "Hợp tác phát triển vùng trà Thái Nguyên", "Kết nối vùng nguyên liệu, phát triển nguồn cung chất lượng và đưa tinh hoa trà Việt đến thị trường trong nước, quốc tế.", "hop-tac-phat-trien-vung-tra-thai-nguyen"],
  ["/assets/news-1.optimized.webp", "Kết nối xuất khẩu", "Đồng hành cùng doanh nghiệp trong chuẩn bị và mở rộng thị trường.", "ket-noi-xuat-khau"],
] as const;

export type FeaturedProject = { id: string; title: string; excerpt: string; content: string; slug: string; href: string; imageUrl: string; imageAlt: string; imageCaption: string; category: string; date: string; };
export const visibleProjectWhere = () => ({ OR: [{ status: "PUBLISHED" as const }, { status: "SCHEDULED" as const, publishedAt: { lte: new Date() } }] });

export async function listFeaturedProjects(language: "vi" | "en" = "vi"): Promise<FeaturedProject[]> {
  const rows = await prisma.project.findMany({ where: visibleProjectWhere(), orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { publishedAt: "desc" }, { createdAt: "desc" }], take: 3 });
  const translations = language === "en" && rows.length ? await prisma.translationEntry.findMany({ where: { entityType: "PROJECT", locale: "en", entityId: { in: rows.map((row) => row.id) }, status: "TRANSLATED" } }) : [];
  const byId = new Map(translations.map((translation) => [translation.entityId, translation]));
  return rows.map((row) => {
    const payload = byId.get(row.id)?.payload && typeof byId.get(row.id)?.payload === "object" && !Array.isArray(byId.get(row.id)?.payload) ? byId.get(row.id)!.payload as Record<string, unknown> : {};
    const title = language === "en" && typeof payload.title === "string" && payload.title.trim() ? payload.title : row.title;
    const excerpt = language === "en" && typeof payload.excerpt === "string" ? payload.excerpt : row.excerpt || "";
    const slug = language === "en" ? byId.get(row.id)?.slug || row.slug : row.slug;
    return { id: row.id, title, excerpt, content: language === "en" && typeof payload.content === "string" ? payload.content : row.content || excerpt, slug, href: language === "en" ? `/en/projects/${slug}` : `/du-an/${slug}`, imageUrl: optimizedStaticMediaUrl(row.imageUrl) || "/assets/service-export.optimized.webp", imageAlt: language === "en" && typeof payload.imageAlt === "string" ? payload.imageAlt : row.imageAlt || title, imageCaption: language === "en" && typeof payload.imageCaption === "string" ? payload.imageCaption : row.imageCaption || "", category: language === "en" ? "PROJECT" : "DỰ ÁN", date: (row.publishedAt || row.createdAt).toLocaleDateString(language === "en" ? "en-GB" : "vi-VN") };
  });
}
