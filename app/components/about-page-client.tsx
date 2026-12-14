"use client";

import { useLayoutEffect, useState } from "react";
import type { getPublicSiteContent } from "@/lib/site-content-public";
import { CTA, Icon, InnerHero, InnerPage, type InnerIcon } from "./inner-pages";

type AboutContent = Awaited<ReturnType<typeof getPublicSiteContent>>;

export default function AboutPageClient({ vietnamese, english, initialLanguage }: { vietnamese: AboutContent; english: AboutContent; initialLanguage: "vi" | "en" }) {
  const [language, setLanguage] = useState(initialLanguage);
  useLayoutEffect(() => {
    const syncLanguage = () => setLanguage(window.location.pathname === "/en/about" ? "en" : "vi");
    window.addEventListener("popstate", syncLanguage);
    window.addEventListener("gedeco:instant-language", syncLanguage);
    return () => {
      window.removeEventListener("popstate", syncLanguage);
      window.removeEventListener("gedeco:instant-language", syncLanguage);
    };
  }, []);
  const en = language === "en";
  const content = en ? english : vietnamese;
  const translated = new Set(content.translatedKeys);
  const text = (key: string, vi: string, english: string) => en ? (translated.has(key) ? content.values[key] || english : english) : content.values[key] || vi;
  const media = content.media["intro.image"];
  const introImage = media?.url || "/assets/banner-2.optimized.webp";
  const introAlt = en ? (translated.has("intro.image") ? media?.altText || "GEDECO activities" : "GEDECO activities") : media?.altText || "Hoạt động của Công ty Cổ phần GEDECO";
  const values: Array<[InnerIcon, string, string]> = [
    ["globe", text("values.1.title", "Sứ mệnh", "Mission"), text("values.1.body", "Luôn đề cao Chất lượng - Giá trị - Chuyên nghiệp - Nhân văn.", "Quality, value, professionalism and humanity guide everything we do.")],
    ["handshake", text("values.2.title", "Giá trị cốt lõi", "Core values"), text("values.2.body", "Gedeco liên kết sản xuất và thương mại nhiều lĩnh vực và sản phẩm khác nhau. Chúng tôi luôn cung cấp sản phẩm có chất lượng hàng đầu.", "We connect production and trade across sectors while maintaining high product quality.")],
    ["people", text("values.3.title", "Đồng hành cùng đối tác", "Partner support"), text("values.3.body", "Ngoài hợp tác và đưa ra giải pháp, chúng tôi cùng tham gia trực tiếp với các đơn vị sản xuất và doanh nghiệp trên nhiều vùng miền.", "We work directly with manufacturers and businesses to create lasting solutions.")],
  ];
  const activities: Array<[string, string, string, string, string]> = [
    ["activities.1", "NÔNG NGHIỆP", "AGRICULTURE", "Trà, cà phê, nông sản, thực phẩm chế biến và các sản phẩm nông nghiệp Việt Nam.", "/assets/banner-2.optimized.webp"],
    ["activities.2", "THƯƠNG MẠI", "COMMERCE & TRADING", "Kinh doanh, mua bán, xuất nhập khẩu và phân phối các mặt hàng trong nước và quốc tế.", "/assets/banner-1.optimized.webp"],
    ["activities.3", "DỊCH VỤ", "BUSINESS SERVICES", "Tìm kiếm nguồn cung, kết nối nhà sản xuất và đối tác, hỗ trợ giao dịch thương mại, phát triển sản phẩm và các dịch vụ liên quan.", "/assets/footer.optimized.webp"],
  ].map(([key, viTitle, enTitle, viBody, fallback]) => [key, text(`${key}.title`, viTitle, enTitle), text(`${key}.kicker`, enTitle, enTitle), text(`${key}.body`, viBody, viBody), content.media[`${key}.image`]?.url || fallback]);
  const heroMedia = content.media["hero.image"];
  const ctaMedia = content.media["cta.image"];
  const canonical = en ? "https://gedeco.vn/en/about" : "https://gedeco.vn/gioi-thieu";
  const pageTitle = text("hero.title", "CÔNG TY CỔ PHẦN GEDECO", "GEDECO CORPORATION");
  const heroEyebrow = text("hero.eyebrow", "GEDECO", "GEDECO").replace(/(?:<br\s*\/?>(?:\s|&nbsp;)*)?(?:Đối tác thương mại(?: và xuất khẩu)? đáng tin cậy của sản phẩm Việt)(?:\s|&nbsp;|<br\s*\/?>)*/gi, "").trim();
  const jsonLd = [{ "@context": "https://schema.org", "@type": "AboutPage", name: pageTitle, description: en ? "GEDECO is a Vietnamese trade and export partner." : content.page?.metaDescription || "Giới thiệu Công ty Cổ phần GEDECO.", url: canonical, inLanguage: en ? "en" : "vi-VN", isPartOf: { "@type": "WebSite", name: "GEDECO", url: "https://gedeco.vn" } }, { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: en ? "Home" : "Trang chủ", item: en ? "https://gedeco.vn/en" : "https://gedeco.vn/" }, { "@type": "ListItem", position: 2, name: pageTitle, item: canonical }] }];
  return <InnerPage key={language} active={en ? "About" : "Giới thiệu"} pageClass="about-design" language={language} textStyles={content.textStyles}>
    <InnerHero eyebrow={heroEyebrow} title={pageTitle} image={heroMedia?.url || "/assets/banner-1.optimized.webp"} imageAlt={en ? (translated.has("hero.image") ? heroMedia?.altText || "GEDECO cargo ship at sea" : "GEDECO cargo ship at sea") : heroMedia?.altText || "Tàu hàng GEDECO trên biển"} eyebrowCmsKey="hero.eyebrow" titleCmsKey="hero.title" imageCmsKey="hero.image" />
    <section className="inner-intro about-intro-wide"><div className="container about-intro-content"><div className="about-intro-copy"><p className="eyebrow gold-text" data-cms-key="intro.eyebrow">{text("intro.eyebrow", "CÔNG TY CỔ PHẦN GEDECO", "GEDECO CORPORATION")}</p><h2 data-cms-key="intro.title">{text("intro.title", "Doanh nghiệp kinh tế tư nhân đa ngành", "A multi-sector private enterprise")}</h2><div className="about-intro-columns"><p data-cms-key="intro.paragraph1">{text("intro.paragraph1", "Gedeco là một trong những Công ty kinh tế tư nhân đa ngành.", "GEDECO is a multi-sector private enterprise operating across agriculture, industry and trade services.")}</p><p data-cms-key="intro.paragraph2">{text("intro.paragraph2", "Gedeco hoạt động trong 3 lĩnh vực kinh doanh cốt lõi, bao gồm: Nông nghiệp, Công nghiệp, Thương mại Dịch vụ.", "We connect quality Vietnamese products with customers and partners through transparent, professional and sustainable cooperation.")}</p><p data-cms-key="intro.paragraph3">{text("intro.paragraph3", "Với mong muốn đem đến cho thị trường những sản phẩm – dịch vụ theo tiêu chuẩn quốc tế và những trải nghiệm hoàn toàn mới về phong cách sống hiện đại, ở bất cứ lĩnh vực nào Gedeco cũng chứng tỏ vai trò tiên phong, dẫn dắt sự thay đổi xu hướng tiêu dùng.", "Our goal is to bring internationally aligned products and services to the market and create practical value for modern lifestyles.")}</p></div><a className="button button-gold" data-cms-key="intro.button" href={en ? "/en/contact" : "/lien-he"}>{text("intro.button", "Liên hệ với GEDECO", "Contact GEDECO")} <Icon name="arrow" /></a></div><figure className="about-intro-image"><img data-cms-key="intro.image" src={introImage} alt={introAlt} /></figure></div></section>
    <section className="inner-dark-cards" id="tam-nhin"><div className="container"><div className="inner-title centered"><p className="eyebrow" data-cms-key="values.eyebrow">{text("values.eyebrow", "ĐIỀU GEDECO THEO ĐUỔI", "WHAT GEDECO PURSUES")}</p><h2 data-cms-key="values.title">{text("values.title", "Sứ mệnh và giá trị cốt lõi", "Mission and core values")}</h2></div><div className="value-grid">{values.map(([icon, title, body], index) => <article key={title}><div className="feature-icon"><Icon name={icon} /></div><h3 data-cms-key={`values.${index + 1}.title`}>{title}</h3><p data-cms-key={`values.${index + 1}.body`}>{body}</p></article>)}</div></div></section>
    <section className="about-activities inner-capabilities"><div className="container"><div className="inner-title centered"><p className="eyebrow gold-text" data-cms-key="activities.eyebrow">{text("activities.eyebrow", "LĨNH VỰC HOẠT ĐỘNG", "OUR ACTIVITIES")}</p><h2 data-cms-key="activities.title">{text("activities.title", "Ba lĩnh vực tạo nên hệ sinh thái GEDECO", "Three areas powering the GEDECO ecosystem")}</h2></div><div className="about-activity-grid">{activities.map(([key, title, englishTitle, body, image]) => <article key={key}><img data-cms-key={`${key}.image`} src={image} alt={title} /><div><p className="activity-kicker" data-cms-key={`${key}.kicker`}>{englishTitle}</p><h3 data-cms-key={`${key}.title`}>{title}</h3><p data-cms-key={`${key}.body`}>{body}</p></div></article>)}</div></div></section>
    <section className="about-network"><div className="container about-network-grid"><div><p className="eyebrow gold-text" data-cms-key="network.eyebrow">{text("network.eyebrow", "MẠNG LƯỚI ĐỐI TÁC VÀ NGUỒN CUNG", "PARTNER & SUPPLY NETWORK")}</p><h2 data-cms-key="network.title">{text("network.title", "Kết nối nguồn lực, mở rộng giá trị", "Connecting resources, expanding value")}</h2><p data-cms-key="network.body">{text("network.body", "GEDECO tìm kiếm và phát triển nguồn cung đáng tin cậy, kết nối nhà sản xuất với đối tác và khách hàng trong nước, quốc tế. Mô hình hoạt động linh hoạt giúp mỗi sản phẩm đi đúng thị trường, đúng nhu cầu và tạo ra giá trị bền vững.", "GEDECO develops trusted supply, connects producers with partners and customers, and helps each product reach the right market with sustainable value.")}</p></div><div className="about-network-steps"><div><b>01</b><span data-cms-key="network.step1">{text("network.step1", "Tìm kiếm nguồn hàng", "Source products")}</span></div><div><b>02</b><span data-cms-key="network.step2">{text("network.step2", "Kết nối đối tác", "Connect partners")}</span></div><div><b>03</b><span data-cms-key="network.step3">{text("network.step3", "Phát triển thị trường", "Develop markets")}</span></div></div></div></section>
    <CTA language={language} eyebrow={text("cta.eyebrow", "MỜI HỢP TÁC", "PARTNERSHIP INVITATION")} title={text("cta.title", "Cùng GEDECO kiến tạo giá trị bền vững", "Creating sustainable value together")} text={text("cta.body", "Hãy chia sẻ nhu cầu của bạn để chúng tôi đề xuất giải pháp phù hợp.", "Tell us what you need and we will propose a suitable solution.")} image={ctaMedia?.url} primaryLabel={text("cta.primaryLabel", "Liên hệ ngay", "Contact us")} secondaryLabel={text("cta.secondaryLabel", "Gửi yêu cầu tư vấn", "Send an enquiry")} eyebrowCmsKey="cta.eyebrow" titleCmsKey="cta.title" bodyCmsKey="cta.body" primaryLabelCmsKey="cta.primaryLabel" secondaryLabelCmsKey="cta.secondaryLabel" imageCmsKey="cta.image" />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
  </InnerPage>;
}
