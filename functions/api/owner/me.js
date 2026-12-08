/* GET /api/owner/me — the console's own details: which account holds the storage, since
   when, and how many accounts can open the app. Owner session only, so nothing here is ever
   handed to a stranger reading the public status. */
import { envReady, fail, json } from '../../_lib/core.js';
import { currentOwner, ownerRow } from '../../_lib/user.js';
import { one } from '../../_lib/db.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentOwner(env, request);
  if (!me) return fail(401, 'owner_only');
  const o = await ownerRow(env);
  const users = await one(env.DB, "SELECT COUNT(*) AS n FROM users WHERE status = 'active'");
  return json({
    email: (o && o.email) || '',
    connectedAt: (o && o.connected_at) || 0,
    users: (users && users.n) || 0
  });
}
