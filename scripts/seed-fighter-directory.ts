import nextEnv from '@next/env';
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { normalize } from '../src/lib/understanding';

nextEnv.loadEnvConfig(process.cwd());
const input = JSON.parse(await readFile('src/data/ufc-name-index.json', 'utf8')) as {
  source: string;
  purpose: string;
  fighters: [string, string][];
};
const urls = new Set(input.fighters.map(([, url]) => url));
if (urls.size !== input.fighters.length) throw new Error('Duplicate source URLs; seed aborted');
const groups = new Map<string, number>();
for (const [name] of input.fighters)
  groups.set(normalize(name), (groups.get(normalize(name)) || 0) + 1);
console.log(
  JSON.stringify({
    inputCount: input.fighters.length,
    uniqueSources: urls.size,
    duplicateNameGroups: [...groups.values()].filter((n) => n > 1).length,
    dryRun: !process.argv.includes('--apply'),
  }),
);
if (process.argv.includes('--apply')) {
  // Explicit isolated target required; never infer permission from .env.local.
  if (process.env.FIGHTER_DIRECTORY_TARGET !== 'isolated-preview')
    throw new Error(
      'Set FIGHTER_DIRECTORY_TARGET=isolated-preview only after verifying database isolation',
    );
  const url = process.env.DIRECTORY_SEED_SUPABASE_URL;
  const key = process.env.DIRECTORY_SEED_SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Dedicated seed target credentials are required');
  const client = createClient(url, key, { auth: { persistSession: false } });
  for (let offset = 0; offset < input.fighters.length; offset += 200) {
    const rows = input.fighters.slice(offset, offset + 200).map(([name, source_url]) => ({
      canonical_name: name,
      normalized_name: normalize(name),
      source_url,
      source_type: 'ufcstats_identity_hint',
      source_attribution: `${input.source}; ${input.purpose}`,
      identity_status: 'indexed',
    }));
    const { error } = await client.from('fighter_directory').upsert(rows, {
      onConflict: 'source_url',
      ignoreDuplicates: true,
    });
    if (error) throw new Error(`Seed batch failed at offset ${offset}; safely rerun from start`);
    console.log(JSON.stringify({ completed: offset + rows.length }));
  }
  let reconciled = 0;
  for (let offset = 0; offset < input.fighters.length; offset += 200) {
    const { count, error } = await client
      .from('fighter_directory')
      .select('id', { head: true, count: 'exact' })
      .in(
        'source_url',
        input.fighters.slice(offset, offset + 200).map(([, source]) => source),
      );
    if (error) throw new Error('Reconciliation failed');
    reconciled += count || 0;
  }
  if (reconciled !== urls.size) throw new Error('Source count mismatch');
  console.log(JSON.stringify({ reconciled, expected: urls.size }));
}
