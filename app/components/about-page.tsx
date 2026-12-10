import { getPublicSiteContent } from "@/lib/site-content-public";
import AboutPageClient from "./about-page-client";

export default async function SharedAboutPage({ language = "vi" }: { language?: "vi" | "en" }) {
  const [vietnamese, english] = await Promise.all([
    getPublicSiteContent("gioi-thieu", "vi"),
    getPublicSiteContent("gioi-thieu", "en"),
  ]);
  return <AboutPageClient initialLanguage={language} vietnamese={vietnamese} english={english} />;
}
