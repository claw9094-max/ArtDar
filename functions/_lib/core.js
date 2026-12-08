/* shared plumbing for the sign-in proxy: env, JSON, PKCE, cookies, KV keys.
   Nothing here ever puts a refresh token or the client secret in a response. */
export const KV = (env) => env.SESSIONS;
export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

export function fail(status, code){
  /* one shape for every refusal: the app shows a line plus the button, never a stack */
  return json({ error: code }, status);
}

export function envReady(env){
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && KV(env));
}

export const urls = (env) => ({
  auth: env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth',
  token: env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
  revoke: env.GOOGLE_REVOKE_URL || 'https://oauth2.googleapis.com/revoke'
});

export const redirectUri = (env, req) =>
  (env.APP_ORIGIN || new URL(req.url).origin) + '/oauth2callback';

export function rand(n = 32){
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function pkce(){
  const verifier = rand(32) + rand(16);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(digest) };
}

export function cookie(req, name){
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')){
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

export function sessionCookie(sid, maxAge){
  return `arsid=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export const PKCE_TTL = 600;
export const SESSION_TTL = 60 * 60 * 24 * 180;
