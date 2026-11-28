import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { candidates, normalize, understand } from '../src/lib/understanding';
import { recognizeFighterName } from '../src/lib/fighter-name-index';
import { resolveFighterEvidence } from '../src/lib/fighter-resolution';
import { researchTools } from '../src/lib/research-tools';
import { UFCalendar } from '../src/lib/ufcalendar';
import { cachedProvider, clearProviderCache } from '../src/lib/provider-cache';
import { pipelineDiagnostic, recentPipelineDiagnostics } from '../src/lib/pipeline-diagnostics';
import type { Fighter } from '../src/lib/schemas';
vi.mock('../src/lib/db', () => ({ db: () => null }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  clearProviderCache();
});
const profile = (name: string, id = 999): Fighter => ({
  id,
  name,
  slug: normalize(name).replaceAll(' ', '-'),
  nickname: null,
  nationality: null,
  source_url: 'https://www.ufcalendar.com',
  updated_at: new Date().toISOString(),
});
describe('generic identity boundaries', () => {
  it.each([
    ['tell me everything about islam makhachev', 'Islam Makhachev'],
    ['tell me about merab records', 'Merab Dvalishvili'],
    ['give me charles oleviera records', 'Charles Oliveira'],
    ['tell me everything about ilia tuporia', 'Ilia Topuria'],
    ['Who is Jon Jons?', 'Jon Jones'],
  ])('recognizes a hint without establishing a record: %s', (query, name) => {
    expect(recognizeFighterName(query)?.name).toBe(name);
  });
  it.each(['Charles Oleviera', 'Charles Unrelated', 'Charles Xyz'])(
    'never substitutes a shared forename for %s',
    (query) => {
      expect(candidates(query, [profile('Charles Radtke')])).toEqual([]);
    },
  );
  it('exact identities precede typo guesses; common names remain ambiguous', () => {
    expect(recognizeFighterName('Charles Oliveira')?.name).toBe('Charles Oliveira');
    expect(recognizeFighterName('Charles')).toBeUndefined();
    expect(
      understand('Tell me about Alex', [], [profile('Alex Sample', 1), profile('Alex Example', 2)])
        .ambiguous,
    ).toBe(true);
  });
  it('normalizes accents, Unicode width and possessives', () => {
    expect(normalize('Ｊｏｓé Álvarez')).toBe('jose alvarez');
    expect(candidates('Jose Alvarez', [profile('José Álvarez')])[0].confidence).toBe(1);
  });
  it('resolves an identity absent from the bootstrap only through validated provider data', async () => {
    const p = profile('Synthetic Example');
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: [p], meta: {} })
      .mockResolvedValueOnce({ data: p, meta: {} });
    const result = await resolveFighterEvidence(
      understand('Tell me about Synthetic Example', [], []),
      true,
      get,
    );
    expect(result.selected.map((f) => f.id)).toEqual([999]);
    expect(get.mock.calls.map((row) => row[0])).toEqual([
      '/fighters?org=ufc&q=Synthetic%20Example&limit=10',
      '/fighters/999?include=credentials',
    ]);
    expect(result.selected[0].records).toBeUndefined();
  });
  it('rejects a profile whose ID agrees but whose name contradicts the searched identity', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce({ data: [profile('Synthetic Example')], meta: {} })
      .mockResolvedValueOnce({ data: profile('Different Person'), meta: {} });
    const result = await resolveFighterEvidence(
      understand('Tell me about Synthetic Example', [], []),
      true,
      get,
    );
    expect(result.selected).toEqual([]);
    expect(result.missing).toHaveLength(1);
  });
  it('returns no facts for a nonexistent name', async () => {
    const get = vi.fn().mockResolvedValue({ data: [], meta: {} });
    const result = await resolveFighterEvidence(
      understand('Who is Nonexistent Zzzzz?', [], []),
      true,
      get,
    );
    expect(result.selected).toEqual([]);
    expect(result.missing.join(' ')).toContain('No verified provider identity');
  });
  it('keeps comparison context and replaces it on a new explicit subject', () => {
    const a = profile('Charles Oliveira', 1),
      b = profile('Islam Makhachev', 2),
      c = profile('Merab Dvalishvili', 3);
    const history = [
      { role: 'user' as const, content: 'Compare Charles Oliveira and Islam Makhachev' },
    ];
    expect(
      understand('Compare their takedown statistics', history, [a, b, c])
        .fighters.map((f) => f.id)
        .sort(),
    ).toEqual([1, 2]);
    expect(
      understand('Tell me about Merab Dvalishvili', history, [a, b, c]).fighters.map((f) => f.id),
    ).toEqual([3]);
  });
});
describe('validated bounded tools', () => {
  it('requires identity grants before any profile, record or history request', async () => {
    const get = vi.fn();
    const tools = researchTools(get, new AbortController().signal);
    await expect(tools.getFighterRecord.run({ fighterId: 123 })).rejects.toThrow('verified');
    await expect(tools.getFighterHistory.run({ fighterId: 123 })).rejects.toThrow('verified');
    await expect(tools.getFighterProfile.run({ fighterId: -1 })).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
  });
  it('validates provider output and limits repeated tool requests', async () => {
    const get = vi.fn().mockResolvedValue({ data: {}, meta: {} });
    const tools = researchTools(get, new AbortController().signal);
    for (let i = 0; i < 12; i++) await expect(tools.getRankings.run({})).rejects.toThrow();
    await expect(tools.getRankings.run({})).rejects.toThrow('budget');
    expect(get).toHaveBeenCalledTimes(12);
  });
  it('does not attach another fighter statistics panel', async () => {
    const get = vi.fn().mockResolvedValue({ data: [{ fighter_id: 2 }], meta: {} });
    const tools = researchTools(get, new AbortController().signal, [profile('Example Fighter', 1)]);
    await expect(tools.getFightStatistics.run({ fighterId: 1, fightId: 10 })).rejects.toThrow(
      'mismatch',
    );
  });
});
describe('provider and cache failure categories', () => {
  it.each([
    [401, 'unauthorized'],
    [403, 'tier_required'],
    [404, 'not_found'],
    [429, 'rate_limited'],
    [503, 'source_unavailable'],
  ])('preserves %s without selecting another key', async (status, code) => {
    const get = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ error: { code } }, { status: Number(status) }));
    const provider = new UFCalendar(get, {
      UFCALENDAR_API_KEY_1: 'synthetic',
      UFCALENDAR_API_KEY_2: 'other',
    });
    await expect(provider.request('/fighters', z.unknown())).rejects.toMatchObject({
      status: Number(status),
      code,
    });
    expect(
      get.mock.calls.every((call) => JSON.stringify(call[1]?.headers).includes('synthetic')),
    ).toBe(true);
  });
  it('categorizes timeouts without converting them into missing fighters', async () => {
    const provider = new UFCalendar(
      vi.fn().mockRejectedValue(new DOMException('timeout', 'TimeoutError')),
      { UFCALENDAR_API_KEY_1: 'synthetic' },
    );
    await expect(provider.request('/fighters', z.unknown())).rejects.toMatchObject({
      code: 'timeout',
    });
  });
  it('refreshes expired current data and does not serve stale rankings on failure', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01'));
    const signal = new AbortController().signal;
    const schema = z.object({ data: z.string() });
    await cachedProvider('/rankings/ufc', schema, async () => ({ data: 'old' }), signal);
    vi.setSystemTime(new Date('2026-11-02'));
    await expect(
      cachedProvider(
        '/rankings/ufc',
        schema,
        async () => {
          throw new Error('outage');
        },
        signal,
      ),
    ).rejects.toThrow('outage');
  });
  it('isolates deployment caches', async () => {
    const schema = z.object({ data: z.string() }),
      signal = new AbortController().signal;
    vi.stubEnv('VERCEL_ENV', 'production');
    await cachedProvider('/fighters/123', schema, async () => ({ data: 'production' }), signal);
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(
      (await cachedProvider('/fighters/123', schema, async () => ({ data: 'preview' }), signal))
        .data,
    ).toBe('preview');
  });
  it.each([
    '/fighters/../usage',
    '/fighters/%2e%2e/usage',
    '/fighters/%2fexample',
    'https://other.test/fighters',
  ])('rejects unsafe tool paths %s', async (path) => {
    const get = vi.fn();
    await expect(new UFCalendar(get, {}).request(path, z.unknown())).rejects.toThrow('Unsupported');
    expect(get).not.toHaveBeenCalled();
  });
});
it('strips unknown diagnostic fields including private conversation content', () => {
  pipelineDiagnostic('internal', 'plan', {
    intent: 'fighter_profile',
    secret: 'do-not-log',
    query: 'private conversation',
  });
  const row = recentPipelineDiagnostics().at(-1);
  expect(row?.fields).toEqual({ intent: 'fighter_profile' });
});
