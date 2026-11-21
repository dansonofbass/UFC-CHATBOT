import { db } from '@/lib/db';
import { fighterNameIndexCount, fighterNameIndexKey } from '@/lib/fighter-name-index';

export const runtime = 'nodejs';

export async function GET() {
  // Public diagnostics expose counts only; names and source data stay private.
  const client = db(true);
  if (!client)
    return Response.json({ bundledNameCount: fighterNameIndexCount(), databaseStored: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const { data, error } = await client.from('query_cache').select('key').eq('key', fighterNameIndexKey()).maybeSingle();
  if (error)
    return Response.json({ bundledNameCount: fighterNameIndexCount(), databaseStored: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return Response.json({ bundledNameCount: fighterNameIndexCount(), databaseStored: !!data }, { headers: { 'Cache-Control': 'no-store' } });
}
