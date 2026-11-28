import { db } from '@/lib/db';
import { fighterNameIndexCount } from '@/lib/fighter-name-index';

export const runtime = 'nodejs';

export async function GET() {
  // Public diagnostics expose counts only; names and source data stay private.
  const client = db(true);
  if (!client)
    return Response.json({ bundledNameCount: fighterNameIndexCount(), databaseStored: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const { count, error } = await client.from('fighter_directory').select('id', { head: true, count: 'exact' });
  if (error)
    return Response.json({ bundledNameCount: fighterNameIndexCount(), databaseStored: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return Response.json({ bundledNameCount: fighterNameIndexCount(), directoryCount: count, databaseStored: (count || 0) >= fighterNameIndexCount() }, { headers: { 'Cache-Control': 'no-store' } });
}
