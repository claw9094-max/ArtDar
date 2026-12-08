/* GET /api/owner/users — the accounts that can open the app. Owner session only.
   Never returns a token, a Drive id, or anything a user wrote. */
import { envReady, fail, json } from '../../_lib/core.js';
import { currentOwner } from '../../_lib/user.js';
import { all } from '../../_lib/db.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentOwner(env, request);
  if (!me) return fail(401, 'owner_only');
  const rows = await all(env.DB,
    'SELECT id, email, name, status, created_at, last_seen_at, revoked_at FROM users ORDER BY created_at DESC');
  return json({ users: rows });
}
