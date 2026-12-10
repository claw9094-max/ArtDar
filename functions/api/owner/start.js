/* GET /api/owner/start?code=… — begins the owner's storage connection.
   Refused unless the one-time setup code matches, and refused for everyone once an owner
   exists. A public URL must not be enough to take the storage over. */
import { envReady, fail, json, urls, redirectUri, KV, rand, pkce } from '../../_lib/core.js';
import { ownerRow } from '../../_lib/user.js';
import { setupRefusal } from '../../_lib/setup.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env)) return fail(500, 'not_configured');
  const url = new URL(request.url);
  const code = url.searchParams.get('code') || '';
  const owner = env.DB ? await ownerRow(env) : null;
  const refusal = await setupRefusal(env, code, owner);
  if (refusal) return fail(403, refusal);

  const { verifier, challenge } = await pkce();
  const state = rand(24);
  await KV(env).put('pkce:' + state, JSON.stringify({ verifier, at: Date.now(), kind: 'owner' }), { expirationTtl: 600 });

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
