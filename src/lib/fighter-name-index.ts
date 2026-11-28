import fighterIndex from '@/data/ufc-name-index.json';
import { db } from './db';
import { candidates, normalize, type Identity } from './understanding';

// This is a name/identity hint only. Its numeric IDs are local row indexes,
// NEVER UFCalendar fighter IDs. Do not pass these objects to the evidence layer.
type IndexIdentity = Identity & { referenceUrl: string };
const roster: IndexIdentity[] = fighterIndex.fighters.map(([name, referenceUrl], i) => ({
  id: i + 1,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  referenceUrl,
}));
const key = 'ufc:fighter-name-index:v1';
let stored = false;
let pending: Promise<boolean> | undefined;

export const fighterNameIndexCount = () => roster.length;
export const fighterNameIndexKey = () => key;

export function recognizeFighterName(input: string): { name: string; source: string } | undefined {
  if (input.trim().length < 5 || input.length > 130) return;
  const found = candidates(input, roster);
  const best = found[0];
  if (best && best.confidence >= 0.9 &&
      !found.slice(1).some((f) => best.confidence - f.confidence < 0.06))
    return { name: best.fighter.name, source: best.fighter.referenceUrl };
  // A single-name query such as "Merab" must resolve only when that exact
  // first name or surname identifies ONE roster entry. Never guess among ties.
  const normalized = normalize(input);
  if (!/^[\\p{L}]{4,}$/u.test(normalized)) return;
  const exactTokens = roster.filter((fighter) =>
    normalize(fighter.name).split(' ').includes(normalized) ||
    normalize(fighter.slug).split(' ').includes(normalized),
  );
  return exactTokens.length === 1
    ? { name: exactTokens[0].name, source: exactTokens[0].referenceUrl }
    : undefined;
}

// One-time, idempotent persistence of names into the existing private Supabase
// query_cache table. Keeps unverified/index-only entries OUT of fighters, whose
// payload and IDs must be verified by UFCalendar. No migration or API quota needed.
export async function ensureFighterNameIndexStored(): Promise<boolean> {
  if (stored) return true;
  if (!pending) {
    pending = (async () => {
      const client = db(true);
      if (!client) return false;
      const existing = await client.from('query_cache').select('key').eq('key', key).maybeSingle();
      if (existing.error) return false;
      if (!existing.data) {
        const created = await client.from('query_cache').upsert({
          key,
          response: {
            source: fighterIndex.source,
            purpose: fighterIndex.purpose,
            count: roster.length,
            names: fighterIndex.fighters,
          },
          expires_at: '9999-12-31T00:00:00Z',
        });
        if (created.error) return false;
      }
      stored = true;
      return true;
    })().catch(() => false).finally(() => {
      pending = undefined;
    });
  }
  return pending;
}
