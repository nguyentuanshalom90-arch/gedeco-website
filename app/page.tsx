import HomeLanguagePage from "./components/home-language-page";
import { getFeaturedNews } from "@/lib/featured-news";
import { getPublicSiteContent } from "@/lib/site-content-public";
import { listFeaturedProjects } from "@/lib/projects";
import { absoluteUrl, siteConfig } from "@/lib/site-config";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [viContent, viNews, viProjects, enContent, enNews, enProjects] = await Promise.all([
    getPublicSiteContent("home", "vi"), getFeaturedNews("vi"), listFeaturedProjects("vi"),
    getPublicSiteContent("home", "en"), getFeaturedNews("en"), listFeaturedProjects("en"),
  ]);
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.brand,
    url: absoluteUrl("/"),
    inLanguage: "vi-VN",
  };
  return (
    <>
      <HomeLanguagePage initialLanguage="vi" vietnamese={{ content: viContent, news: viNews, projects: viProjects }} english={{ content: enContent, news: enNews, projects: enProjects }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(website).replace(/</g, "\\u003c") }} />
    </>
  );
}
