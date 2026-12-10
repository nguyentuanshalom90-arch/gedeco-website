"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { cmsPageKeyFromPath } from "@/lib/dashboard/cms-auto";
import { resolveContentSelector } from "@/public/cms-dom-bindings.mjs";

export function CmsAutoTextRuntime() {
  const pathname = usePathname();
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("cmsPreview") === "1") return;
    const routePath = pathname;
    let values: Record<string, string> = {};
    let explicitValues: Record<string, string> = {};
    let media: Record<string, { url: string; altText: string }> = {};
    let textStyles: Record<string, string> = {};
    let active = true;
    let loaded = false;
    let applying = false;
    let applyTimer: ReturnType<typeof setTimeout> | undefined;
    const failSafeTimer = window.setTimeout(() => document.body.classList.remove("cms-runtime-pending"), 4000);
    const targetCache = new Map<string, Element>();
    const isDynamic = (element: Element) => Boolean(element.closest('[data-cms-dynamic],.product-card,.shop-product-card,.news-card,.inner-news-card,.article-related-item'));
    const targets = (selector: string): Element[] => {
      const element = resolveContentSelector(document, selector, targetCache);
      return element ? [element] : [];
    };
    const explicitTargets = (key: string): Element[] => [...document.querySelectorAll<HTMLElement>("[data-cms-key]")].filter((element) => element.getAttribute("data-cms-key") === key);
    const applyTextStyle = (element: Element, serialized: string) => {
      if (!(element instanceof HTMLElement) || isDynamic(element)) return;
      try {
        const style = JSON.parse(serialized) as Record<string, string>;
        if (style.fontFamily) element.style.setProperty("font-family", style.fontFamily, "important");
        if (style.fontSize) element.style.setProperty("font-size", style.fontSize, "important");
        if (style.color) element.style.setProperty("color", style.color, "important");
        if (style.fontWeight) element.style.setProperty("font-weight", style.fontWeight, "important");
        if (style.fontStyle) element.style.setProperty("font-style", style.fontStyle, "important");
        if (style.textDecoration) element.style.setProperty("text-decoration", style.textDecoration, "important");
        if (style.textDecorationColor) element.style.setProperty("text-decoration-color", style.textDecorationColor, "important");
        else if (style.textDecoration?.includes("underline") && style.color) element.style.setProperty("text-decoration-color", style.color, "important");
        if (style.textAlign) element.style.setProperty("text-align", style.textAlign, "important");
        if (style.lineHeight) element.style.setProperty("line-height", style.lineHeight, "important");
      } catch { /* Ignore malformed legacy style data and keep the original render. */ }
    };
    const applyContentValue = (element: HTMLElement, value: string) => {
      let normalizedValue = value;
      for (let attempt = 0; attempt < 3 && /&lt;\/?(?:span|strong|em|u|br)\b/i.test(normalizedValue); attempt += 1) {
        const textarea = document.createElement("textarea");
        textarea.innerHTML = normalizedValue;
        normalizedValue = textarea.value;
      }
      if (!/<(?:span|strong|em|u|br|i|b|div)\b/i.test(normalizedValue)) {
        if (element.innerText.trim() !== normalizedValue.trim()) element.innerText = normalizedValue;
        return;
      }
      const template = document.createElement("template");
      template.innerHTML = normalizedValue;
      template.content.querySelectorAll("*").forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        if (!["SPAN", "STRONG", "EM", "U"].includes(node.tagName)) {
          node.replaceWith(document.createTextNode(node.textContent || ""));
          return;
        }
        [...node.attributes].forEach((attribute) => {
          if (attribute.name !== "style") node.removeAttribute(attribute.name);
        });
        const allowed = ["color", "font-family", "font-size", "font-weight", "font-style", "text-decoration", "text-decoration-color", "line-height"];
        [...node.style].forEach((property) => { if (!allowed.includes(property)) node.style.removeProperty(property); });
        if (node.tagName === "U" || node.style.textDecoration.includes("underline")) {
          if (node.style.color) node.style.setProperty("text-decoration-color", node.style.color, "important");
          node.querySelectorAll<HTMLElement>("[style]").forEach((child) => {
            if (child.style.color) {
              child.style.setProperty("text-decoration", "underline", "important");
              child.style.setProperty("text-decoration-color", child.style.color, "important");
            }
          });
        }
      });
      element.replaceChildren(template.content.cloneNode(true));
    };
    const apply = () => {
      if (!active || applying || window.location.pathname !== routePath) return;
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
            if (node && !String(value).trim() && node.textContent?.trim()) continue;
            if (node && node.textContent?.trim() !== value.trim()) {
              const original = node.textContent || "";
              node.textContent = (original.match(/^\s*/)?.[0] || "") + value + (original.match(/\s*$/)?.[0] || "");
            }
            continue;
          }
          targets(selector).forEach((element) => {
            if (element instanceof HTMLElement && !isDynamic(element)) {
              if (!String(value).trim() && element.textContent?.trim()) return;
              applyContentValue(element, value);
            }
          });
        }
        for (const [key, value] of Object.entries(explicitValues)) {
          const explicitKey = key.startsWith("static.") ? key.slice("static.".length) : key;
          explicitTargets(explicitKey).forEach((element) => {
            if (!isDynamic(element)) {
              if (!String(value).trim() && element.textContent?.trim()) return;
              applyContentValue(element as HTMLElement, value);
            }
          });
        }
        for (const [key, serialized] of Object.entries(textStyles)) {
          if (key.startsWith("static.")) explicitTargets(key.slice("static.".length)).forEach((element) => applyTextStyle(element, serialized));
          else if (key.includes("::cms-") || key.includes("::cms-text")) targets(key).forEach((element) => applyTextStyle(element, serialized));
          else {
            explicitTargets(key).forEach((element) => applyTextStyle(element, serialized));
            targets(key).forEach((element) => applyTextStyle(element, serialized));
          }
        }
      } finally {
        applying = false;
      }
    };
    const scheduleApply = () => {
      if (applyTimer) clearTimeout(applyTimer);
      applyTimer = setTimeout(() => {
        apply();
        if (loaded) document.body.classList.remove("cms-runtime-pending");
      }, 0);
    };
    fetch(`/api/site-content?page=${cmsPageKeyFromPath(pathname)}&lang=${pathname.startsWith("/en") ? "en" : "vi"}&render=rich`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (!active || window.location.pathname !== routePath) return;
        values = payload?.autoValues || {};
        const translatedKeys = new Set<string>(Array.isArray(payload?.translatedKeys) ? payload.translatedKeys : []);
        const sourceValues = payload?.values || {};
        const sourceStaticValues = payload?.staticValues || {};
        const localizedValues = pathname.startsWith("/en")
          ? Object.fromEntries(Object.entries(sourceValues).filter(([key]) => translatedKeys.has(key)))
          : sourceValues;
        const localizedStaticValues = pathname.startsWith("/en")
          ? Object.fromEntries(Object.entries(sourceStaticValues).filter(([key]) => translatedKeys.has(key)))
          : sourceStaticValues;
        explicitValues = {
          ...localizedValues,
          ...Object.fromEntries(Object.entries(localizedStaticValues).map(([key, value]) => [`static.${key}`, value as string])),
        };
        media = payload?.autoMedia || {};
        textStyles = payload?.textStyles || {};
        loaded = true;
        scheduleApply();
      })
      .catch(() => document.body.classList.remove("cms-runtime-pending"));
    const observer = new MutationObserver(scheduleApply);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      active = false;
      if (applyTimer) clearTimeout(applyTimer);
      window.clearTimeout(failSafeTimer);
      document.body.classList.remove("cms-runtime-pending");
      observer.disconnect();
    };
  }, [pathname]);
  return null;
}
