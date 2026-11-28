import { recognizeFighterName } from '../src/lib/fighter-name-index';
const questions = [
  'Islam Makhachev',
  'Charles Oleviera',
  'Ilia Tuporia',
  'Jon Jons',
  'Merab',
  'Charles',
  'Nobody Zzzzz',
];
const samples: number[] = [];
for (let i = 0; i < 5; i++)
  for (const query of questions) {
    const start = performance.now();
    recognizeFighterName(query);
    samples.push(performance.now() - start);
  }
samples.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      mode: 'local-bootstrap',
      runs: samples.length,
      providerCalls: 0,
      p50Ms: samples[Math.floor(samples.length * 0.5)],
      p95Ms: samples[Math.floor(samples.length * 0.95)],
      note: 'Database EXPLAIN ANALYZE must be run separately against an isolated seeded target.',
    },
    null,
    2,
  ),
);
