import { z } from 'zod';
import { db } from './db';
import { candidates, normalize } from './understanding';
import { recognizeFighterName, bootstrapCandidates } from './fighter-name-index';

export const directoryRowSchema = z.object({
  id: z.uuid(),
  canonical_name: z.string(),
  normalized_name: z.string(),
  source_url: z.url(),
  source_type: z.string(),
  provider_id: z.number().int().positive().nullable(),
  provider_slug: z.string().nullable(),
  identity_status: z.enum(['indexed', 'resolved', 'verified', 'ambiguous']),
  aliases: z.array(z.string()).default([]),
});
export type DirectoryRow = z.infer<typeof directoryRowSchema>;
const memory = new Map<string, { until: number; rows: DirectoryRow[] }>();
export function clearDirectoryCache() {
  memory.clear();
}

// Never return a local row index as a provider identity. This service returns hints.
export async function searchFighters(query: string, signal?: AbortSignal): Promise<DirectoryRow[]> {
  const text = normalize(z.string().trim().min(2).max(200).parse(query));
  const key = `${process.env.VERCEL_ENV || 'development'}:${text}`;
  const hit = memory.get(key);
  if (hit && hit.until > Date.now()) return hit.rows;
  const client = db(true);
  if (!client) return [];
  signal?.throwIfAborted();
  const lookupSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(1500)])
    : AbortSignal.timeout(1500);
  const call = client.rpc('search_fighter_directory', { query_text: text });
  const result = await call.abortSignal(lookupSignal);
  if (result.error) return []; // Operational failures are never negative-cached.
  let rows = z.array(directoryRowSchema).parse(result.data);
  if (!rows.length) {
    const fuzzyCall = client.rpc('search_fighter_directory_fuzzy', { query_text: text });
    const fuzzy = await fuzzyCall.abortSignal(lookupSignal);
    if (!fuzzy.error) rows = z.array(directoryRowSchema).parse(fuzzy.data);
  }
  if (rows.length) {
    const aliasesQuery = client
      .from('fighter_directory_aliases')
      .select('fighter_id,alias')
      .in(
        'fighter_id',
        rows.map((row) => row.id),
      )
      .eq('verified', true)
      .limit(500);
    const aliases = await aliasesQuery.abortSignal(lookupSignal);
    if (!aliases.error)
      for (const row of rows)
        row.aliases = (aliases.data || [])
          .filter((alias) => alias.fighter_id === row.id)
          .map((alias) => alias.alias);
  }
  if (memory.size >= 256) memory.delete(memory.keys().next().value!);
  memory.set(key, { until: Date.now() + (rows.length ? 60000 : 15000), rows });
  return rows;
}

export async function recognizeDirectoryName(query: string, signal?: AbortSignal) {
  const rows = await searchFighters(query, signal).catch(() => []);
  const ranked = candidates(
    query,
    rows.map((row, id) => ({
      id,
      name: row.canonical_name,
      slug: row.normalized_name.replaceAll(' ', '-'),
      aliases: row.aliases,
      row,
    })),
  );
  const top = ranked[0];
  if (top && (!ranked[1] || top.confidence - ranked[1].confidence >= 0.06))
    return { name: top.fighter.name, source: top.fighter.row.source_url };
  // Database ambiguity must not be erased by a smaller bootstrap roster.
  if (ranked.length > 1) return;
  return recognizeFighterName(query);
}

export async function ambiguousDirectoryNames(query: string, signal?: AbortSignal) {
  const rows = await searchFighters(query, signal).catch(() => []);
  const ranked = rows.length
    ? candidates(
        query,
        rows.map((row, id) => ({
          id,
          name: row.canonical_name,
          slug: row.normalized_name.replaceAll(' ', '-'),
          aliases: row.aliases,
        })),
      ).map((m) => ({ name: m.fighter.name, confidence: m.confidence }))
    : bootstrapCandidates(query);
  if (ranked.length < 2 || ranked[0].confidence - ranked[1].confidence >= 0.06) return [];
  return ranked
    .filter((row) => ranked[0].confidence - row.confidence < 0.06)
    .slice(0, 5)
    .map((row) => row.name);
}

export async function rememberProviderIdentity(name: string, id: number, slug: string) {
  const client = db(true);
  if (!client) return;
  // Only exact normalized hints may receive a provider mapping. Ambiguous names
  // remain unmapped. Records always stay in the existing verified fighters table.
  const normalized = normalize(name);
  const result = await client
    .from('fighter_directory')
    .select('id')
    .eq('normalized_name', normalized)
    .limit(2);
  if (result.error || result.data?.length !== 1) return;
  await client
    .from('fighter_directory')
    .update({
      provider_id: id,
      provider_slug: slug,
      identity_status: 'verified',
      verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', result.data[0].id)
    .is('provider_id', null);
}
