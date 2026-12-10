import sanitizeHtml from "sanitize-html";

const color = /^(?:#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)(?:\s*!important)?$/i;
const font = /^[a-z0-9\s,.'"-]+(?:\s*!important)?$/i;
const size = /^\d+(?:\.\d+)?(?:px|pt|em|rem|%)(?:\s*!important)?$/i;
const keyword = /^(?:normal|bold|italic|oblique|underline|none|line-through|overline|[1-9]00)(?:\s*!important)?$/i;
const lineHeight = /^(?:normal|\d+(?:\.\d+)?)(?:\s*!important)?$/i;

export function decodeCmsRichText(value: string) {
  let decoded = value || "";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const next = decoded
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&#x27;/gi, "'");
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

export function sanitizeCmsRichText(value: string) {
  return sanitizeHtml(decodeCmsRichText(value), {
    allowedTags: ["span", "strong", "em", "u", "b", "i", "br"],
    allowedAttributes: { span: ["style"], u: ["style"], strong: ["style"], em: ["style"], b: ["style"], i: ["style"] },
    allowedStyles: Object.fromEntries(["span", "u", "strong", "em", "b", "i"].map((tag) => [tag, {
      color: [color],
      "text-decoration-color": [color],
      "font-family": [font],
      "font-size": [size],
      "font-weight": [keyword],
      "font-style": [keyword],
      "text-decoration": [keyword],
      "line-height": [lineHeight],
    }])),
  });
}

export function cmsTextStyle(serialized?: string | null): React.CSSProperties | undefined {
  if (!serialized) return undefined;
  try {
    const style = JSON.parse(serialized) as Record<string, string>;
    const allowed = ["fontFamily", "fontSize", "color", "fontWeight", "fontStyle", "textDecoration", "textDecorationColor", "textAlign", "lineHeight"];
    return Object.fromEntries(allowed.filter((key) => typeof style[key] === "string").map((key) => [key, style[key]])) as React.CSSProperties;
  } catch { return undefined; }
}
