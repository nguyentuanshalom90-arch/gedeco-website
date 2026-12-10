import { CTA, InnerHero, InnerPage, NewsCard } from "./inner-pages";
import { listFeaturedProjects } from "@/lib/projects";
import { getPublicSiteContent } from "@/lib/site-content-public";

export const dynamic = "force-dynamic";

export async function ProjectListingPage({ language = "vi" }: { language?: "vi" | "en" }) {
  const english = language === "en";
  const items = await listFeaturedProjects(language);
  const content = await getPublicSiteContent("du-an", language).catch(() => ({ page: null, values: {}, staticValues: {}, media: {}, textStyles: {}, translatedKeys: [] }));
  const values = content.values as Record<string, string>;
  const staticValues = content.staticValues as Record<string, string>;
  const media = content.media as Record<string, { url: string }>;
  const translatedKeys = new Set(content.translatedKeys || []);
  const text = (key: string, vi: string, en: string) => english ? translatedKeys.has(key) ? values[key] || staticValues[key] || en : en : values[key] || staticValues[key] || vi;
  const heroImage = media["hero.image"]?.url || "/assets/banner-1.optimized.webp";
  const ctaImage = media["cta.image"]?.url || "/assets/banner-2.optimized.webp";
  return <InnerPage active={english ? "Projects" : "Dự án"} pageClass="news-design" language={language} textStyles={content.textStyles}>
    <InnerHero eyebrow={text("hero.eyebrow", "DỰ ÁN GEDECO", "GEDECO PROJECTS")} title={text("hero.title", "Dự án tiêu biểu", "Featured projects")} subtitle={text("hero.subtitle", "Những dự án và chương trình hợp tác tạo nên giá trị bền vững cùng GEDECO.", "Projects and cooperation programmes creating sustainable value with GEDECO.")} image={heroImage} imageAlt={english ? "GEDECO projects" : "Dự án GEDECO"} eyebrowCmsKey="hero.eyebrow" titleCmsKey="hero.title" subtitleCmsKey="hero.subtitle" imageCmsKey="hero.image" />
    <section className="inner-news-list"><div className="container"><div className="inner-title"><p className="eyebrow gold-text" data-cms-key="list.eyebrow">{text("list.eyebrow", "DỰ ÁN TIÊU BIỂU", "FEATURED PROJECTS")}</p><h2 data-cms-key="list.title">{text("list.title", "Các dự án đang triển khai", "Our projects")}</h2></div>{items.length ? <div className="news-three-column-grid">{items.map((project) => <NewsCard key={project.id} item={[project.imageUrl, "GEDECO", "", project.title]} href={project.href} excerpt={project.excerpt} imageAlt={project.imageAlt} imageCaption={project.imageCaption} readLabel={english ? "View project" : "Xem chi tiết"} readLabelCmsKey="list.readLabel" />)}</div> : <p className="news-empty-state">{english ? "No projects have been published yet." : "Chưa có dự án đã xuất bản."}</p>}</div></section>
    <CTA language={language} eyebrow={english ? "CONTACT GEDECO" : "LIÊN HỆ VỚI GEDECO"} title={english ? "Build the next opportunity with us" : "Cùng GEDECO tạo nên cơ hội mới"} text={english ? "Connect with GEDECO to explore cooperation opportunities." : "Kết nối với GEDECO để khám phá cơ hội hợp tác."} image={ctaImage} imageAlt={english ? "Connect with GEDECO" : "Kết nối cùng GEDECO"} primaryLabel={english ? "Contact us" : "Liên hệ ngay"} secondaryLabel={english ? "Send an enquiry" : "Gửi yêu cầu tư vấn"} />
  </InnerPage>;
}
