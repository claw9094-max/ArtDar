/* GET /oauth2callback: Google sends the code here for all three flows. State and verifier
   are checked before anything is exchanged; tokens never leave the server.

   The flow is chosen by the `kind` saved with the state, never by anything in the query:
   - kind 'user'  : identity sign-in (openid email). Creates a USER session cookie.
   - kind 'owner' : the owner's storage connection. Stores the refresh token in KV.
   - no kind      : the original app sign-in, unchanged. */
import { envReady, fail, urls, redirectUri, KV, cookie, rand, sessionCookie, SESSION_TTL } from './_lib/core.js';
import { one, run, uid, now } from './_lib/db.js';
import { userCookie, USER_TTL, ownerTokenKey } from './_lib/user.js';
import { notifyOwner } from './_lib/alert.js';

async function identity(accessToken){
  try {
    const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: 'Bearer ' + accessToken } });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || !j.sub) return null;
    return { sub: j.sub, email: j.email || '', name: j.name || '' };
  } catch (e) { return null; }
}

export async function onRequestGet({ request, env }){
  const url = new URL(request.url);
  const origin = env.APP_ORIGIN || url.origin;
  const back = (q) => Response.redirect(origin + '/?auth=' + q, 302);
  const to = (q) => Response.redirect(origin + '/' + q, 302);
  if (!envReady(env)) return fail(500, 'not_configured');
  if (url.searchParams.get('error')) return back('denied');

  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('code') || '';
  if (!state || !code) return back('bad_state');

  const key = 'pkce:' + state;
  const raw = await KV(env).get(key);
  await KV(env).delete(key);                       /* one use only, even on failure */
  if (!raw) return back('bad_state');
  let saved = {};
  try { saved = JSON.parse(raw); } catch(e){ return back('bad_state'); }
  if (!saved.verifier || Date.now() - (saved.at || 0) > 600000) return back('bad_state');

  const body = new URLSearchParams({
    code, grant_type: 'authorization_code',
    client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri(env, request), code_verifier: saved.verifier
  });
  let res, data = {};
  try {
    res = await fetch(urls(env).token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    data = await res.json().catch(() => ({}));
  } catch(e){ return back('exchange_failed'); }
  /* the exact reason Google gave, carried back so a failed sign-in is diagnosable without
     the server log: invalid_client means the client id/secret pair is wrong, invalid_grant
     means the code was spent or does not match the verifier */
  if (!res.ok || !data.access_token){
    try { console.log('oauth2callback exchange failed', res.status, String((data && data.error) || ''), 'redirect_uri', redirectUri(env, request)); } catch(e){}
    return back('exchange_failed_' + String((data && data.error) || ('http' + res.status)));
  }

  const kind = saved.kind || 'session';

  if (kind === 'user'){
    if (!env.DB) return back('no_db');
    const who = await identity(data.access_token);
    if (!who || !who.email) return back('user_no_identity');
    const existing = await one(env.DB, 'SELECT id, name FROM users WHERE google_sub = ?', who.sub);
    let userId, created = false;
    if (existing){
      userId = existing.id;
      await run(env.DB, 'UPDATE users SET email = ?, name = ?, last_seen_at = ? WHERE id = ?', who.email, who.name || existing.name || '', now(), userId);
    } else {
      userId = uid('u');
      await run(env.DB, 'INSERT INTO users (id, google_sub, email, name, role, status, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?)',
        userId, who.sub, who.email, who.name || '', 'user', 'active', now(), now());
      created = true;
    }
    const sid = rand(32);
    await KV(env).put('usess:' + sid, JSON.stringify({ user_id: userId, at: Date.now() }), { expirationTtl: USER_TTL });
    if (created){
      /* the owner hears about a new account; the row in alerts records whether it left */
      try { await notifyOwner(env, { id: userId, email: who.email, name: who.name }); } catch(e){}
    }
    return new Response(null, {
      status: 302,
      headers: { location: origin + '/?u=' + (created ? 'new' : 'ok'), 'set-cookie': userCookie(sid, USER_TTL), 'cache-control': 'no-store' }
    });
  }

  if (kind === 'owner'){
    if (!env.DB) return back('no_db');
    if (!data.refresh_token) return back('owner_no_refresh');
    const who = await identity(data.access_token);
    if (!who || !who.email) return back('owner_no_identity');
    const cur = await one(env.DB, "SELECT google_sub, email FROM owner_conn WHERE id = 'default'");
    /* one storage account only: a second Google account cannot take the connection over */
    if (cur && cur.google_sub && cur.google_sub !== who.sub) return to('?owner=taken');
    await KV(env).put(ownerTokenKey, data.refresh_token, { expirationTtl: 365 * 86400 });
    await run(env.DB,
      "INSERT INTO owner_conn (id, email, google_sub, scope, connected_at, revoked_at) VALUES ('default',?,?,?,?,NULL) " +
      "ON CONFLICT(id) DO UPDATE SET email = excluded.email, google_sub = excluded.google_sub, scope = excluded.scope, connected_at = excluded.connected_at, revoked_at = NULL",
      who.email, who.sub, String(data.scope || ''), now());
    return to('?owner=ok');
  }

  /* ---------- original flow, unchanged ---------- */
  if (!data.refresh_token){
    try { console.log('oauth2callback exchange failed', res.status, String((data && data.error) || ''), 'redirect_uri', redirectUri(env, request)); } catch(e){}
    return back('exchange_failed_' + String((data && data.error) || ('http' + res.status)));
  }
  const sid = rand(32);
  await KV(env).put('sess:' + sid, JSON.stringify({ refresh_token: data.refresh_token, at: Date.now() }), { expirationTtl: SESSION_TTL });
  return new Response(null, {
    status: 302,
    headers: { location: (env.APP_ORIGIN || url.origin) + '/?auth=ok', 'set-cookie': sessionCookie(sid, SESSION_TTL), 'cache-control': 'no-store' }
  });
}
