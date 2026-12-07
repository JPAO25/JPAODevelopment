-- 001: the foundation every later migration relies on. Safe to run more than once.
-- Supabase grants EXECUTE on every new function in public to anon and authenticated: revoke in the same file.

create table if not exists public.settings (key text primary key, value text not null);
alter table public.settings enable row level security;   -- no policies: access only through functions

-- Per-address limit for public functions (baseline rule 4). The address comes from cf-connecting-ip, never
-- x-forwarded-for, and only a salted hash is kept, for a minute.
create table if not exists public.rate_hits (bucket text not null, at timestamptz not null default now());
alter table public.rate_hits enable row level security;
create index if not exists rate_hits_bucket_at on public.rate_hits (bucket, at);

create or replace function public.client_bucket() returns text language sql stable security definer set search_path = public as $$
  select md5(coalesce(current_setting('request.headers', true)::jsonb->>'cf-connecting-ip',
                      current_setting('request.headers', true)::jsonb->>'x-real-ip', 'unknown')
             || coalesce((select value from public.settings where key = 'hash_salt'), ''))
$$;
revoke execute on function public.client_bucket() from public;
revoke execute on function public.client_bucket() from anon, authenticated;

create or replace function public.read_guard(p_name text, p_per_minute int) returns boolean language plpgsql security definer set search_path = public as $$
declare b text := p_name || ':' || public.client_bucket(); n int;
begin
  delete from public.rate_hits where at < now() - interval '1 minute';
  select count(*) into n from public.rate_hits where bucket = b and at > now() - interval '1 minute';
  if n >= p_per_minute then
    perform set_config('response.status', '429', true);
    return false;
  end if;
  insert into public.rate_hits (bucket) values (b);
  return true;
end $$;
revoke execute on function public.read_guard(text, int) from public;
revoke execute on function public.read_guard(text, int) from anon, authenticated;

-- health(): public, limited per address, and answers only "ok" unless the caller has this database's health token
-- (compared by digest: settings.health_token_sha256 holds sha256 of the token, never the token). With the token it
-- adds the schema fingerprint and the last dump's time (db/schema-fingerprint.sql, applied before this file), which Release compares between
-- staging and production (scripts/release-check.mjs).
create or replace function public.health(p_token text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare want text := (select value from public.settings where key = 'health_token_sha256');
begin
  if not public.read_guard('health', 30) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if p_token is null or want is null or encode(sha256(convert_to(p_token, 'UTF8')), 'hex') <> want then
    return jsonb_build_object('ok', true);
  end if;
  -- lastDumpAt: settings.last_dump_at, written by the Dump workflow after each confirmed upload (scripts/ops-check.mjs).
  return jsonb_build_object('ok', true, 'schema', public.playbook_schema(),
                            'lastDumpAt', (select value from public.settings where key = 'last_dump_at'));
end $$;
revoke execute on function public.health(text) from public;
grant execute on function public.health(text) to anon, authenticated;
