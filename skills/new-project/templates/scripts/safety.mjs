// Output-safety helpers (security baseline rule 11). Put them in the project's pure-logic module (src/core.js)
// so the page, the build and edge functions share one copy, and keep tests/safety.test.mjs beside them.

// Escape text for HTML element content and quoted attributes.
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A link from data is used only if it's a plain http(s) address; anything else (javascript:, data:, //host) is "".
export const safeUrl = (u) => { const s = String(u == null ? "" : u).trim(); return /^https?:\/\/[^\s]+$/i.test(s) ? s : ""; };

// JSON that is safe inside <script type="application/json"> or ld+json: it can't close the element or break JS.
const JSON_HTML_ESCAPES = { "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029" };
export const jsonForHtml = (o) => JSON.stringify(o).replace(/[<>&\u2028\u2029]/g, (c) => JSON_HTML_ESCAPES[c]);

// Text for line-based formats (iCalendar, CSV headers): no lone CR or LF can start a new field.
export const cleanText = (s, max = 1000) => String(s == null ? "" : s).replace(/\r\n?|\n/g, " ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max);

// Is this outbound URL allowed? https only, host on the allowlist (exact or a subdomain of an entry).
// Call it again on every redirect's Location before following it (rule 9).
export function allowedFetch(u, allow) {
  let url; try { url = new URL(u); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const h = url.hostname.toLowerCase();
  return allow.some((a) => h === a || h.endsWith("." + a));
}
