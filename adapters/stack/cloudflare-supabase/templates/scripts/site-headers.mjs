// The response headers every page keeps (playbook: security baseline rule 12b). scripts/smoke.mjs asks this about each
// page it opens, on staging and on production, because a header lives in the hosting platform, where no test sees it.
//
//   missingHeaders(await response.allHeaders())                    a public page
//   missingHeaders(await response.allHeaders(), { admin: true })   an admin page: framed by nobody, stored by nobody
//
// It returns one line per problem, [] when every header holds. Names are matched in lower case, as browsers give them.
const MIN_AGE = 15552000;   // 180 days: a browser that comes back within them never asks over plain http
const DEVICES = ["camera", "microphone", "geolocation", "payment", "usb", "display-capture", "bluetooth", "hid", "serial", "midi"];
// feature=(who may use it), or * for every site, or self; then any parameters. A browser drops the whole header over one it can't read.
const FEATURE = /^([a-z][a-z0-9-]*)=(\*|self|\((?: *(?:\*|self|src|"[^"]*"))* *\))(?:;[^,]*)?$/;
const FRAME_ANCESTORS = /^frame-ancestors(\s|$)/i;

export function missingHeaders(headers, { admin = false } = {}) {
  const value = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  // A header sent twice arrives joined by a comma or a line break. Browsers obey the first one.
  const first = (name) => (value[name] ?? "").split(/[,\n]/)[0].trim().toLowerCase();
  const out = [];
  if (first("x-content-type-options") !== "nosniff") out.push("X-Content-Type-Options: nosniff");

  const hsts = first("strict-transport-security").split(";").map((s) => s.trim());
  const ages = hsts.filter((s) => /^max-age\b/.test(s)), age = ages.length === 1 ? /^max-age="?(\d+)"?$/.exec(ages[0]) : null;
  if (!age || Number(age[1]) < MIN_AGE || !hsts.includes("includesubdomains")) out.push(`Strict-Transport-Security with a max-age of at least ${MIN_AGE} and includeSubDomains`);

  // Every policy applies, so one that limits framing is enough. The page's own <meta> policy can't: browsers ignore it there.
  const allowed = admin ? ["'none'"] : ["'none'", "'self'"];
  const policies = (value["content-security-policy"] ?? "").split(/[,\n]/).map((p) => p.split(";").map((d) => d.trim()).find((d) => FRAME_ANCESTORS.test(d)));
  const holds = (d) => { const sources = (d ?? "").toLowerCase().split(/\s+/).slice(1); return sources.length === 1 && allowed.includes(sources[0]); };
  if (!policies.some(holds)) out.push(`Content-Security-Policy: frame-ancestors ${admin ? "'none'" : "'self' (or 'none')"}`);

  // Every entry can be read, at least one feature is limited, and none that reaches a visitor's device or money is open to all.
  const features = (value["permissions-policy"] ?? "").trim().split(/[,\n]/).map((f) => FEATURE.exec(f.trim()));
  const open = (who) => /(?:^|[( ])\*(?:[ )]|$)/.test(who.replace(/"[^"]*"/g, ""));
  if (!features.every(Boolean) || !features.some(([, , who]) => !open(who)) || features.some(([, name, who]) => DEVICES.includes(name) && open(who))) out.push("Permissions-Policy that limits features, with no device feature open to every site");
  if (admin) {
    if (!(value["cache-control"] ?? "").toLowerCase().split(/[,\n]/).some((s) => s.trim() === "no-store")) out.push("Cache-Control: no-store");
    // Browsers obey the last value they know here, not the first.
    if ((value["referrer-policy"] ?? "").toLowerCase().split(/[,\n]/).pop().trim() !== "no-referrer") out.push("Referrer-Policy: no-referrer");
  }
  return out;
}
