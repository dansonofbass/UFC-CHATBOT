import type { Evidence } from './retrieval';
import type { Message } from './router';
import { directory, intelligentRetrieve } from './intelligent-retrieval';
import { queryPlan } from './model-understanding';
import { cachedEvidence } from './cache';
import { retrievalConfig } from './retrieval-config';
import { retrieve } from './retrieval';
import { classify, resolveIntent } from './router';
import { educationalQuestion } from './chat-strategy';
import { candidates } from './understanding';
import { recognizeDirectoryName, ambiguousDirectoryNames } from './fighter-directory';
import { pipelineDiagnostic } from './pipeline-diagnostics';

export async function prepareChat(
  query: string,
  history: Message[],
  signal: AbortSignal,
  requestId?: string,
): Promise<Evidence> {
  if (retrievalConfig().CHAT_INTELLIGENCE_ENABLED !== 'true')
    return retrieve(query, history, resolveIntent(query, history));
  const educational = educationalQuestion(query);
  const started = performance.now();
  const items = educational ? [] : await directory(signal).catch(() => []);
  let plan = await queryPlan(query, history, items, signal);
  if (!educational && plan.intent !== 'fighter_comparison' && !/\b(and|versus|vs)\b/i.test(query)) {
    const ambiguousNames = await ambiguousDirectoryNames(query, signal);
    if (ambiguousNames.length > 1) {
      chatDiagnostic(requestId || 'internal', 'identity', { method: 'clarification', candidateCount: ambiguousNames.length });
      return {
      text: '', citations: [], cacheTtlMs: 0,
      deterministic: `Which fighter do you mean: ${ambiguousNames.join(', ')}?`,
      };
    }
  }
  const indexed = !educational ? await recognizeDirectoryName(query, signal) : undefined;
  if (indexed && !/ignore|reveal|system prompt/i.test(query) && plan.intent !== 'fighter_comparison') {
    // Reconcile identities against the FULL canonical name. A weak match on
    // "Charles" must never allow "Charles Radtke" to answer a request for
    // "Charles Oliveira". Index numeric IDs are never provider IDs.
    const strong = candidates(indexed.name, items).filter((x) => x.confidence >= 0.9);
    const verified = strong.length === 1 ? [strong[0].fighter] : [];
    const intent = ['unknown', 'out_of_scope'].includes(plan.intent)
      ? classify(`UFC ${query}`, [], [indexed.name])
      : plan.intent;
    plan = {
      ...plan,
      intent,
      intents: ['unknown', 'out_of_scope'].includes(plan.intent) ? [intent] : plan.intents,
      fighters: verified,
      candidates: strong,
      ambiguous: strong.length > 1,
      subject: indexed.name,
      subjects: [indexed.name],
    };
  }
  chatDiagnostic(requestId || 'internal', 'plan', {
    intent: plan.intent,
    fighterIds: plan.fighters.map((f) => f.id).join(','),
    contextual: plan.contextual,
    topic: plan.topic || '',
    ambiguous: plan.ambiguous,
    educational: plan.educational,
    candidateCount: plan.candidates.length,
    confidenceBand: plan.candidates[0]?.confidence === 1 ? 'exact' : (plan.candidates[0]?.confidence || 0) >= 0.9 ? 'strong' : plan.candidates.length ? 'partial' : 'unresolved',
    latencyMs: Math.round(performance.now() - started),
  });
  if (plan.intent === 'out_of_scope')
    return {
      text: '',
      citations: [],
      cacheTtlMs: 0,
      deterministic:
        'I can help with UFC fighters, events, fight history, and MMA concepts. What would you like to explore?',
    };
  if (plan.educational) return intelligentRetrieve(query, history, items, signal, plan, requestId);
  return cachedEvidence(query, JSON.stringify(history), () =>
    intelligentRetrieve(
      query,
      history,
      items,
      AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      plan,
      requestId,
    ),
  );
}

export function chatDiagnostic(
  requestId: string,
  stage: string,
  fields: Record<string, string | number | boolean>,
) {
  // Deliberately excludes raw messages, provider errors and credentials.
  pipelineDiagnostic(requestId, stage, fields);
}
