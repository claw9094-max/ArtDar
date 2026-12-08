/* GET /oauth2callback: Google sends the code here for all three flows. State and verifier
   are checked before anything is exchanged; tokens never leave the server.

   The flow is chosen by the `kind` saved with the state, never by anything in the query:
   - kind 'user'  : identity sign-in (openid email). Creates a USER session cookie.
   - kind 'owner' : the owner's storage connection. Stores the refresh token in KV.
   - no kind      : the original app sign-in, unchanged. */
import { envReady, fail, urls, redirectUri, KV, cookie, rand, sessionCookie, SESSION_TTL } from './_lib/core.js';
import { one, run, uid, now } from './_lib/db.js';
import { userCookie, USER_TTL, upsertUser, createSession, connectOwner, createOwnerSession, ownerCookie, OWNER_TTL, ownerRow } from './_lib/user.js';
import { notifyOwner } from './_lib/alert.js';
import { markSetupUsed } from './_lib/setup.js';

async function identity(accessToken, env){
  try {
    const r = await fetch(env.GOOGLE_USERINFO_URL || 'https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: 'Bearer ' + accessToken } });
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || !j.sub) return null;
    return { sub: j.sub, email: j.email || '', name: j.name || '', verified: j.email_verified === true };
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
    const who = await identity(data.access_token, env);
    if (!who || !who.email) return back('user_no_identity');
    const { userId, created } = await upsertUser(env.DB, who);
    const sid = await createSession(env, userId);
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
    const who = await identity(data.access_token, env);
    if (!who || !who.email) return back('owner_no_identity');
    if (!who.verified) return to('?owner=email_unverified');
    const r = await connectOwner(env, who, data.refresh_token, data.scope);
    if (!r.ok) return to('?owner=' + r.why);
    /* the setup code is spent the moment an owner exists: nothing can reopen this path */
    await markSetupUsed(env);
    /* the identity that just proved it holds the storage account also gets the owner
       admin session, so the removal actions are not open to whoever finds this URL */
    const osid = await createOwnerSession(env, who.sub);
    return new Response(null, {
      status: 302,
      headers: { location: origin + '/owner?owner=ok', 'set-cookie': ownerCookie(osid, OWNER_TTL), 'cache-control': 'no-store' }
    });
  }

  if (kind === 'owner_reconnect'){
    if (!env.DB) return back('no_db');
    const owner = await ownerRow(env);
    if (!owner || !owner.google_sub) return to('?owner=no_owner');
    const who = await identity(data.access_token, env);
    if (!who || !who.email) return to('?owner=owner_no_identity');
    if (!who.verified) return to('?owner=email_unverified');
    /* the only thing that reopens the connection is the same Google account that held it:
       anything else is refused and the stored connection is left exactly as it was */
    if (who.sub !== owner.google_sub) return to('?owner=not_owner');
    const r = await connectOwner(env, who, data.refresh_token, data.scope);
    if (!r.ok) return to('?owner=' + r.why);
    const osid = await createOwnerSession(env, who.sub);
    return new Response(null, {
      status: 302,
      headers: { location: origin + '/owner?owner=reconnected', 'set-cookie': ownerCookie(osid, OWNER_TTL), 'cache-control': 'no-store' }
    });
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
