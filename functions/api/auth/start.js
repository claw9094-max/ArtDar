/* GET /api/auth/start — sign in a USER. Identity only: openid email. No Drive scope is
   requested, so nobody who signs in ever grants access to their own Drive.
   The PKCE verifier and the flow kind live in KV, never in the browser. */
import { envReady, fail, json, pkce, rand, urls, redirectUri, KV, PKCE_TTL } from '../../_lib/core.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const { verifier, challenge } = await pkce();
  const state = rand(24);
  await KV(env).put('pkce:' + state, JSON.stringify({ verifier, kind: 'user', at: Date.now() }), { expirationTtl: PKCE_TTL });
  const u = new URL(urls(env).auth);
  u.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
  u.searchParams.set('redirect_uri', redirectUri(env, request));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid email');
  u.searchParams.set('prompt', 'select_account');
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', state);
  return json({ url: u.toString(), scope: 'openid email' });
}
