/* Any /api path that has no handler answers JSON, never the app's HTML shell. Without this,
   an unknown or not-yet-propagated API path returns index.html with a 200 and a client that
   reads it sees HTML where it expected data. */
import { fail } from '../_lib/core.js';

export async function onRequest({ request }){
  const p = new URL(request.url).pathname;
  if (!p.startsWith('/api/')) return new Response('not found', { status: 404 });
  return fail(404, 'unknown_endpoint');
}
