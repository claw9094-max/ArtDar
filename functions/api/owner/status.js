/* GET /api/owner/status — is a storage account connected, and does a token exist.
   Public on purpose (the app and the owner page both ask before sign-in), so it carries no
   address, no user count and nothing else that describes his account. The console's own
   details come from /api/owner/me, which needs the owner session. */
import { envReady, fail, json } from '../../_lib/core.js';
import { ownerRow } from '../../_lib/user.js';

export async function onRequestGet({ env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const o = await ownerRow(env);
  const token = await env.SESSIONS.get('owner:refresh');
  return json({
    connected: !!(o && o.email && token && !o.revoked_at),
    hasToken: !!token
  });
}
