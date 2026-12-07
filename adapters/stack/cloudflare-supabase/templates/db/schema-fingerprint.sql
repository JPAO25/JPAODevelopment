-- The schema fingerprint and the migration ledger (playbook-owned: a sync file; the playbook's data-evolution
-- standard). Applied before any numbered migration, and again whenever its version changes, by the apply-migration
-- steps. Safe to run more than once.
--
-- playbook_schema() is internal: revoked from everyone, reached only through health() with the database's own token.
-- Release (scripts/release-check.mjs) compares what staging and production report, section by section, and compares
-- the production ledger with the migrations of the commit being released.

create table if not exists public.migration_ledger (
  n integer primary key,               -- the migration's number, 002 for db/migrations/002_*.sql
  file text not null,                  -- its file name
  contract text,                       -- for a contract migration, "<expand number> after v<release>"
  applied_at timestamptz not null default now()
);
alter table public.migration_ledger enable row level security;   -- no policies: only the service role writes it
revoke all on table public.migration_ledger from public, anon, authenticated;

create or replace function public.playbook_schema() returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $$
  with
  fns as (
    select p.oid::regprocedure::text as sig,
           md5(p.prosrc) || ':' || coalesce(p.proacl::text, 'default') || ':' || p.prosecdef::text || ':' ||
           coalesce(array_to_string(p.proconfig, ','), '') || ':' || pg_get_function_result(p.oid) as h
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
  ),
  tbls as (
    select c.oid, c.relname, c.relrowsecurity, c.relforcerowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
  ),
  views as (   -- views and materialized views: their definition and options (security_invoker among them)
    select c.relname, c.relkind::text || ':' || md5(pg_get_viewdef(c.oid)) || ':' || coalesce(array_to_string(c.reloptions, ','), '') as h
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('v', 'm')
  ),
  cols as (
    select t.relname,
           string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ' not null' else '' end,
                      ', ' order by a.attname) as h
      from tbls t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
     group by t.relname
  ),
  rls as (
    select t.relname,
           t.relrowsecurity::text || '/' || t.relforcerowsecurity::text || '/' ||
           coalesce((select string_agg(p.polname || ':' || p.polcmd::text || ':' || p.polpermissive::text || ':' || p.polroles::text || ':' ||
                                       coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
                                       ';' order by p.polname)
                       from pg_policy p where p.polrelid = t.oid), '') as h
      from tbls t
  ),
  grants as (
    select table_name || ':' || grantee || ':' || privilege_type as g
      from information_schema.role_table_grants
     where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
  ),
  exts as (select extname from pg_extension),
  ledger as (select n, file from public.migration_ledger),
  s as (
    select
      (select coalesce(md5(string_agg(sig || '=' || h, ',' order by sig)), '') from fns) as functions,
      (select count(*) from fns) as items,
      (select coalesce(md5(string_agg(x, ',' order by x)), '')
         from (select relname || '(' || h || ')' as x from cols union all select relname || '=' || h from views) v) as tables,
      (select coalesce(md5(string_agg(relname || '=' || h, ',' order by relname)), '') from rls) as rls,
      (select coalesce(md5(string_agg(g, ',' order by g)), '') from grants) as grants,
      (select coalesce(string_agg(extname, ',' order by extname), '') from exts) as extensions,
      (select coalesce(md5(string_agg(n::text || ':' || file, ',' order by n)), '') from ledger) as ledger
  )
  select jsonb_build_object(
    'version', 1,
    'fingerprint', md5(s.functions || s.tables || s.rls || s.grants || s.extensions || s.ledger),
    'items', s.items,
    'sections', jsonb_build_object('functions', s.functions, 'tables', s.tables, 'rls', s.rls, 'grants', s.grants,
                                   'extensions', s.extensions, 'ledger', s.ledger),
    'functions', (select coalesce(jsonb_object_agg(sig, md5(h)), '{}'::jsonb) from fns),
    'ledgerRows', (select coalesce(jsonb_agg(jsonb_build_array(l.n, l.file, l.contract) order by l.n), '[]'::jsonb) from public.migration_ledger l)
  )
  from s
$$;
revoke execute on function public.playbook_schema() from public;
revoke execute on function public.playbook_schema() from anon, authenticated;
