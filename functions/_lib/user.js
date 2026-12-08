/* Who is asking, and where the storage lives. Two separate things live here on purpose:
   - a USER session (cookie aruid) proves identity only: openid email, no Drive scope;
   - the OWNER connection (one row in owner_conn + a refresh token in KV) is the storage
     backend. No user session can ever read the owner's token.

   The functions below are the only place that writes either of them, so the callback and
   the local proof harness exercise the same code. */
import { cookie, KV, rand, urls } from './core.js';
import { one, run, uid, now } from './db.js';

export const USER_COOKIE = 'aruid';
export const USER_TTL = 60 * 60 * 24 * 180;
export const ownerTokenKey = 'owner:refresh';
export const OWNER_COOKIE = 'arowner';
export const OWNER_TTL = 60 * 60 * 24 * 30;

export function ownerCookie(sid, maxAge){
  return `${OWNER_COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function userCookie(sid, maxAge){
  return `${USER_COOKIE}=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export async function currentUser(env, request){
  if (!env.DB) return null;
  const sid = cookie(request, USER_COOKIE) || request.headers.get('x-artdar-user') || '';
  if (!sid) return null;
  const raw = await KV(env).get('usess:' + sid);
  if (!raw) return null;
  let s = {};
  try { s = JSON.parse(raw); } catch (e) { return null; }
  if (!s.user_id) return null;
  const row = await one(env.DB, 'SELECT id, email, name, role, status FROM users WHERE id = ?', s.user_id);
  if (!row || row.status !== 'active') return null;
  return row;
}

/* ---------- users ---------- */

/* Creates or refreshes the users row for a Google identity. `created` drives the one
   owner notification, so it is computed here and not by the caller. */
export async function upsertUser(db, who){
  const existing = await one(db, 'SELECT id, name FROM users WHERE google_sub = ?', who.sub);
  if (existing){
    await run(db, 'UPDATE users SET email = ?, name = ?, last_seen_at = ? WHERE id = ?',
      who.email, who.name || existing.name || '', now(), existing.id);
    return { userId: existing.id, created: false };
  }
  const userId = uid('u');
  await run(db, 'INSERT INTO users (id, google_sub, email, name, role, status, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?)',
    userId, who.sub, who.email, who.name || '', 'user', 'active', now(), now());
  return { userId, created: true };
}

export async function createSession(env, userId){
  const sid = rand(32);
  await KV(env).put('usess:' + sid, JSON.stringify({ user_id: userId, at: Date.now() }), { expirationTtl: USER_TTL });
  return sid;
}

/* The owner's own admin session, separate from a user session: it is only issued to the
   Google identity that holds the storage connection, and it is what the owner screen and
   the removal endpoint check. It can never read a user's records. */
export async function createOwnerSession(env, sub){
  const sid = rand(32);
  await KV(env).put('osess:' + sid, JSON.stringify({ sub, at: Date.now() }), { expirationTtl: OWNER_TTL });
  return sid;
}

export async function currentOwner(env, request){
  if (!env.DB) return null;
  const sid = cookie(request, OWNER_COOKIE) || '';
  if (!sid) return null;
  const raw = await KV(env).get('osess:' + sid);
  if (!raw) return null;
  let s = {};
  try { s = JSON.parse(raw); } catch (e) { return null; }
  const o = await ownerRow(env);
  if (!o || !o.google_sub || !s.sub || o.google_sub !== s.sub) return null;
  /* a disconnected storage account has no console. The session may still sit in KV, but the
     connection it administered is gone until the owner comes back with his own Google
     account, so every owner endpoint refuses in the same way instead of one of them
     answering with data or blowing up with a 500 */
  if (o.revoked_at) return null;
  return { sub: s.sub, email: o.email || '' };
}

/* Removing a user: every session they hold is deleted (so the cookie stops working on the
   next request), their records are soft-deleted (deleted_at, never a DELETE), and the row
   is marked revoked. Their Drive files go to trash in the media step — nothing here ever
   deletes anything permanently. */
export async function revokeUser(env, db, userId, actor = 'owner'){
  let deleted = 0, cursor;
  do {
    const page = await KV(env).list({ prefix: 'usess:', cursor });
    for (const k of page.keys){
      const raw = await KV(env).get(k.name);
      let s = {};
      try { s = JSON.parse(raw || '{}'); } catch (e) { s = {}; }
      if (s.user_id === userId){ await KV(env).delete(k.name); deleted++; }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  const at = now();
  let records = 0;
  for (const t of ['projects', 'media', 'posts', 'carousels', 'clients', 'records']){
    try {
      const r = await run(db, `UPDATE ${t} SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL`, at, userId);
      records += (r && r.meta && r.meta.changes) || 0;
    } catch (e) { /* a table that does not exist in this build cannot hold their data */ }
  }
  await run(db, "UPDATE users SET status = 'revoked', revoked_at = ? WHERE id = ?", at, userId);
  await run(db, 'INSERT INTO audit (id, actor_user_id, action, target_user_id, detail, created_at) VALUES (?,?,?,?,?,?)',
    uid('aud'), actor, 'user.revoke', userId, JSON.stringify({ sessionsDeleted: deleted, recordsSoftDeleted: records }), at);
  return { userId, sessionsDeleted: deleted, recordsSoftDeleted: records };
}

/* ---------- owner connection ---------- */

export async function ownerRow(env){
  if (!env.DB) return null;
  return one(env.DB, "SELECT id, email, google_sub, connected_at, revoked_at FROM owner_conn WHERE id = 'default'");
}

/* One storage account only: a second Google account cannot take the connection over, and
   the refresh token is written before the row so a half-finished connect never claims to
   be connected. */
export async function connectOwner(env, who, refreshToken, scope){
  if (!refreshToken) return { ok: false, why: 'no_refresh_token' };
  const cur = await one(env.DB, "SELECT google_sub FROM owner_conn WHERE id = 'default'");
  if (cur && cur.google_sub && cur.google_sub !== who.sub) return { ok: false, why: 'owner_taken' };
  await KV(env).put(ownerTokenKey, refreshToken, { expirationTtl: 365 * 86400 });
  await run(env.DB,
    "INSERT INTO owner_conn (id, email, google_sub, scope, connected_at, revoked_at) VALUES ('default',?,?,?,?,NULL) " +
    "ON CONFLICT(id) DO UPDATE SET email = excluded.email, google_sub = excluded.google_sub, scope = excluded.scope, connected_at = excluded.connected_at, revoked_at = NULL",
    who.email, who.sub, String(scope || ''), now());
  await run(env.DB, 'INSERT INTO audit (id, actor_user_id, action, target_user_id, detail, created_at) VALUES (?,?,?,?,?,?)',
    uid('aud'), 'owner', 'owner.connect', null, JSON.stringify({ email: who.email }), now());
  return { ok: true };
}

export async function disconnectOwner(env, db){
  const token = await KV(env).get(ownerTokenKey);
  let revoked = false;
  if (token){
    try {
      const r = await fetch(urls(env).revoke + '?token=' + encodeURIComponent(token), { method: 'POST' });
      revoked = r.ok;
    } catch (e) { revoked = false; }
  }
  await KV(env).delete(ownerTokenKey);
  await run(db, 'UPDATE owner_conn SET revoked_at = ? WHERE id = \'default\'', now());
  await run(db, 'INSERT INTO audit (id, actor_user_id, action, target_user_id, detail, created_at) VALUES (?,?,?,?,?,?)',
    uid('aud'), 'owner', 'owner.disconnect', null, JSON.stringify({ revokedAtGoogle: revoked }), now());
  return { revokedAtGoogle: revoked };
}
