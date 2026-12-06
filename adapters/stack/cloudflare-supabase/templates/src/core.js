// Logic with no page dependencies: unit-tested (tests/core.test.mjs) and shared with the build and edge functions.
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => { const s = String(u == null ? "" : u).trim(); return /^https?:\/\/[^\s]+$/i.test(s) ? s : ""; };
if (typeof module !== "undefined") module.exports = { esc, safeUrl };
