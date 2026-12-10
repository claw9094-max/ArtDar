/* POST /api/logout: delete the user session (and legacy session if present) from KV and clear cookies. */
import { envReady, fail, json, urls, KV, cookie, sessionCookie } from '../_lib/core.js';
import { USER_COOKIE, userCookie } from '../_lib/user.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env)) return fail(500, 'not_configured');
  const usid = cookie(request, USER_COOKIE) || request.headers.get('x-artdar-user') || '';
  const lsid = cookie(request, 'arsid') || request.headers.get('x-artdar-session') || '';
  let revoked = false;

  if (usid){
    await KV(env).delete('usess:' + usid);
    revoked = true;
  }

  if (lsid){
    const key = 'sess:' + lsid;
    const raw = await KV(env).get(key);
    if (raw){
      let saved = {};
      try { saved = JSON.parse(raw); } catch(e){}
      if (saved.refresh_token){
        try {
          const r = await fetch(urls(env).revoke, {
            method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: saved.refresh_token })
          });
          revoked = r.ok || revoked;
        } catch(e){}
      }
      await KV(env).delete(key);
    }
  }

  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  headers.append('set-cookie', userCookie('', 0));
  headers.append('set-cookie', sessionCookie('', 0));
  return new Response(JSON.stringify({ ok: true, revoked }), { status: 200, headers });
}
