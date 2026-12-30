# Runbook: the live-site check

**Rule:** after **any** change to a live system (DNS, hosting, Access, a database migration, a function deploy, a setting), whichever environment it was meant for, **check production first**.

## Why

Staging often lives inside production's DNS zone or account. On a past project, an Access application meant for `staging.` was saved on the apex domain, and **every visitor saw a sign-in page for about 25 minutes**. After each Access change, only staging was checked, and the wrong cause was guessed while production was down. One production check would have found it about 20 minutes sooner.

## The check (under 30 seconds)

For each of:
- `https://<domain>/`
- `https://www.<domain>/`
- `https://<domain>/<key data file>` (for example `/data/index.json`)

confirm:
1. HTTP 200;
2. **the page is yours**: the `<title>` contains the product name, or the JSON parses and has the expected shape;
3. **it isn't an Access or SSO sign-in page**, a platform error page (5xx, 1xxx), or a 403/429 interstitial.

```sh
t="$(mktemp -d)"; n=0
for u in https://example.com/ https://www.example.com/ https://example.com/data/index.json; do
  n=$((n+1)); b="$t/$n"; : > "$b"   # a fresh file each time: a dead address must not show the last page's title
  r="$(curl -sSL --max-time 20 -o "$b" -w '%{http_code} %{url_effective}' "$u" 2>&1)" || r="NO ANSWER  $r"
  title="$(grep -o '<title>[^<]*' "$b" | head -1)"
  printf '%s\n  %s  %s\n' "$u" "$r" "${title:-starts: $(head -c 80 "$b")}"
done
```

Or run the production smoke test by hand (Actions → Smoke test → production).
{{#PROFILE standard advanced}}
`scripts/health.mjs` does the same check and names an Access page as such.
{{/PROFILE}}

## If it fails

1. **Undo the last live change first.** Don't revert code unless the code is the cause. For example: delete the Access app, roll back the deployment, flip the kill switch. An agent asks the owner first, naming the one action.
2. Confirm recovery from outside, then in a browser.
3. Open an incident ([incident response](incident-response.md)).
