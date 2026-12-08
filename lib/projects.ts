import { prisma } from "@/lib/prisma";
import { listEnglishArticles } from "@/lib/public-news";
import { optimizedStaticMediaUrl } from "@/lib/static-media";

export const projectFallbacks = [
  ["/assets/service-export.optimized.webp", "Phát triển nguồn hàng nông sản", "Xây dựng nguồn hàng Việt Nam có chất lượng và giá trị bền vững.", "phat-trien-nguon-hang-nong-san"],
  ["/assets/service-sourcing.optimized.webp", "Hợp tác phát triển vùng trà Thái Nguyên", "Kết nối vùng nguyên liệu, phát triển nguồn cung chất lượng và đưa tinh hoa trà Việt đến thị trường trong nước, quốc tế.", "hop-tac-phat-trien-vung-tra-thai-nguyen"],
  ["/assets/news-1.optimized.webp", "Kết nối xuất khẩu", "Đồng hành cùng doanh nghiệp trong chuẩn bị và mở rộng thị trường.", "ket-noi-xuat-khau"],
] as const;

export type FeaturedProject = { id: string; title: string; excerpt: string; content: string; slug: string; href: string; imageUrl: string; imageAlt: string; imageCaption: string; category: string; date: string; };
export const visibleProjectWhere = () => ({ OR: [{ status: "PUBLISHED" as const }, { status: "SCHEDULED" as const, publishedAt: { lte: new Date() } }] });

export async function listFeaturedProjects(language: "vi" | "en" = "vi"): Promise<FeaturedProject[]> {
  const category = await prisma.newsCategory.findUnique({ where: { slug: "du-an" } });
  if (!category) return [];
  if (language === "en") {
    return (await listEnglishArticles(category.id)).slice(0, 3).map((article) => ({
      id: article.source.id,
      title: article.title,
      excerpt: article.excerpt,
      content: article.content,
      slug: article.slug,
      href: `/en/news/${article.slug}`,
      imageUrl: article.source.imageUrl || "/assets/service-export.optimized.webp",
      imageAlt: article.imageAlt,
      imageCaption: article.imageCaption,
      category: article.category,
      date: (article.source.publishedAt || article.source.scheduledAt || article.source.createdAt).toLocaleDateString("en-GB"),
    }));
  }
  const rows = await prisma.newsArticle.findMany({
    where: { categoryId: category.id, ...visibleArticleWhereForProjects() },
    orderBy: [{ isFeatured: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
    take: 3,
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    excerpt: row.excerpt || "",
    content: row.content || row.excerpt || "",
    slug: row.slug,
    href: `/tin-tuc/${row.slug}`,
    imageUrl: optimizedStaticMediaUrl(row.imageUrl) || "/assets/service-export.optimized.webp",
    imageAlt: row.imageAlt || row.title,
    imageCaption: row.imageCaption || "",
    category: row.category,
    date: (row.publishedAt || row.scheduledAt || row.createdAt).toLocaleDateString("vi-VN"),
  }));
}

function visibleArticleWhereForProjects() {
  return { OR: [{ status: "PUBLISHED" as const }, { status: "SCHEDULED" as const, scheduledAt: { lte: new Date() } }] };
}
