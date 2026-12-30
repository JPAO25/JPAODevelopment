// The fetch guard (playbook: core/runbooks/untrusted-data-pipeline.md). Pure functions, so every rule is tested
// without the network: only https, only allowlisted hosts (every redirect is checked before it is followed), a budget of fetches
// and bytes per run, and a kill switch that stops the run before anything is fetched.

// A host is allowed when it equals an allowlisted host, or is a subdomain of one listed as "*.example.org".
export function hostAllowed(url, allowlist) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  return allowlist.some((a) => {
    const rule = a.toLowerCase();
    return rule.startsWith("*.") ? host.endsWith(rule.slice(1)) && host.length > rule.length - 1 : host === rule;
  });
}

// Every hop of a redirect chain must be allowed, not only the first and the last.
export const chainAllowed = (urls, allowlist) => urls.length > 0 && urls.every((u) => hostAllowed(u, allowlist));

// A budget the run spends as it goes; spending past a limit throws, which stops the run loudly.
export function budget({ maxFetches, maxBytes }) {
  let fetches = 0, bytes = 0;
  return {
    fetch() { if (++fetches > maxFetches) throw new Error(`budget: more than ${maxFetches} fetches in one run`); },
    bytes(n) { bytes += n; if (bytes > maxBytes) throw new Error(`budget: more than ${maxBytes} bytes in one run`); },
    get used() { return { fetches, bytes }; },
  };
}

// The kill switch: "off" in config, or the KILL_SWITCH environment variable set to "on", stops the run.
export const killed = (config, env = {}) => config.enabled === false || env.KILL_SWITCH === "on";

// An item from outside is untrusted data. Keep only the fields we know, with their types and limits; drop the rest.
export function cleanItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const title = typeof raw.title === "string" ? raw.title.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  const url = typeof raw.url === "string" ? raw.url : "";
  const date = typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  if (!title || title.length > 200 || !date) return null;
  try { if (new URL(url).protocol !== "https:") return null; } catch { return null; }
  return { title, url, date };
}
