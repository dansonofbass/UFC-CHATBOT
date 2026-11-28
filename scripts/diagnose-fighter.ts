import { recognizeFighterName } from '../src/lib/fighter-name-index';
import { candidates, understand } from '../src/lib/understanding';
import { readFile } from 'node:fs/promises';

const query = process.argv.slice(2).join(' ').trim();
if (!query || query.length > 200) throw new Error('Provide a name or question of 1–200 characters');
const index = JSON.parse(await readFile('src/data/ufc-name-index.json', 'utf8')) as {
  fighters: [string, string][];
};
const hints = index.fighters.map(([name], id) => ({
  id,
  name,
  slug: name.toLowerCase().replaceAll(' ', '-'),
}));
const start = performance.now();
const ranked = candidates(query, hints);
const recognized = recognizeFighterName(query);
const plan = understand(query, [], []);
console.log(
  JSON.stringify(
    {
      mode: 'offline-bootstrap-only',
      intent: plan.intent,
      identityHint: recognized?.name ?? null,
      candidateCount: ranked.length,
      candidates: ranked
        .slice(0, 5)
        .map((row) => ({ name: row.fighter.name, confidence: row.confidence })),
      decision: recognized
        ? 'Provider validation required; no records established'
        : ranked.length > 1
          ? 'Clarification required'
          : 'Provider search required',
      latencyMs: Math.round(performance.now() - start),
      providerCalls: 0,
    },
    null,
    2,
  ),
);
