/* GET /api/owner/alerts — the newest delivery attempts, so a notification that never left
   is visible on the owner screen instead of only sitting in a table nobody opens.
   Owner session only; never returns a user's record content. */
import { envReady, fail, json } from '../../_lib/core.js';
import { currentOwner } from '../../_lib/user.js';
import { all } from '../../_lib/db.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentOwner(env, request);
  if (!me) return fail(401, 'owner_only');
  const rows = await all(env.DB,
    'SELECT id, kind, to_email, subject, status, error, created_at, sent_at FROM alerts ORDER BY created_at DESC LIMIT 25');
  const failed = rows.filter(r => r.status !== 'sent').length;
  return json({ ok: true, failed, count: rows.length, alerts: rows });
}
