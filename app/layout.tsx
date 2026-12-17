import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./shop-brand.css";
import "./footer-spacing.css";
import "./dashboard/bimi-dashboard.css";
import { siteConfig } from "@/lib/site-config";
import { getPublicSiteContent } from "@/lib/site-content-public";
import { LanguageAwareSkipLink } from "./components/language-aware-skip-link";
import { CmsOverlayLoader } from "./components/CmsOverlayLoader";
import { CmsAutoTextRuntime } from "./components/CmsAutoTextRuntime";
import { CardClickNavigation } from "./components/card-click-navigation";

export async function generateMetadata(): Promise<Metadata> {
  const { page, media } = await getPublicSiteContent("home", "vi");
  const title = page?.metaTitle || siteConfig.defaultTitle;
  const description = page?.metaDescription || siteConfig.defaultDescription;
  const canonical = page?.canonicalUrl || "/";
  const image = media["hero.banner1"];
  const imageUrl = image?.url || siteConfig.logo;
  const imageAlt = image?.altText || siteConfig.brand;
  return { metadataBase: new URL(siteConfig.officialUrl), title: { default: title, template: `%s | ${siteConfig.brand}` }, description, applicationName: siteConfig.brand, verification: { other: { "msvalidate.01": siteConfig.bingSiteVerification } }, icons: { icon: [{ url: "/assets/logo-new.optimized.webp", type: "image/webp" }], shortcut: ["/assets/logo-new.optimized.webp"] }, alternates: { canonical, languages: { vi: "/", en: "/en", "x-default": "/" } }, robots: { index: page?.robotsIndex ?? true, follow: page?.robotsFollow ?? true }, openGraph: { type: "website", locale: siteConfig.locale, siteName: siteConfig.brand, url: canonical, title, description, images: [{ url: imageUrl, alt: imageAlt }] }, twitter: { card: "summary_large_image", title, description, images: [imageUrl] } };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const headersList = await headers();
  const language = headersList.get("x-gedeco-language") === "en" ? "en" : "vi";
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.brand,
    url: siteConfig.officialUrl,
    logo: new URL(siteConfig.logo, siteConfig.officialUrl).toString(),
    email: siteConfig.email,
    telephone: siteConfig.phone,
    address: {
      "@type": "PostalAddress",
      streetAddress: siteConfig.address,
      addressCountry: "VN",
    },
  };
  const restoreScrollBeforePaint = `
    (() => {
      try {
        const raw = sessionStorage.getItem('gedeco:language-scroll-position');
        if (!raw) return;
        const saved = JSON.parse(raw);
        const targetPath = typeof saved?.targetPath === 'string' ? saved.targetPath : '';
        const y = Number(saved?.y);
        const currentPath = window.location.pathname;
        if (targetPath && Number.isFinite(y) && y > 0 && (currentPath === targetPath || currentPath.startsWith(targetPath + '/'))) {
          document.documentElement.dataset.gedecoRestoringScroll = 'true';
        }
      } catch {}
    })();
  `;
  return (
    <html lang={language}>
      {/* All public routes are server-rendered with their current CMS content.
          Do not hide main/footer while the optional CMS runtime revalidates;
          that hidden state caused a white flash during language navigation. */}
      <body>
        <script dangerouslySetInnerHTML={{ __html: restoreScrollBeforePaint }} />
        <LanguageAwareSkipLink />
        {children}
        <CmsAutoTextRuntime />
        <CardClickNavigation />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organization).replace(/</g, "\\u003c"),
          }}
        />
        <Suspense fallback={null}>
          <CmsOverlayLoader />
        </Suspense>
      </body>
    </html>
  );
}
