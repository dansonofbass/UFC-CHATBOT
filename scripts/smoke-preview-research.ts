// Explicit opt-in: these three requests use actual AI and data provider quotas.
export {};
const base = new URL(process.env.RESEARCH_PREVIEW_URL || 'http://invalid.local');
if (
  base.protocol !== 'https:' ||
  !base.hostname.endsWith('.vercel.app') ||
  process.env.PREVIEW_DATABASE_ISOLATED !== 'true' ||
  !process.argv.includes('--live')
)
  throw new Error(
    'Set an isolated RESEARCH_PREVIEW_URL and PREVIEW_DATABASE_ISOLATED=true, then pass --live',
  );
if (
  ['octagon-ai-indol.vercel.app', 'octagon-ai-dansonofbass-projects.vercel.app'].includes(
    base.hostname,
  )
)
  throw new Error('Production aliases are prohibited');
const results: { name: string; status: number; sourced: boolean; completed: boolean }[] = [];
for (const name of ['Charles Oliveira', 'Merab Dvalishvili', 'Ilia Topuria']) {
  const response = await fetch(new URL('/api/chat', base), {
    method: 'POST',
    signal: AbortSignal.timeout(60000),
    headers: {
      'Content-Type': 'application/json',
      Origin: base.origin,
      ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET
        ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
        : {}),
    },
    body: JSON.stringify({
      messages: [
        { role: 'user', content: `Tell me about ${name} and cite your verified sources.` },
      ],
    }),
  });
  const text = await response.text();
  const rows = text
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
  results.push({
    name,
    status: response.status,
    sourced: rows.some((row) => row.type === 'sources' && row.sources?.length > 0),
    completed: rows.some((row) => row.type === 'done') && !rows.some((row) => row.type === 'error'),
  });
  if (!response.ok) break; // Do not keep spending quota against a broken environment.
}
console.log(
  JSON.stringify(
    {
      mode: 'live-preview',
      results,
      caveat:
        'Sources and completion alone do not prove a fresh UFCalendar call or AI synthesis; inspect matching safe Vercel pipeline logs before signing off.',
    },
    null,
    2,
  ),
);
if (results.length !== 3 || results.some((r) => !r.sourced || !r.completed)) process.exitCode = 1;
