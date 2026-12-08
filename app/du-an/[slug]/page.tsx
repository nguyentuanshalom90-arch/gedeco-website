import Link from "next/link";
import { notFound } from "next/navigation";
import { InnerPage, Icon } from "../../components/inner-pages";
import { ArticleContent, ArticleExcerpt } from "@/app/components/article-content";
import { prisma } from "@/lib/prisma";
import { optimizedStaticMediaUrl } from "@/lib/static-media";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await prisma.project.findUnique({ where: { slug } });
  const visible = project && (project.status === "PUBLISHED" || (project.status === "SCHEDULED" && project.publishedAt && project.publishedAt <= new Date()));
  if (!project || !visible) notFound();
  const translation = await prisma.translationEntry.findUnique({ where: { entityType_entityId_locale: { entityType: "PROJECT", entityId: project.id, locale: "en" } } });
  const related = await prisma.project.findMany({ where: { id: { not: project.id }, OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishedAt: { lte: new Date() } }] }, orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }], take: 3 });
  const image = optimizedStaticMediaUrl(project.imageUrl) || "/assets/banner-1.optimized.webp";
  const published = project.publishedAt || project.createdAt;

  return <InnerPage active="Dự án" pageClass="article-design" alternateEnglishPath={translation?.slug ? `/en/projects/${translation.slug}` : null}>
    <section className="article-hero" style={{ backgroundImage: `linear-gradient(90deg,rgba(3,25,54,.88),rgba(3,25,54,.28)),url('${image}')` }}><div className="container"><nav className="article-breadcrumb" aria-label="Breadcrumb"><Link href="/">Trang chủ</Link><span>›</span><Link href="/du-an">Dự án</Link><span>›</span><span>{project.title}</span></nav><p className="eyebrow">DỰ ÁN GEDECO</p><h1>{project.title}</h1><div className="article-meta"><span>▣ {published.toLocaleDateString("vi-VN")}</span><span>◉ GEDECO</span><span>Chia sẻ:</span><a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`https://gedeco.vn/du-an/${project.slug}`)}`} target="_blank" rel="noreferrer" aria-label="Chia sẻ lên Facebook"><Icon name="facebook"/></a><a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(`https://gedeco.vn/du-an/${project.slug}`)}`} target="_blank" rel="noreferrer" aria-label="Chia sẻ lên LinkedIn"><Icon name="linkedin"/></a></div></div></section>
    <article className="article-layout"><div className="container article-grid"><div className="article-main"><p className="article-lead"><ArticleExcerpt content={project.excerpt} fallback="Cập nhật những dự án và cơ hội hợp tác mới nhất từ GEDECO." /></p><figure><img className="article-cover" src={image} alt={project.imageAlt || project.title}/>{project.imageCaption ? <figcaption>{project.imageCaption}</figcaption> : null}</figure><ArticleContent content={project.content} emptyText="Nội dung dự án đang được cập nhật."/><div className="article-share"><span>Chia sẻ dự án</span><a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`https://gedeco.vn/du-an/${project.slug}`)}`} target="_blank" rel="noreferrer" aria-label="Chia sẻ lên Facebook"><Icon name="facebook"/></a><a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(`https://gedeco.vn/du-an/${project.slug}`)}`} target="_blank" rel="noreferrer" aria-label="Chia sẻ lên LinkedIn"><Icon name="linkedin"/></a></div></div><aside className="article-side"><div className="side-box"><h3>Dự án liên quan</h3>{related.map((item) => <Link className="article-related-item" key={item.id} href={`/du-an/${item.slug}`}><img src={optimizedStaticMediaUrl(item.imageUrl) || "/assets/service-export.optimized.webp"} alt={item.imageAlt || item.title}/><span><b>{item.title}</b><small>{(item.publishedAt || item.createdAt).toLocaleDateString("vi-VN")}</small></span></Link>)}</div><div className="article-newsletter"><p className="eyebrow">KẾT NỐI CÙNG GEDECO</p><h3>Khám phá cơ hội hợp tác</h3><p>Kết nối với GEDECO để tìm hiểu thêm về các dự án và nguồn hàng.</p><Link className="button button-gold" href="/lien-he">Liên hệ ngay <Icon name="arrow"/></Link></div></aside></div></article>
  </InnerPage>;
}
