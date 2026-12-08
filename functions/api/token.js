/* POST /api/token: exchange the session id for a short-lived access token.
   The refresh token stays in KV; invalid_grant drops the row and tells the app to re-ask. */
import { envReady, fail, json, urls, KV, cookie } from '../_lib/core.js';

export async function onRequestPost({ request, env }){
  /* "you have no session id" is decidable without any config, so it is answered first */
  const sid = request.headers.get('x-artdar-session') || cookie(request, 'arsid');
  if (!sid) return fail(401, 'no_session');
  if (!envReady(env)) return fail(500, 'not_configured');
  const key = 'sess:' + sid;
  const raw = await KV(env).get(key);
  if (!raw) return fail(401, 'no_session');
  let saved = {};
  try { saved = JSON.parse(raw); } catch(e){ await KV(env).delete(key); return fail(401, 'no_session'); }

  const body = new URLSearchParams({
    grant_type: 'refresh_token', refresh_token: saved.refresh_token,
    client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET
  });
  let res, data = {};
  try {
    res = await fetch(urls(env).token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    data = await res.json().catch(() => ({}));
  } catch(e){ return fail(502, 'google_unreachable'); }
  if (res.status === 400 || res.status === 401){
    if (String(data.error || '').includes('invalid_grant')){
      await KV(env).delete(key);
      return fail(401, 'invalid_grant');
    }
    return fail(502, String(data.error || 'exchange_failed'));
  }
  if (!res.ok || !data.access_token) return fail(502, String(data.error || 'exchange_failed'));
  return json({ access_token: data.access_token, expires_in: data.expires_in || 3600 });
}
