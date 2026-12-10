/* Who is asking. Two separate things live here on purpose:
   - a USER session (cookie aruid) proves identity only: openid email, no Drive scope;
   - the OWNER connection (one row in owner_conn + a refresh token in KV) is the storage
     backend. No user session can ever read the owner's token. */
import { cookie } from './core.js';
import { one } from './db.js';

export const USER_COOKIE = 'aruid';
export const USER_TTL = 60 * 60 * 24 * 180;

export function userCookie(sid, maxAge){
  return `${USER_COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function currentUser(env, request){
  if (!env.DB) return null;
  const sid = cookie(request, USER_COOKIE) || request.headers.get('x-artdar-user') || '';
  if (!sid) return null;
  const raw = await env.SESSIONS.get('usess:' + sid);
  if (!raw) return null;
  let s = {};
  try { s = JSON.parse(raw); } catch (e) { return null; }
  if (!s.user_id) return null;
  const row = await one(env.DB, 'SELECT id, email, name, role, status FROM users WHERE id = ?', s.user_id);
  if (!row || row.status !== 'active') return null;
  return row;
}

export async function ownerRow(env){
  if (!env.DB) return null;
  return one(env.DB, "SELECT id, email, google_sub, connected_at, revoked_at FROM owner_conn WHERE id = 'default'");
}

export const ownerTokenKey = 'owner:refresh';
