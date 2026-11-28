import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { prepareChat } from '../src/lib/chat-orchestration';
import { directory, intelligentRetrieve } from '../src/lib/intelligent-retrieval';
import { queryPlan } from '../src/lib/model-understanding';

vi.mock('../src/lib/intelligent-retrieval', () => ({
  directory: vi.fn(),
  intelligentRetrieve: vi.fn(),
}));
vi.mock('../src/lib/model-understanding', () => ({ queryPlan: vi.fn() }));
vi.mock('../src/lib/cache', () => ({
  cachedEvidence: vi.fn(async (_query, _history, fn) => fn()),
}));
vi.mock('../src/lib/fighter-name-index', async (original) => ({
  ...(await original<typeof import('../src/lib/fighter-name-index')>()),
  ensureFighterNameIndexStored: vi.fn().mockResolvedValue(true),
}));

beforeEach(() => {
  vi.stubEnv('CHAT_INTELLIGENCE_ENABLED', 'true');
  vi.mocked(intelligentRetrieve).mockResolvedValue({
    text: 'verified fighter data',
    citations: [],
    cacheTtlMs: 0,
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('name-first orchestration', () => {
  it('replaces a weak Charles Radtke roster match with the intended Charles Oliveira name', async () => {
    vi.mocked(directory).mockResolvedValue([
      { id: 1, name: 'Charles Radtke', slug: 'charles-radtke' },
    ] as never);
    vi.mocked(queryPlan).mockResolvedValue({
      intent: 'out_of_scope',
      intents: ['out_of_scope'],
      fighters: [{ id: 1, name: 'Charles Radtke', slug: 'charles-radtke' }],
      candidates: [],
      ambiguous: true,
      contextual: false,
      educational: false,
      query: 'give me charles oleviera records',
      subject: 'Charles Oleviera',
      subjects: ['Charles Oleviera'],
    } as never);
    await prepareChat('give me charles oleviera records', [], new AbortController().signal);
    const calls = vi.mocked(intelligentRetrieve).mock.calls;
    expect(calls).toHaveLength(1);
    const plan = calls[0][4]!;
    expect(plan.subject).toBe('Charles Oliveira');
    expect(plan.subjects).toEqual(['Charles Oliveira']);
    expect(plan.fighters).toEqual([]);
    expect(plan.ambiguous).toBe(false);
    expect(plan.intent).toBe('fighter_history');
  });
});
