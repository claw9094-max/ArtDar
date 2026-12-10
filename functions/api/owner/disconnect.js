/* POST /api/owner/disconnect — forget the storage connection and revoke it at Google.
   Records and media are untouched; only the connection is dropped.
   Owner session only: this used to be reachable with no cookie at all, which let anyone on
   the internet cut the app off from the owner's Drive and, because the setup code is
   one-time, leave no way back in. */
import { envReady, fail, json, cookie, KV } from '../../_lib/core.js';
import { currentOwner, disconnectOwner, OWNER_COOKIE } from '../../_lib/user.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentOwner(env, request);
  if (!me) return fail(401, 'owner_only');
  const r = await disconnectOwner(env, env.DB);
  /* the session that dropped the connection ends with it: getting back in needs the owner's
     own Google identity through /api/owner/reconnect, not a cookie left over from before */
  const sid = cookie(request, OWNER_COOKIE) || '';
  if (sid){ try { await KV(env).delete('osess:' + sid); } catch(e){} }
  return json({ ok: true, revoked: r.revokedAtGoogle }, 200, {
    'set-cookie': OWNER_COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
  });
}
