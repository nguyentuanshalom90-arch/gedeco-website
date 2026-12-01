"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { cmsPageKeyFromPath } from "@/lib/dashboard/cms-auto";
import { resolveContentSelector } from "@/public/cms-dom-bindings.mjs";

export function CmsAutoTextRuntime() {
  const pathname = usePathname();
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("cmsPreview") === "1") return;
    let values: Record<string, string> = {};
    let media: Record<string, { url: string; altText: string }> = {};
    let active = true;
    let applying = false;
    let applyTimer: ReturnType<typeof setTimeout> | undefined;
    const targetCache = new Map<string, Element>();
    const isDynamic = (element: Element) => Boolean(element.closest('[data-cms-dynamic],.product-card,.shop-product-card,.news-card,.inner-news-card,.article-related-item'));
    const targets = (selector: string): Element[] => {
      const element = resolveContentSelector(document, selector, targetCache);
      return element ? [element] : [];
    };
    const apply = () => {
      if (!active || applying) return;
      applying = true;
      // Resolve every source identity before applying edits: otherwise editing
      // one of two identical source labels would shift the second match.
      try {
        for (const selector of [...Object.keys(values), ...Object.keys(media)]) {
          targets(selector.replace(/::cms-background$/, '').replace(/::cms-text\(\d+\)$/, ''));
        }
        for (const [selector, asset] of Object.entries(media)) {
          targets(selector.endsWith('::cms-background') ? selector.slice(0, -16) : selector).forEach((element) => {
            if (!(element instanceof HTMLElement) || !asset.url || isDynamic(element)) return;
            if (!(element instanceof HTMLImageElement)) {
              element.style.backgroundImage = `url(${JSON.stringify(asset.url)})`;
              return;
            }
            element.removeAttribute("srcset");
            element.closest("picture")?.querySelectorAll("source").forEach(source => source.removeAttribute("srcset"));
            if (element.getAttribute("src") !== asset.url) {
              element.src = asset.url;
            }
            element.alt = asset.altText;
          });
        }
        for (const [selector, value] of Object.entries(values)) {
          const textMatch = /^(.*)::cms-text\((\d+)\)$/.exec(selector);
          if (textMatch) {
            const parent = targets(textMatch[1])[0];
            if (parent && isDynamic(parent)) continue;
            const nodes = parent ? Array.from(parent.childNodes).filter(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) : [];
            const node = nodes[Number(textMatch[2])];
            if (node && node.textContent?.trim() !== value.trim()) {
              const original = node.textContent || "";
              node.textContent = (original.match(/^\s*/)?.[0] || "") + value + (original.match(/\s*$/)?.[0] || "");
            }
            continue;
          }
          targets(selector).forEach((element) => {
            if (element instanceof HTMLElement && !isDynamic(element) && element.innerText.trim() !== value.trim()) element.innerText = value;
          });
        }
      } finally {
        applying = false;
      }
    };
    const scheduleApply = () => {
      if (applyTimer) clearTimeout(applyTimer);
      applyTimer = setTimeout(apply, 0);
    };
    fetch(`/api/site-content?page=${cmsPageKeyFromPath(window.location.pathname)}&lang=${window.location.pathname.startsWith("/en") ? "en" : "vi"}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => { if (!active) return; values = payload?.autoValues || {}; media = payload?.autoMedia || {}; scheduleApply(); })
      .catch(() => undefined);
    const observer = new MutationObserver(scheduleApply);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      active = false;
      if (applyTimer) clearTimeout(applyTimer);
      observer.disconnect();
    };
  }, [pathname]);
  return null;
}
