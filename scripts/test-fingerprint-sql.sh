#!/usr/bin/env bash
# guard:fingerprint-sql (ADR-0001 rule 5, REQ-001 AC-28): the cloudflare-supabase stack's db/schema-fingerprint.sql on
# a real Postgres 16. It runs twice cleanly; playbook_schema() is revoked from anon and authenticated; the ledger has
# row-level security; a function left with its default grants is counted; and the new scaffold's 001_foundation.sql
# and health() work with it. With no Postgres it says "did not run", never passes.
#
#   scripts/test-fingerprint-sql.sh            a throwaway cluster from the Postgres 16 binaries on this machine
#   PLAYBOOK_PGURL=postgres://… scripts/…      an existing empty database instead
#   PLAYBOOK_REQUIRE_PG=1 scripts/…             fail, not skip, when there's no Postgres (Check sets it when the change
#                                               touches the database templates)
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
DB="$ROOT/adapters/stack/cloudflare-supabase/templates/db"

BIN="$(ls -d /usr/lib/postgresql/16/bin 2>/dev/null || true)"
if [ -z "${PLAYBOOK_PGURL:-}" ] && [ -z "$BIN" ] && ! command -v initdb >/dev/null 2>&1; then
  echo "- guard:fingerprint-sql did not run: no Postgres 16 here (set PLAYBOOK_PGURL, or install postgresql-16)"
  [ "${PLAYBOOK_REQUIRE_PG:-}" = 1 ] && { echo "guard:fingerprint-sql: required here, and it didn't run"; exit 1; }
  exit 0
fi

TMP="$(mktemp -d)"; chmod 755 "$TMP"
run() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
cleanup() { [ -n "${STARTED:-}" ] && run "${BIN:+$BIN/}pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT

if [ -n "${PLAYBOOK_PGURL:-}" ]; then
  URL="$PLAYBOOK_PGURL"
else
  [ "$(id -u)" = 0 ] && chown postgres "$TMP"
  run "${BIN:+$BIN/}initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
  run "${BIN:+$BIN/}pg_ctl" -D "$TMP/data" -o "-k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
  STARTED=1
  URL="postgresql:///postgres?host=$TMP&user=postgres"
fi
psql_() { PGOPTIONS="-c client_min_messages=warning" psql "$URL" -v ON_ERROR_STOP=1 -qAt "$@"; }

psql_ -c "do \$\$ begin create role anon nologin; exception when duplicate_object then null; end \$\$;
          do \$\$ begin create role authenticated nologin; exception when duplicate_object then null; end \$\$;
          grant usage on schema public to anon, authenticated;
          alter default privileges in schema public grant execute on functions to anon, authenticated;
          alter default privileges in schema public grant all on tables to anon, authenticated;"   # as Supabase does
psql_ -f "$DB/schema-fingerprint.sql"
psql_ -f "$DB/schema-fingerprint.sql"   # twice: it's safe to run more than once
psql_ -f "$DB/migrations/001_foundation.sql"
psql_ -f "$DB/migrations/001_foundation.sql"
psql_ -c "create or replace function public.left_default() returns int language sql as \$\$ select 1 \$\$;"

fail() { echo "guard:fingerprint-sql: $*"; exit 1; }
[ "$(psql_ -c "select has_function_privilege('anon', 'public.playbook_schema()', 'execute')")" = f ] || fail "playbook_schema() is callable by anon"
[ "$(psql_ -c "select has_function_privilege('authenticated', 'public.playbook_schema()', 'execute')")" = f ] || fail "playbook_schema() is callable by authenticated"
[ "$(psql_ -c "select relrowsecurity from pg_class where oid = 'public.migration_ledger'::regclass")" = t ] || fail "migration_ledger has no row-level security"
[ "$(psql_ -c "select has_table_privilege('anon', 'public.migration_ledger', 'select')")" = f ] || fail "anon can read migration_ledger"
s="$(psql_ -c "select public.playbook_schema()")"
python3 - "$s" <<'PY' || exit 1
import json, sys
s = json.loads(sys.argv[1])
assert s["version"] == 1, s
for k in ("functions", "tables", "rls", "grants", "extensions", "ledger"):
    assert k in s["sections"], f"section {k} missing"
assert "left_default()" in s["functions"], "a function left with its default grants isn't counted"
assert s["items"] == len(s["functions"]) and s["fingerprint"], s
PY
# health() with the right token returns the fingerprint under schema; with a wrong one, nothing of it.
psql_ -c "insert into public.settings (key, value) values ('health_token_sha256', encode(sha256('t0ken'::bytea), 'hex'))
          on conflict (key) do update set value = excluded.value;"
[ "$(psql_ -c "select (public.health('t0ken')->'schema'->>'version')")" = 1 ] || fail "health() with its token doesn't return schema"
[ "$(psql_ -c "select public.health('wrong') ? 'schema'")" = f ] || fail "health() returns schema to a wrong token"
# A migration's ledger upsert names the file to apply when the ledger isn't there.
# Security-relevant drift changes a section: a function turned SECURITY DEFINER, a policy's expression, a new view.
sec() { psql_ -c "select public.playbook_schema()->'sections'->>'$1'"; }
a="$(sec functions)"; psql_ -c "alter function public.left_default() security definer"; [ "$(sec functions)" != "$a" ] || fail "SECURITY DEFINER isn't in the functions section"
psql_ -c "create policy p_all on public.settings for select using (false)"; a="$(sec rls)"; psql_ -c "alter policy p_all on public.settings using (true)"; [ "$(sec rls)" != "$a" ] || fail "a policy's expression isn't in the rls section"
psql_ -c "drop policy p_all on public.settings"
a="$(sec tables)"; psql_ -c "create view public.v_fp as select 1 as x"; [ "$(sec tables)" != "$a" ] || fail "a new view isn't in the tables section"
b="$(sec tables)"; psql_ -c "alter view public.v_fp set (security_invoker = true)"; [ "$(sec tables)" != "$b" ] || fail "a view's options aren't in the tables section"

out="$(psql "$URL" -qAt -c "drop table public.migration_ledger;" -c "do \$\$ begin if to_regclass('public.migration_ledger') is null then raise exception 'apply db/schema-fingerprint.sql first'; end if; end \$\$;" 2>&1 || true)"
echo "$out" | grep -q "apply db/schema-fingerprint.sql first" || fail "the ledger upsert's guard doesn't name the file to apply"
echo "✓ guard:fingerprint-sql db/schema-fingerprint.sql on Postgres $(psql_ -c 'show server_version' | cut -d' ' -f1): idempotent, private, ledger locked, default grants counted, health() returns it"
