import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { normalize } from '../src/lib/understanding';

// Entire lifecycle targets a newly named local container; no .env is loaded.
const name = `octagon-directory-test-${Date.now()}`;
const docker = (args: string[], input?: string) =>
  execFileSync('docker', args, {
    input,
    encoding: 'utf8',
    timeout: 60000,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
const sql = (input: string) =>
  docker(['exec', '-i', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], input);
const literal = (s: string) => `'${s.replaceAll("'", "''")}'`;
try {
  docker([
    'run',
    '--rm',
    '-d',
    '--name',
    name,
    '--network',
    'none',
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    'postgres:17-alpine',
  ]);
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      docker(['exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
      ready = true;
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!ready) throw new Error('Disposable PostgreSQL did not start');
  sql(
    'create role anon; create role authenticated; create role service_role bypassrls; create schema extensions; grant usage on schema public to service_role;',
  );
  sql(
    `create table public.fighters(id integer primary key,payload jsonb); insert into public.fighters values(7,'{"verified":"sentinel"}');`,
  );
  const migration = readFileSync('supabase/migrations/005_fighter_directory.sql', 'utf8');
  sql(migration);
  console.log(sql(readFileSync('tests/fighter-directory.sql', 'utf8')));
  sql('create extension pg_trgm with schema extensions;');
  sql(migration); // Reapply with optional pg_trgm enabled.
  const { fighters, source, purpose } = JSON.parse(
    readFileSync('src/data/ufc-name-index.json', 'utf8'),
  ) as {
    fighters: [string, string][];
    source: string;
    purpose: string;
  };
  const seed = () => {
    for (let offset = 0; offset < fighters.length; offset += 200) {
      const values = fighters
        .slice(offset, offset + 200)
        .map(
          ([name, url]) =>
            `(${[name, normalize(name), url, 'ufcstats_identity_hint', `${source}; ${purpose}`].map(literal).join(',')})`,
        );
      sql(
        `insert into public.fighter_directory(canonical_name,normalized_name,source_url,source_type,source_attribution) values ${values.join(',')} on conflict(source_url) do nothing;`,
      );
    }
  };
  seed();
  sql(
    `update public.fighter_directory set provider_id=12345, provider_slug='synthetic-verified',identity_status='verified',verified_at=now() where source_url=${literal(fighters[0][1])};`,
  );
  seed();
  console.log(
    sql(`do $$ begin
    if (select count(*) from public.fighter_directory where source_type='ufcstats_identity_hint') <> ${fighters.length} then raise exception 'Seed count mismatch'; end if;
    if not exists(select 1 from public.fighter_directory where provider_id=12345 and identity_status='verified') then raise exception 'Seed overwrote verified mapping'; end if;
    if not exists(select 1 from public.fighters where id=7 and payload->>'verified'='sentinel') then raise exception 'Verified fighters changed'; end if;
    if not exists(select 1 from pg_indexes where indexname='fighter_directory_trgm') then raise exception 'Optional trigram index missing'; end if;
    if not exists(select 1 from public.search_fighter_directory_fuzzy('charls oleviera') where canonical_name='Charles Oliveira') then raise exception 'Indexed fuzzy search failed'; end if;
  end $$;
  analyze public.fighter_directory;
  explain (analyze,buffers) select * from public.search_fighter_directory('charles oleviera');
  select count(*) as imported_hints from public.fighter_directory where source_type='ufcstats_identity_hint';
  select count(*) as duplicate_name_groups from (select normalized_name from public.fighter_directory where source_type='ufcstats_identity_hint' group by 1 having count(*)>1) d;`),
  );
  console.log(
    'PASS: portable search, pg_trgm, RLS/grants, aliases, constraints, 4,630-row idempotent seed, preserved verified mapping. No external requests.',
  );
} finally {
  docker(['rm', '-f', name]);
}
