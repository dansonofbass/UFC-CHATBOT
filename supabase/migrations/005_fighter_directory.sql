begin;
create table if not exists public.fighter_directory (
  id uuid primary key default gen_random_uuid(),
  canonical_name text not null check (length(canonical_name) between 1 and 160),
  normalized_name text not null check (length(normalized_name) between 1 and 200),
  source_url text not null unique check (source_url ~ '^https://'),
  source_type text not null,
  source_attribution text not null,
  provider_id bigint unique,
  provider_slug text,
  identity_status text not null default 'indexed'
    check (identity_status in ('indexed','resolved','verified','ambiguous')),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (identity_status <> 'verified' or (provider_id is not null and verified_at is not null))
);
create table if not exists public.fighter_directory_aliases (
  fighter_id uuid not null references public.fighter_directory(id) on delete cascade,
  normalized_alias text not null,
  alias text not null,
  source_url text not null check (source_url ~ '^https://'),
  verified boolean not null default false,
  primary key (fighter_id,normalized_alias)
);
create index if not exists fighter_directory_name on public.fighter_directory(normalized_name text_pattern_ops);
create index if not exists fighter_directory_alias on public.fighter_directory_aliases(normalized_alias text_pattern_ops);
create index if not exists fighter_directory_tokens on public.fighter_directory using gin(to_tsvector('simple',normalized_name));
alter table public.fighter_directory enable row level security;
alter table public.fighter_directory_aliases enable row level security;
revoke all on public.fighter_directory, public.fighter_directory_aliases from anon, authenticated;
grant select, insert, update on public.fighter_directory, public.fighter_directory_aliases to service_role;

-- Portable lexical candidate search. Final fuzzy scoring/ambiguity is server-side.
create or replace function public.search_fighter_directory(query_text text)
returns setof public.fighter_directory language sql stable security invoker
set search_path=public as $$
  with q as materialized (
    select to_tsquery('simple',array_to_string(tsvector_to_array(to_tsvector('simple',left(query_text,200))), ' | ')) as terms
  ), ids as (
    select id from public.fighter_directory where normalized_name=query_text
    union
    select d.id from public.fighter_directory d cross join q
      where to_tsvector('simple',d.normalized_name) @@ q.terms
    union
    select fighter_id from public.fighter_directory_aliases where verified and normalized_alias=query_text
  )
  select d.* from public.fighter_directory d join ids on ids.id=d.id
  where length(query_text) between 2 and 200
  order by (d.normalized_name=query_text) desc,d.normalized_name,d.id limit 100;
$$;
revoke all on function public.search_fighter_directory(text) from public,anon,authenticated;
grant execute on function public.search_fighter_directory(text) to service_role;
-- pg_trgm is optional: extension installation privileges vary by host.
do $$ declare extension_schema text; begin
  select n.nspname into extension_schema from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pg_trgm';
  if extension_schema is not null then
    execute format('create index if not exists fighter_directory_trgm on public.fighter_directory using gin(normalized_name %I.gin_trgm_ops)',extension_schema);
  end if;
exception when undefined_object or invalid_schema_name then
  raise notice 'pg_trgm index unavailable; lexical search and application scoring remain enabled';
end $$;
create or replace function public.search_fighter_directory_fuzzy(query_text text)
returns setof public.fighter_directory language plpgsql stable security invoker
set search_path=public as $$
declare extension_schema text;
begin
  if length(query_text) not between 3 and 200 then return; end if;
  select n.nspname into extension_schema from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pg_trgm';
  if extension_schema is null then return; end if;
  return query execute format(
    'select d.* from public.fighter_directory d where normalized_name OPERATOR(%I.%%) $1 order by %I.similarity(normalized_name,$1) desc,id limit 100',
    extension_schema,extension_schema) using query_text;
end $$;
revoke all on function public.search_fighter_directory_fuzzy(text) from public,anon,authenticated;
grant execute on function public.search_fighter_directory_fuzzy(text) to service_role;
commit;
