/* GET /api/owner/start — connect the OWNER's own Google account as the app's storage
   backend. This is the only flow that asks for drive.file, and it is meant to be run once,
   by the owner, from the owner screen. access_type=offline + prompt=consent is what makes
   Google return a refresh token we can keep server-side. */
import { envReady, fail, json, pkce, rand, urls, redirectUri, KV, PKCE_TTL } from '../../_lib/core.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const { verifier, challenge } = await pkce();
  const state = rand(24);
  await KV(env).put('pkce:' + state, JSON.stringify({ verifier, kind: 'owner', at: Date.now() }), { expirationTtl: PKCE_TTL });
  const u = new URL(urls(env).auth);
  u.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
  u.searchParams.set('redirect_uri', redirectUri(env, request));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid email https://www.googleapis.com/auth/drive.file');
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent');
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', state);
  return json({ url: u.toString(), scope: 'openid email drive.file' });
}
