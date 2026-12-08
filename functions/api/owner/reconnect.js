/* GET /api/owner/reconnect — bring the storage connection back after a disconnect.

   No setup code: that code is one-time and lives in a URL he may keep, so re-arming it would
   make it a permanent key. The gate here is his own Google account — the callback only
   accepts the identity whose sub already holds the connection, and a different account is
   refused without touching what is stored. */
import { envReady, fail, json, urls, redirectUri, KV, rand, pkce } from '../../_lib/core.js';
import { ownerRow } from '../../_lib/user.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const owner = await ownerRow(env);
  if (!owner || !owner.google_sub) return fail(409, 'no_owner');
  const { verifier, challenge } = await pkce();
  const state = rand(24);
  await KV(env).put('pkce:' + state, JSON.stringify({ verifier, at: Date.now(), kind: 'owner_reconnect' }), { expirationTtl: 600 });
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(env, request),
    response_type: 'code',
    scope: 'openid email https://www.googleapis.com/auth/drive.file',
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  });
  return json({ url: urls(env).auth + '?' + q.toString() });
}
