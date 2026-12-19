// The only place event descriptions are made safe (ADR-014). Hosts write rich
// text in the browser, but the browser is not trusted: whatever it sends is
// cleaned here before it is stored, and only the cleaned HTML is ever shown.
import sanitizeHtml, { type Tag } from "sanitize-html";

export const DESCRIPTION_TEXT_MAX = 10_000;
/** What the cleaned HTML may weigh, markup included. */
export const DESCRIPTION_HTML_MAX = 40_000;

const LINK_REL = "noopener noreferrer nofollow";

/** True for an address we allow in a link: http, https or mailto only. */
function isAllowedHref(href: string | undefined): href is string {
  if (!href) return false;
  // Browsers ignore tabs, newlines and spaces inside a scheme, so
  // "java\nscript:" is "javascript:". Look at the address the way they do.
  const compact = href.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  return /^(https?:\/\/|mailto:)/i.test(compact);
}

/**
 * Tags and attributes that survive, and nothing else:
 *   p br h2 h3 strong em ul ol li a[href]
 * Links keep only a valid href, and always get rel="noopener noreferrer
 * nofollow". No style, class, id or on* attribute survives. script and style
 * elements are removed with their contents; any other tag that isn't listed
 * (iframe, svg, img, h1, div ...) is removed but its text is kept.
 */
export function sanitizeDescriptionHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "br", "h2", "h3", "strong", "em", "ul", "ol", "li", "a"],
    allowedAttributes: { a: ["href", "rel"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    transformTags: {
      a: (_tagName, attribs) =>
        isAllowedHref(attribs.href)
          ? {
              tagName: "a",
              attribs: { href: attribs.href.trim(), rel: LINK_REL },
            }
          : // Not a link we allow: drop the element, keep the words.
            ({ tagName: "span", attribs: {} } as Tag),
    },
    // Keep text of removed elements, except what is never text.
    nonTextTags: [
      "script",
      "style",
      "textarea",
      "option",
      "noscript",
      "template",
    ],
  }).trim();
}

/** The words only, for the length limit. */
export function descriptionText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .trim();
}

type Json = Record<string, unknown>;

const NODES = new Set([
  "doc",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "hardBreak",
]);
const MARKS = new Set(["bold", "italic", "link"]);
const MAX_DEPTH = 12;

function cleanNode(node: unknown, depth: number): Json | null {
  if (!node || typeof node !== "object" || depth > MAX_DEPTH) return null;
  const { type, text, content, marks, attrs } = node as Json;
  if (typeof type !== "string" || !NODES.has(type)) return null;
  const clean: Json = { type };
  if (type === "text") {
    if (typeof text !== "string") return null;
    clean.text = text;
  }
  if (type === "heading") {
    const level = (attrs as Json | undefined)?.level;
    clean.attrs = { level: level === 3 ? 3 : 2 };
  }
  if (Array.isArray(content)) {
    const kids = content
      .map((child) => cleanNode(child, depth + 1))
      .filter((child): child is Json => child !== null);
    if (kids.length > 0) clean.content = kids;
  }
  if (Array.isArray(marks)) {
    const kept: Json[] = [];
    for (const mark of marks) {
      const markType = (mark as Json | null)?.type;
      if (typeof markType !== "string" || !MARKS.has(markType)) continue;
      if (markType === "link") {
        const href = ((mark as Json).attrs as Json | undefined)?.href;
        if (typeof href !== "string" || !isAllowedHref(href)) continue;
        kept.push({ type: "link", attrs: { href: href.trim() } });
      } else {
        kept.push({ type: markType });
      }
    }
    if (kept.length > 0) clean.marks = kept;
  }
  return clean;
}

/**
 * The editor's document with everything we don't support removed: unknown
 * nodes and marks, extra attributes, links with a bad address. It is never
 * shown as HTML, but the editor loads it again, so it gets the same care.
 * Returns null when it isn't an editor document at all.
 */
export function sanitizeDescriptionJson(json: unknown): Json | null {
  const doc = cleanNode(json, 0);
  return doc && doc.type === "doc" ? doc : null;
}
