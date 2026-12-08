import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { InnerPage, Icon } from "../../../components/inner-pages";
import { ArticleContent, ArticleExcerpt } from "@/app/components/article-content";
import { listEnglishProjects } from "@/lib/public-projects";

export const dynamic = "force-dynamic";

export default async function EnglishProjectDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = (await listEnglishProjects()).find((item) => item.slug === slug || item.row.slug === slug);
  if (!project) notFound();
  if (project.slug !== slug) permanentRedirect(`/en/projects/${project.slug}`);

  return <InnerPage active="Projects" pageClass="article-design" language="en" alternateVietnamesePath={`/du-an/${project.row.slug}`}>
    <section className="article-hero" style={{ backgroundImage: `linear-gradient(90deg,rgba(3,25,54,.88),rgba(3,25,54,.28)),url('${project.imageUrl}')` }}><div className="container"><nav className="article-breadcrumb" aria-label="Breadcrumb"><Link href="/en">Home</Link><span>›</span><Link href="/en/projects">Projects</Link><span>›</span><span>{project.title}</span></nav><p className="eyebrow">GEDECO PROJECT</p><h1>{project.title}</h1></div></section>
    <article className="article-layout"><div className="container article-grid"><div className="article-main"><p className="article-lead"><ArticleExcerpt content={project.excerpt} fallback="Latest projects and cooperation opportunities from GEDECO." /></p><figure><img className="article-cover" src={project.imageUrl} alt={project.imageAlt}/>{project.imageCaption ? <figcaption>{project.imageCaption}</figcaption> : null}</figure><ArticleContent content={project.content} emptyText="Project content is being updated."/><div className="article-share"><span>Share project</span><a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`https://gedeco.vn/en/projects/${project.slug}`)}`} target="_blank" rel="noreferrer" aria-label="Share project on Facebook"><Icon name="facebook" /></a></div></div><aside className="article-side"><div className="side-box"><h3>Explore more</h3><Link className="article-related-item" href="/en/projects">← All projects</Link><Link className="article-related-item" href="/en/contact">Contact GEDECO →</Link></div></aside></div></article>
  </InnerPage>;
}
