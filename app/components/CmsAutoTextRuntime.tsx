"use client";

import { useEffect } from "react";
import { cmsPageKeyFromPath } from "@/lib/dashboard/cms-auto";

export function CmsAutoTextRuntime() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("cmsPreview") === "1") return;
    let values: Record<string, string> = {};
    let active = true;
    const apply = () => {
      if (!active) return;
      for (const [selector, value] of Object.entries(values)) {
        document.querySelectorAll(selector).forEach((element) => {
          if (element instanceof HTMLElement && element.innerText.trim() !== value.trim()) element.innerText = value;
        });
      }
    };
    fetch(`/api/site-content?page=${cmsPageKeyFromPath(window.location.pathname)}&lang=${window.location.pathname.startsWith("/en") ? "en" : "vi"}`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => { values = payload?.autoValues || {}; apply(); })
      .catch(() => undefined);
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { active = false; observer.disconnect(); };
  }, []);
  return null;
}
