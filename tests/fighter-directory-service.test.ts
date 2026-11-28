import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  searchFighters,
  recognizeDirectoryName,
  ambiguousDirectoryNames,
  clearDirectoryCache,
} from '../src/lib/fighter-directory';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), aliases: vi.fn() }));
vi.mock('../src/lib/db', () => ({
  db: () => ({
    rpc: (...args: unknown[]) => ({ abortSignal: () => mocks.rpc(...args) }),
    from: () => ({
      select: () => ({
        in: () => ({ eq: () => ({ limit: () => ({ abortSignal: () => mocks.aliases() }) }) }),
      }),
    }),
  }),
}));
const row = (name: string, id = '11111111-1111-4111-8111-111111111111') => ({
  id,
  canonical_name: name,
  normalized_name: name.toLowerCase(),
  source_url: 'https://example.invalid/identity',
  source_type: 'fixture',
  provider_id: null,
  provider_slug: null,
  identity_status: 'indexed',
});
beforeEach(() => {
  clearDirectoryCache();
  mocks.rpc.mockReset();
  mocks.aliases.mockReset().mockResolvedValue({ data: [], error: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
it('uses the database directory as the primary identity source', async () => {
  mocks.rpc.mockResolvedValue({ data: [row('Synthetic Person')], error: null });
  expect(await recognizeDirectoryName('Synthetic Person')).toEqual({
    name: 'Synthetic Person',
    source: 'https://example.invalid/identity',
  });
  expect(mocks.rpc).toHaveBeenCalledWith('search_fighter_directory', {
    query_text: 'synthetic person',
  });
});
it('uses database verified aliases without confusing them with provider IDs', async () => {
  mocks.rpc.mockResolvedValue({ data: [row('Synthetic Person')], error: null });
  mocks.aliases.mockResolvedValue({
    data: [{ fighter_id: row('Synthetic Person').id, alias: 'The Example' }],
    error: null,
  });
  expect((await recognizeDirectoryName('The Example'))?.name).toBe('Synthetic Person');
  expect((await searchFighters('The Example'))[0].provider_id).toBeNull();
});
it('keeps ambiguous database names ambiguous even if the bootstrap is smaller', async () => {
  mocks.rpc.mockResolvedValue({
    data: [row('Merab Dvalishvili'), row('Merab Example', '22222222-2222-4222-8222-222222222222')],
    error: null,
  });
  expect(await recognizeDirectoryName('Merab')).toBeUndefined();
  expect(await ambiguousDirectoryNames('Merab')).toHaveLength(2);
});
it('does not negative-cache database outages or missing migrations', async () => {
  mocks.rpc
    .mockResolvedValueOnce({ data: null, error: { code: 'missing_migration' } })
    .mockResolvedValueOnce({ data: [row('Synthetic Person')], error: null });
  expect(await searchFighters('Synthetic Person')).toEqual([]);
  expect(await searchFighters('Synthetic Person')).toHaveLength(1);
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
});
it('expires genuine negative results and falls back to indexed fuzzy RPC', async () => {
  vi.useFakeTimers();
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  await searchFighters('Synthetic Person');
  await searchFighters('Synthetic Person');
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.rpc.mock.calls[1][0]).toBe('search_fighter_directory_fuzzy');
  vi.advanceTimersByTime(16000);
  await searchFighters('Synthetic Person');
  expect(mocks.rpc).toHaveBeenCalledTimes(4);
});
