/* POST /api/logout: revoke at Google, delete the KV row, clear the cookie. */
import { envReady, fail, json, urls, KV, cookie, sessionCookie } from '../_lib/core.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env)) return fail(500, 'not_configured');
  const sid = request.headers.get('x-artdar-session') || cookie(request, 'arsid');
  if (!sid) return json({ ok: true, revoked: false }, 200, { 'set-cookie': sessionCookie('', 0) });
  const key = 'sess:' + sid;
  const raw = await KV(env).get(key);
  let revoked = false;
  if (raw){
    let saved = {};
    try { saved = JSON.parse(raw); } catch(e){}
    if (saved.refresh_token){
      try {
        const r = await fetch(urls(env).revoke, {
          method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: saved.refresh_token })
        });
        revoked = r.ok;
      } catch(e){ revoked = false; }
    }
    await KV(env).delete(key);
  }
  return json({ ok: true, revoked }, 200, { 'set-cookie': sessionCookie('', 0) });
}
