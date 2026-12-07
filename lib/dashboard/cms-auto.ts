export function cmsAutoHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function cmsAutoFieldKey(selector: string) {
  return `auto_${cmsAutoHash(selector)}`;
}

export function cmsPageKeyFromPath(pathname: string) {
  const normalized = pathname.replace(/\/$/, "").replace(/^\/en(?=\/|$)/, "") || "/";
  const map: Record<string, string> = {
    "/": "home",
    "/about": "gioi-thieu",
    "/news": "tin-tuc",
    "/products": "san-pham",
    "/contact": "lien-he",
    "/gioi-thieu": "gioi-thieu",
    "/tin-tuc": "tin-tuc",
    "/du-an": "du-an",
    "/san-pham": "san-pham",
    "/lien-he": "lien-he",
    "/chinh-sach-hang-chinh-hang": "chinh-sach-hang-chinh-hang",
    "/huong-dan-mua-hang": "huong-dan-mua-hang",
    "/giao-hang-va-thanh-toan": "giao-hang-va-thanh-toan",
    "/doi-tra-va-bao-hanh": "doi-tra-va-bao-hanh",
  };
  return map[normalized] || normalized.slice(1);
}
