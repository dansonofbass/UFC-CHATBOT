\set ON_ERROR_STOP on
-- Run only in a disposable database. Supabase role stand-ins are created by the harness.
insert into public.fighter_directory(canonical_name,normalized_name,source_url,source_type,source_attribution)
values ('Alex Example','alex example','https://example.invalid/one','fixture','synthetic'),
('Alex Other','alex other','https://example.invalid/two','fixture','synthetic'),
('Jose Alvarez','jose alvarez','https://example.invalid/three','fixture','synthetic')
on conflict(source_url) do nothing;
insert into public.fighter_directory_aliases(fighter_id,normalized_alias,alias,source_url,verified)
select id,'the example','The Example','https://example.invalid/alias',true from public.fighter_directory where normalized_name='alex example'
on conflict do nothing;
do $$ begin
  if (select count(*) from public.search_fighter_directory('alex')) <> 2 then raise exception 'Ambiguous-name candidates lost'; end if;
  if (select count(*) from public.search_fighter_directory('the example')) <> 1 then raise exception 'Verified alias lookup failed'; end if;
  if (select count(*) from public.search_fighter_directory('zzzzzz')) <> 0 then raise exception 'Nonexistent identity fabricated'; end if;
  if exists(select 1 from public.fighter_directory where provider_id is not null) then raise exception 'Seed fabricated provider IDs'; end if;
  if has_table_privilege('anon','public.fighter_directory','SELECT') then raise exception 'Anonymous directory access'; end if;
  if has_table_privilege('authenticated','public.fighter_directory','UPDATE') then raise exception 'Authenticated mapping writes'; end if;
  if has_function_privilege('anon','public.search_fighter_directory(text)','EXECUTE') then raise exception 'Anonymous directory RPC'; end if;
  if not (select relrowsecurity from pg_class where oid='public.fighter_directory'::regclass) then raise exception 'Directory RLS disabled'; end if;
  if not (select relrowsecurity from pg_class where oid='public.fighter_directory_aliases'::regclass) then raise exception 'Alias RLS disabled'; end if;
  begin
    update public.fighter_directory set identity_status='verified' where normalized_name='alex example';
    raise exception 'Verification without provider ID accepted';
  exception when check_violation then null; end;
end $$;
set role service_role;
select count(*) as service_role_search_count from public.search_fighter_directory('alex');
reset role;
select 'directory migration and access assertions passed' as result;
