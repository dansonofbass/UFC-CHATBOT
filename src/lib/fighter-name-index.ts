import fighterIndex from '@/data/ufc-name-index.json';
import { candidates } from './understanding';

// Local IDs are bootstrap offsets, NEVER provider IDs; only names escape here.
const roster = fighterIndex.fighters.map(([name, referenceUrl], id) => ({
  id, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), referenceUrl,
}));
export const fighterNameIndexCount = () => roster.length;
export const fighterNameIndexKey = () => 'ufc:fighter-name-index:v1';
export const bootstrapCandidates = (input: string) => candidates(input, roster)
  .slice(0, 10).map((match) => ({ name: match.fighter.name, source: match.fighter.referenceUrl, confidence: match.confidence }));
export function recognizeFighterName(input: string): { name: string; source: string } | undefined {
  if (input.trim().length < 3 || input.length > 200) return;
  const found = candidates(input, roster);
  const best = found[0];
  if (!best || (found[1] && best.confidence - found[1].confidence < 0.06)) return;
  return { name: best.fighter.name, source: best.fighter.referenceUrl };
}
