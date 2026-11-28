import { z } from 'zod';

// Bounded process-local traces complement durable platform logs. No raw user
// content or arbitrary error messages are accepted by this schema.
const fieldsSchema = z.object({
  intent: z
    .string()
    .regex(/^[a-z_]+$/)
    .max(40)
    .optional(),
  fighterIds: z
    .string()
    .regex(/^[\d,]*$/)
    .max(100)
    .optional(),
  contextual: z.boolean().optional(),
  ambiguous: z.boolean().optional(),
  educational: z.boolean().optional(),
  sources: z.number().int().nonnegative().optional(),
  hasEvidence: z.boolean().optional(),
  latencyMs: z.number().nonnegative().optional(),
  emitted: z.boolean().optional(),
  status: z.enum(['unavailable', 'generated', 'fallback', 'error', 'hit', 'miss']).optional(),
  method: z.enum(['directory', 'provider', 'bootstrap', 'clarification']).optional(),
  candidateCount: z.number().int().nonnegative().optional(),
  provider: z.enum(['groq', 'openrouter', 'ufcalendar']).optional(),
  slot: z.number().int().min(1).max(3).optional(),
  cacheHit: z.boolean().optional(),
  httpStatus: z.number().int().min(0).max(599).optional(),
  confidenceBand: z.enum(['exact', 'strong', 'partial', 'unresolved']).optional(),
});
type Trace = { requestId: string; stage: string; at: string; fields: z.infer<typeof fieldsSchema> };
const traces: Trace[] = [];
export function pipelineDiagnostic(
  requestId: string,
  stage: string,
  fields: Record<string, unknown>,
) {
  if (!/^(internal|[a-f0-9-]{36})$/.test(requestId) || !/^[a-z_]{1,40}$/.test(stage)) return;
  const parsed = fieldsSchema.safeParse(fields);
  if (!parsed.success) return;
  const row = { requestId, stage, at: new Date().toISOString(), fields: parsed.data };
  if (traces.length >= 200) traces.shift();
  traces.push(row);
  console.info(JSON.stringify({ component: 'chat', ...row }));
}
export const recentPipelineDiagnostics = () =>
  traces.slice(-100).map((row) => ({ ...row, fields: { ...row.fields } }));
