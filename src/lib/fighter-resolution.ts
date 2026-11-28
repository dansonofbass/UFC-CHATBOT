import { z } from 'zod';
import { candidates, type understand } from './understanding';
import { recognizeDirectoryName, rememberProviderIdentity, searchFighters } from './fighter-directory';
import { normalize } from './understanding';
import { understand as planFighter } from './understanding';
import type { Message } from './router';
import { saveFighter } from './ingestion';
import { envelope, fighterSchema, identitySchema, type Fighter } from './schemas';
import { ProviderError } from './ufcalendar';

type Get = <T>(path: string, schema: z.ZodType<T>) => Promise<T>;
export async function resolveFighter(query: string, conversationContext: {
  history: Message[]; directory: Fighter[]; get: Get; live?: boolean; signal?: AbortSignal;
}) {
  const text = z.string().trim().min(1).max(2500).parse(query);
  conversationContext.signal?.throwIfAborted();
  return resolveFighterEvidence(planFighter(text, conversationContext.history, conversationContext.directory),
    conversationContext.live ?? true, conversationContext.get, conversationContext.signal);
}
export function failureCategory(error: unknown) {
  if (error instanceof ProviderError) return error.code;
  if (error instanceof z.ZodError) return 'invalid_source_data';
  if (error instanceof DOMException) return error.name === 'TimeoutError' ? 'timeout' : 'cancelled';
  return 'source_unavailable';
}

export async function resolveFighterEvidence(
  plan: ReturnType<typeof understand<Fighter>>,
  live: boolean,
  get: Get,
  signal?: AbortSignal,
) {
  let selected = [...plan.fighters];
  const missing: string[] = [];
  let clarification: string | undefined;
  if (!live) return { selected, missing, clarification };
  const enriched = plan.intent === 'fighter_profile';
  const loaded = new Set<number>();
  const profile = async (id: number, hasSnapshot = false) => {
    try {
      return await get(
        `/fighters/${id}${enriched ? '?include=credentials' : ''}`,
        envelope(fighterSchema),
      );
    } catch (error) {
      if (
        enriched &&
        !hasSnapshot &&
        error instanceof ProviderError &&
        [400, 403].includes(error.status)
      )
        return get(`/fighters/${id}`, envelope(fighterSchema));
      throw error;
    }
  };
  const names = plan.subjects.length ? plan.subjects : plan.subject ? [plan.subject] : [];
  for (const name of names.slice(0, 3)) {
    signal?.throwIfAborted();
    if (candidates(name, selected).length) continue;
    // Canonical names come from a names-only index. Never reuse index row
    // numbers as provider fighter IDs or treat index entries as verified facts.
    const lookupName = (await recognizeDirectoryName(name, signal))?.name || name;
    try {
      const stored = (await searchFighters(lookupName, signal).catch(() => [])).filter((row) =>
        row.normalized_name === normalize(lookupName) && row.identity_status === 'verified' && row.provider_id && row.provider_slug);
      let result = stored.length === 1 ? { data: [{ id: stored[0].provider_id!, name: stored[0].canonical_name,
        slug: stored[0].provider_slug!, nickname: null, nationality: null }] } : await get(
        `/fighters?org=ufc&q=${encodeURIComponent(lookupName)}&limit=10`,
        envelope(z.array(identitySchema)),
      );
      let ranked = candidates(lookupName, result.data);
      // A provider may require correctly spelled search terms. If a full-name
      // search finds no confident match, retry with one substantial name token,
      // then rank returned identities against the ORIGINAL full name.
      // Never treat a shared first name alone as verified identification.
      if (!ranked.length && lookupName.trim().split(/\s+/).length >= 2) {
        const token = lookupName.trim().split(/\s+/).find((part) => part.length >= 4);
        if (token) {
          result = await get(
            `/fighters?org=ufc&q=${encodeURIComponent(token)}&limit=10`,
            envelope(z.array(identitySchema)),
          );
          ranked = candidates(lookupName, result.data).filter((m) => m.confidence >= 0.9);
        }
      }
      const matches = ranked[0]?.confidence >= 0.9
        ? ranked.filter((m) => ranked[0].confidence - m.confidence < 0.06)
        : ranked;
      if (matches.length > 1) {
        clarification = `Which fighter do you mean: ${matches.map((m) => m.fighter.name).join(', ')}?`;
        break;
      }
      if (!matches.length) {
        missing.push(`No verified provider identity match for ${name}.`);
        continue;
      }
      const detail = await profile(matches[0].fighter.id);
      if (detail.data.id !== matches[0].fighter.id ||
          !candidates(matches[0].fighter.name, [detail.data]).some((m) => m.confidence >= 0.9))
        throw new Error('Identity mismatch');
      await rememberProviderIdentity(detail.data.name, detail.data.id, detail.data.slug).catch(() => undefined);
      await saveFighter(detail.data, `https://api.ufcalendar.com/v1/fighters/${detail.data.id}`).catch(() => undefined);
      selected.push({
        ...detail.data,
        source_url: 'https://www.ufcalendar.com',
        updated_at: detail.meta?.fetched_at || new Date().toISOString(),
      });
      loaded.add(detail.data.id);
    } catch (error) {
      missing.push(`Fighter lookup ${failureCategory(error)}; no facts inferred.`);
    }
  }
  for (const fighter of [...selected]) {
    if (loaded.has(fighter.id)) continue;
    if (
      Date.now() - Date.parse(fighter.updated_at) < 86400000 &&
      (!plan.intents.includes('fight_statistics') || fighter.stats) &&
      (!plan.intents.includes('fighter_history') || Object.keys(fighter.records || {}).length) &&
      (!enriched || !!fighter.credentials)
    )
      continue;
    try {
      const result = await profile(fighter.id, true);
      if (result.data.id !== fighter.id || !candidates(fighter.name, [result.data]).some((m) => m.confidence >= 0.9))
        throw new Error('Identity mismatch');
      await saveFighter(result.data, `https://api.ufcalendar.com/v1/fighters/${fighter.id}`).catch(() => undefined);
      selected = selected.map((f) =>
        f.id === fighter.id
          ? {
              ...result.data,
              source_url: 'https://www.ufcalendar.com',
              updated_at: result.meta?.fetched_at || new Date().toISOString(),
            }
          : f,
      );
    } catch (error) {
      missing.push(
        `Fighter refresh ${failureCategory(error)}; retained records are dated snapshots.`,
      );
    }
  }
  return { selected, missing, clarification };
}
