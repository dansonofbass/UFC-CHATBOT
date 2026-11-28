import { tool } from 'ai';
import { z } from 'zod';
import { searchFighters, directoryRowSchema } from './fighter-directory';
import { resolveFighter } from './fighter-resolution';
import { retrieveKnowledge } from './knowledge-retrieval';
import {
  envelope,
  fighterSchema,
  historySchema,
  fightStatSchema,
  eventSchema,
  rankingSchema,
  fightSchema,
  type Fighter,
} from './schemas';
import type { Message } from './router';

type Get = <T>(path: string, schema: z.ZodType<T>) => Promise<T>;
const identityInput = z.object({ fighterId: z.number().int().positive() }).strict();
const queryInput = z.object({ query: z.string().trim().min(2).max(200) }).strict();

// The registry works with AI SDK 7 and deterministic orchestration. Identity
// grants belong to this request and are never accepted from model-supplied data.
export function researchTools(
  get: Get,
  signal: AbortSignal,
  verified: Fighter[] = [],
  history: Message[] = [],
) {
  const permitted = new Set(verified.map((f) => f.id));
  let calls = 0,
    active = 0;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(25000)]);
  function define<I, O>(
    description: string,
    inputSchema: z.ZodType<I>,
    outputSchema: z.ZodType<O>,
    load: (input: I) => Promise<O>,
  ) {
    const run = async (raw: I): Promise<O> => {
      deadline.throwIfAborted();
      if (++calls > 12 || active >= 2) throw new Error('Research tool budget exhausted');
      const input = inputSchema.parse(raw);
      active++;
      try {
        const work = load(input);
        return await new Promise<O>((resolve, reject) => {
          const abort = () => reject(deadline.reason);
          deadline.addEventListener('abort', abort, { once: true });
          work
            .then((value) => resolve(outputSchema.parse(value)), reject)
            .catch(reject)
            .finally(() => deadline.removeEventListener('abort', abort));
        });
      } finally {
        active--;
      }
    };
    return {
      run,
      sdk: tool<I, unknown, Record<string, unknown>>({
        description,
        inputSchema,
        outputSchema,
        execute: run,
      }),
    };
  }
  const check = (id: number) => {
    if (!permitted.has(id)) throw new Error('Fighter identity must be verified first');
  };
  const profile = async ({ fighterId }: z.infer<typeof identityInput>) => {
    check(fighterId);
    const result = await get(`/fighters/${fighterId}`, envelope(fighterSchema));
    if (result.data.id !== fighterId) throw new Error('Provider identity mismatch');
    return result;
  };
  const search = define(
    'Search identity hints; results are not verified records.',
    queryInput,
    z.array(directoryRowSchema),
    ({ query }) => searchFighters(query, deadline),
  );
  const resolutionSchema = z.object({
    selected: z.array(fighterSchema.extend({ source_url: z.url(), updated_at: z.string() })),
    missing: z.array(z.string()),
    clarification: z.string().optional(),
  });
  const resolve = define(
    'Resolve names or context; verify provider identity before returning facts.',
    queryInput,
    resolutionSchema,
    async ({ query }) => {
      const result = await resolveFighter(query, {
        history,
        directory: verified,
        get,
        signal: deadline,
      });
      result.selected.forEach((f) => permitted.add(f.id));
      return result;
    },
  );
  const getFighterProfile = define(
    'Get a previously verified fighter profile.',
    identityInput,
    envelope(fighterSchema),
    profile,
  );
  const getFighterRecord = define(
    'Get scoped, source-labelled records for a verified fighter.',
    identityInput,
    z.object({
      fighterId: z.number(),
      records: fighterSchema.shape.records,
      fetchedAt: z.string().optional(),
    }),
    async (input) => {
      const result = await profile(input);
      return {
        fighterId: result.data.id,
        records: result.data.records,
        fetchedAt: result.meta.fetched_at,
      };
    },
  );
  const getFighterHistory = define(
    'Get sourced history for a previously verified fighter.',
    identityInput,
    envelope(z.array(historySchema)),
    async ({ fighterId }) => {
      check(fighterId);
      return get(`/fighters/${fighterId}/history`, envelope(z.array(historySchema)));
    },
  );
  const getFightStatistics = define(
    'Get statistics only when they include the verified requested fighter.',
    identityInput.extend({ fightId: z.number().int().positive() }),
    envelope(z.array(fightStatSchema)),
    async ({ fighterId, fightId }) => {
      check(fighterId);
      const result = await get(`/fights/${fightId}/stats`, envelope(z.array(fightStatSchema)));
      if (!result.data.some((row) => row.fighter_id === fighterId))
        throw new Error('Statistics identity mismatch');
      return result;
    },
  );
  const eventInput = z.object({ eventId: z.number().int().positive() }).strict();
  const event = async ({ eventId }: z.infer<typeof eventInput>) => {
    const result = await get(`/events/${eventId}`, envelope(eventSchema));
    if (result.data.id !== eventId) throw new Error('Event identity mismatch');
    return result;
  };
  const getEventDetails = define(
    'Get a sourced event by provider ID.',
    eventInput,
    envelope(eventSchema),
    event,
  );
  const getFightResult = define(
    'Read a completed bout from a verified event card; no invented fight endpoint.',
    eventInput.extend({ fightId: z.number().int().positive() }),
    fightSchema,
    async (input) => {
      const result = await event(input);
      const fight = result.data.card?.find(
        (f) => f.id === input.fightId && f.status === 'completed',
      );
      if (!fight || !fight.result) throw new Error('Completed result unavailable');
      return fight;
    },
  );
  const getRankings = define(
    'Get the dated official UFC rankings snapshot.',
    z.object({}).strict(),
    envelope(rankingSchema),
    async () => get('/rankings/ufc', envelope(rankingSchema)),
  );
  const searchVerifiedKnowledge = define(
    'Retrieve source-labelled MMA explanations.',
    queryInput,
    z.array(
      z.object({
        content: z.string(),
        title: z.string(),
        source_url: z.url(),
        updated_at: z.string(),
      }),
    ),
    ({ query }) => retrieveKnowledge(query, deadline),
  );
  return {
    searchFighters: search,
    resolveFighter: resolve,
    getFighterProfile,
    getFighterRecord,
    getFighterHistory,
    getFightStatistics,
    getFightResult,
    getEventDetails,
    getRankings,
    searchVerifiedKnowledge,
  };
}
