/* GET /api/start: begin the authorization-code + PKCE flow.
   The verifier and state live in KV, never in the browser. */
import { envReady, fail, json, pkce, rand, urls, redirectUri, KV, PKCE_TTL } from '../_lib/core.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env)) return fail(500, 'not_configured');
  const { verifier, challenge } = await pkce();
  const state = rand(24);
  await KV(env).put('pkce:' + state, JSON.stringify({ verifier, at: Date.now() }), { expirationTtl: PKCE_TTL });
  const u = new URL(urls(env).auth);
  u.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
  u.searchParams.set('redirect_uri', redirectUri(env, request));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', env.GOOGLE_SCOPE || 'https://www.googleapis.com/auth/drive.file');
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent');
  u.searchParams.set('include_granted_scopes', 'true');
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', state);
  return json({ url: u.toString() });
}
