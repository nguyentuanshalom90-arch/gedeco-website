import sanitizeHtml from "sanitize-html";
import { runtimeEnv } from "./runtime-env.ts";

const allowedMediaPath = /^(?:\/api\/media(?:\/|\?|$)|\/assets\/|\/uploads\/)/;
const allowedCssColor = /^(?:#[0-9a-f]{6}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i;

// Older product records can contain mathematical-script Unicode characters
// copied from social posts. They look like a font but are actually different
// code points, so CSS/font changes cannot make them readable or translatable.
export function normalizeDecorativeUnicode(value: string) {
  return value.normalize("NFKD").normalize("NFC");
}

/**
 * Older editor data sometimes stored an image and its caption as two
 * `product-rich-video` figures. That class is intentionally centered for real
 * videos, so reusing it for an image makes the first content block drift to
 * the middle even when no image alignment was selected. Flatten only this
 * legacy shape; real YouTube figures still contain an iframe/frame and are
 * left untouched.
 */
export function normalizeLegacyMediaFigures(value: string) {
  let normalized = value || "";
  normalized = normalized.replace(
    /<figure\b([^>]*\bclass\s*=\s*["'][^"']*\bproduct-rich-video\b[^"']*["'][^>]*)>\s*<figure\b([^>]*)>([\s\S]*?)<\/figure>\s*<\/figure>/gi,
    (_match, _videoAttributes, imageAttributes, inner) => `<figure${imageAttributes}>${inner}</figure>`,
  );
  normalized = normalized.replace(
    /<figure\b([^>]*\bclass\s*=\s*["'][^"']*\bproduct-rich-video\b[^"']*["'][^>]*)>([\s\S]*?)<\/figure>/gi,
    (match, _attributes, inner) => /<iframe\b|product-rich-video-frame/i.test(inner) ? match : `<p>${inner}</p>`,
  );
  return normalized;
}

/**
 * Some older editor/translation payloads contain literal double quotes inside
 * a double-quoted style attribute, for example `font-family: "Segoe UI"`.
 * That makes the HTML invalid and the browser drops every style declaration
 * after the first quote (often including font-weight). Escape only the quotes
 * inside style values before passing the markup to the sanitizer.
 */
export function normalizeMalformedStyleAttributes(value: string) {
  return value.replace(/<([a-z][^>]*?)>/gi, (tag) => tag.replace(/\sstyle="([\s\S]*?)"(?=\s+[a-zA-Z_:][-a-zA-Z0-9_:.]*\s*=|>)/g, (_match, styleValue: string) => ` style="${styleValue.replace(/"/g, "&quot;")}"`));
}

function optimizedAssetUrl(value: string) {
  return value.startsWith("/assets/") && /\.(?:png|jpe?g)$/i.test(value)
    ? value.replace(/\.(png|jpe?g)$/i, ".optimized.webp")
    : value;
}

function isAllowedImageSource(value: string | undefined) {
  if (!value) return false;
  if (allowedMediaPath.test(value)) return true;
  try {
    const url = new URL(value);
    const official = new URL(runtimeEnv("SITE_URL") || "https://gedeco.vn");
    return url.protocol === "https:" && url.hostname.replace(/^www\./, "") === official.hostname.replace(/^www\./, "") && !url.username && !url.password && !url.port;
  } catch {
    return false;
  }
}

export function sanitizeProductHtml(value: string) {
  const normalized = normalizeMalformedStyleAttributes(normalizeLegacyMediaFigures(normalizeDecorativeUnicode(value || "")))
    // Older translation records leaked malformed style fragments into visible
    // text. Remove only the known parser artefacts, never ordinary content.
    .replace(/\s*password\?\s*(?=<\/p>|<\/h[1-6]>|$)/gi, "")
    .replace(/\s*Roman(?:\\?"|&quot;)?\s*(?=<|$)/gi, "");
  return sanitizeHtml(normalized, {
    allowedTags: [
      "p", "div", "br", "strong", "b", "em", "i", "u", "s", "font", "span", "h2", "h3", "h4",
      "ul", "ol", "li", "blockquote", "a", "figure", "figcaption", "img",
      "table", "thead", "tbody", "tr", "th", "td", "hr", "code", "pre", "iframe",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel", "class"],
      p: ["style"],
      h2: ["style"],
      h3: ["style"],
      h4: ["style"],
      blockquote: ["style"],
      li: ["style"],
      div: ["style"],
      figure: ["class", "style"],
      img: ["src", "alt", "title", "class", "width", "height", "loading"],
      iframe: ["src", "title", "loading", "allow", "allowfullscreen", "referrerpolicy"],
      th: ["colspan", "rowspan", "scope"],
      td: ["colspan", "rowspan"],
      font: ["face", "color"],
      span: ["style"],
    },
    allowedSchemes: ["https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    allowedStyles: {
      span: {
        "font-family": [/^[a-z0-9 ,.'\"-]+$/i],
        "font-size": [/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
        "font-weight": [/^(?:normal|bold|[1-9]00)$/],
        "font-style": [/^(?:normal|italic|oblique)$/],
        "text-decoration": [/^(?:none|underline|line-through|overline)(?:\s+(?:none|underline|line-through|overline))*$/],
        color: [allowedCssColor],
        "background-color": [/^(?:#[0-9a-f]{6}|transparent|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i],
      },
      p: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      h2: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      h3: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      h4: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      blockquote: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      li: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      div: {
        "text-align": [/^(?:left|center|right|justify)$/],
        "line-height": [/^(?:normal|\d+(?:\.\d+)?)$/],
      },
      figure: {
        width: [/^\d+(?:\.\d+)?px$/],
      },
    },
    transformTags: {
      a: (_tagName, attributes) => ({
        tagName: "a",
        attribs: {
          ...attributes,
          ...(attributes.target === "_blank" ? { rel: "noopener noreferrer" } : {}),
        },
      }),
      img: (_tagName, attributes) => ({
        tagName: "img",
        attribs: {
          ...attributes,
          ...(attributes.src ? { src: optimizedAssetUrl(attributes.src) } : {}),
          loading: "lazy",
          alt: attributes.alt || "",
        },
      }),
      iframe: (_tagName, attributes) => {
        try {
          const url = new URL(attributes.src || "");
          const allowed = url.protocol === "https:" && url.hostname === "www.youtube-nocookie.com" && url.pathname.startsWith("/embed/") && !url.username && !url.password;
          return { tagName: "iframe", attribs: allowed ? { ...attributes, loading: "lazy", title: attributes.title || "Video YouTube" } : {} };
        } catch {
          return { tagName: "iframe", attribs: {} };
        }
      },
      font: (_tagName, attributes) => {
        // execCommand("fontName") emits <font face="…">. Convert it to the
        // same style-bearing span used by the custom toolbar so the chosen
        // family survives the save/reload cycle.
        const face = (attributes.face || "").trim();
        const safeFace = /^[a-z0-9 ,.'"-]+$/i.test(face) ? face : "Arial";
        const color = (attributes.color || "").trim();
        const safeColor = /^#[0-9a-f]{6}$/i.test(color) ? color : "";
        const styles = [`font-family: ${safeFace}`];
        if (safeColor) styles.push(`color: ${safeColor}`);
        return { tagName: "span", attribs: { style: styles.join("; ") } };
      },
    },
    exclusiveFilter: (frame) => frame.tag === "img" && !isAllowedImageSource(frame.attribs.src),
  }).trim();
}
