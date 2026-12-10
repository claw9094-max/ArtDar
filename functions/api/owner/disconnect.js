/* POST /api/owner/disconnect — forget the storage connection and revoke it at Google.
   Records and media are untouched; only the connection is dropped. */
import { envReady, fail, json, urls } from '../../_lib/core.js';
import { ownerRow } from '../../_lib/user.js';
import { now, run, uid } from '../../_lib/db.js';

export async function onRequestPost({ env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const token = await env.SESSIONS.get('owner:refresh');
  let revoked = false;
  if (token){
    try {
      const r = await fetch(urls(env).revoke, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
      revoked = r.ok;
    } catch (e) { revoked = false; }
    await env.SESSIONS.delete('owner:refresh');
  }
  const o = await ownerRow(env);
  if (o) await run(env.DB, "UPDATE owner_conn SET revoked_at = ? WHERE id = 'default'", now());
  await run(env.DB, 'INSERT INTO audit (id,actor_user_id,action,target_user_id,detail,created_at) VALUES (?,?,?,?,?,?)',
    uid('audit'), null, 'owner_disconnect', null, 'revoked=' + revoked, now());
  return json({ ok: true, revoked });
}
