/* GET /api/owner/status — is a storage account connected, and to which address.
   Never returns the token. */
import { envReady, fail, json } from '../../_lib/core.js';
import { ownerRow } from '../../_lib/user.js';
import { one } from '../../_lib/db.js';

export async function onRequestGet({ env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const o = await ownerRow(env);
  const token = await env.SESSIONS.get('owner:refresh');
  const users = await one(env.DB, "SELECT COUNT(*) AS n FROM users WHERE status = 'active'");
  return json({
    connected: !!(o && o.email && token && !o.revoked_at),
    email: (o && o.email) || '',
    connectedAt: (o && o.connected_at) || 0,
    hasToken: !!token,
    users: (users && users.n) || 0
  });
}
