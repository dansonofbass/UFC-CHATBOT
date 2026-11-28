import { isAdmin } from '@/lib/admin-auth';
import { recentPipelineDiagnostics } from '@/lib/pipeline-diagnostics';
import { loadProviderSettings, settingsView } from '@/lib/provider-settings';
import { db } from '@/lib/db';

export const runtime = 'nodejs';
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  if (!(await isAdmin())) return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
  try {
    const settings = settingsView(await loadProviderSettings());
    const client = db(true);
    const result = client
      ? await client.from('fighter_directory').select('id', { count: 'exact', head: true })
      : null;
    return Response.json(
      {
        settings,
        directory: { available: !!result && !result.error, count: result?.count ?? null },
        traces: recentPipelineDiagnostics(),
        traceScope: 'Current server process only; use Vercel structured logs for all instances.',
        health:
          'Configuration and database availability only; no paid provider probes are performed.',
      },
      { headers },
    );
  } catch {
    return Response.json({ error: 'Diagnostics unavailable' }, { status: 503, headers });
  }
}
