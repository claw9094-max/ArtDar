/* The storage backend: the owner's own Drive, reached only from here. No browser ever
   holds a Drive token; a user session cannot reach this file's exports without the owner
   refresh token that lives in KV. Every write is additive or reversible: files are created
   inside our own folder, and removal is a trash flag, never a delete. */
import { KV, json, urls } from './core.js';

const apiBase = (env) => env.DRIVE_API_BASE || 'https://www.googleapis.com/drive/v3';
const upBase  = (env) => env.DRIVE_UPLOAD_BASE || 'https://www.googleapis.com/upload/drive/v3';
export const MAX_UPLOAD = 95 * 1024 * 1024;

/* One access token for the whole app, cached in KV until shortly before it expires.
   Two things used to make a burst of requests each mint its own token, and a refresh
   that Google refuses (rate limit, a 5xx, a rotated grant) then reached the client as a
   bare 503. Now: one refresh at a time per isolate, one immediate retry on a transient
   refusal, a classified reason, and a retryable answer instead of a dead end. */
let refreshing = null;

function refreshReason(j, status){
  const e = String((j && j.error) || '');
  if (e === 'invalid_grant') return 'grant_revoked';
  if (e === 'invalid_client' || e === 'unauthorized_client') return 'client_rejected';
  if (e === 'rate_limit_exceeded' || status === 429) return 'rate_limited';
  if (status >= 500) return 'google_down';
  if (status >= 400) return 'refresh_refused';
  return 'refresh_failed';
}

export async function ownerAccessToken(env){
  const cached = await KV(env).get('owner:access');
  if (cached){
    try { const c = JSON.parse(cached); if (c && c.token && c.exp > Date.now() + 60000) return c.token; } catch (e) {}
  }
  if (refreshing) return refreshing;
  refreshing = (async () => { try { return await refreshOwnerToken(env); } finally { refreshing = null; } })();
  return refreshing;
}

async function refreshOwnerToken(env){
  const refresh = await KV(env).get('owner:refresh');
  if (!refresh){
    const e = new Error('token_store_missing'); e.code = 'token_store_missing'; throw e;
  }
  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: refresh, grant_type: 'refresh_token'
  });
  let last = { status: 0, error: '' };
  for (let attempt = 0; attempt < 2; attempt++){
    const r = await fetch(urls(env).token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.access_token){
      const ttl = Math.max(60, (j.expires_in || 3600) - 180);
      try { await KV(env).put('owner:access', JSON.stringify({ token: j.access_token, exp: Date.now() + ttl * 1000 }), { expirationTtl: ttl }); } catch (e) {}
      return j.access_token;
    }
    last = { status: r.status, error: String((j && j.error) || '') };
    const code = refreshReason(j, r.status);
    /* a transient refusal is worth one immediate retry; a revoked grant is not */
    if (code === 'grant_revoked' || code === 'client_rejected') break;
    await new Promise((res) => setTimeout(res, 400));
  }
  const code = refreshReason({ error: last.error }, last.status);
  try { console.error('owner_refresh_failed', code, last.error, last.status); } catch (e) {}
  const e = new Error('owner_' + code); e.code = code; throw e;
}

/* The one answer the client gets when the owner token cannot be minted: retryable,
   with the reason class so the app can say something true instead of a bare 503. */
export function ownerUnavailable(e){
  const code = (e && e.code) || 'refresh_failed';
  const permanent = code === 'token_store_missing' || code === 'grant_revoked' || code === 'client_rejected';
  return json({ error: 'owner_unavailable', retryable: !permanent, reason: code }, 503,
    permanent ? {} : { 'retry-after': '5' });
}

async function call(env, path, init = {}, upload = false){
  let token = await ownerAccessToken(env);
  const go = (t) => fetch((upload ? upBase(env) : apiBase(env)) + path, {
    ...init,
    headers: { ...(init.headers || {}), authorization: 'Bearer ' + t }
  });
  let r = await go(token);
  if (r.status === 401){
    await KV(env).delete('owner:access');
    token = await ownerAccessToken(env);
    r = await go(token);
  }
  return r;
}

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function findFolder(env, name, parent){
  const q = `name = '${esc(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    + (parent ? ` and '${esc(parent)}' in parents` : '');
  const r = await call(env, '/files?pageSize=5&fields=' + encodeURIComponent('files(id,name)') + '&q=' + encodeURIComponent(q));
  if (!r.ok) throw new Error('drive_list_' + r.status);
  const j = await r.json().catch(() => ({}));
  const f = (j.files || [])[0];
  return f ? f.id : '';
}

async function createFolder(env, name, parent){
  const r = await call(env, '/files?fields=' + encodeURIComponent('id,name'), {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(parent ? { name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] } : { name, mimeType: 'application/vnd.google-apps.folder' })
  });
  if (!r.ok) throw new Error('drive_folder_' + r.status);
  const j = await r.json().catch(() => ({}));
  if (!j.id) throw new Error('drive_folder_no_id');
  return j.id;
}

/* ArtDar/ at the top of the owner's Drive, then one opaque folder per user inside it.
   Folder names carry no email address, and we never touch anything outside our own tree. */
export async function ensureRoot(env){
  const cached = await KV(env).get('drive:root');
  if (cached) return cached;
  const name = env.DRIVE_ROOT_NAME || 'ArtDar';
  let id = await findFolder(env, name, null);
  if (!id) id = await createFolder(env, name, null);
  await KV(env).put('drive:root', id);
  return id;
}

export async function ensureUserFolder(env, user){
  const key = 'udir:' + user.id;
  const cached = await KV(env).get(key);
  if (cached) return cached;
  const root = await ensureRoot(env);
  const name = 'u-' + String(user.id).replace(/[^a-zA-Z0-9_-]/g, '');
  let id = await findFolder(env, name, root);
  if (!id) id = await createFolder(env, name, root);
  await KV(env).put(key, id);
  return id;
}

export function safeName(name, fallback){
  const base = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, '').trim();
  return (base || fallback || 'file').slice(0, 120);
}

/* Streamed resumable upload: avoids doubling large files in Worker RAM. */
export async function uploadFile(env, folderId, name, mime, fileOrBytes, sizeOpt){
  const ct = mime || 'application/octet-stream';
  const totalSize = Number(sizeOpt || (fileOrBytes && (fileOrBytes.size ?? fileOrBytes.byteLength)) || 0);
  const initRes = await call(env, '/files?uploadType=resumable&fields=' + encodeURIComponent('id,name,mimeType,size'), {
    method: 'POST',
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': ct,
      ...(totalSize ? { 'x-upload-content-length': String(totalSize) } : {})
    },
    body: JSON.stringify({ name, parents: [folderId], mimeType: ct })
  }, true);
  if (!initRes.ok){
    const ej = await initRes.json().catch(() => ({}));
    throw new Error('drive_init_' + initRes.status + ':' + String((ej && ej.error && ej.error.message) || '').slice(0, 120));
  }
  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) throw new Error('drive_init_no_location');

  const body = (fileOrBytes && typeof fileOrBytes.stream === 'function') ? fileOrBytes.stream() : fileOrBytes;
  const upHeaders = { 'content-type': ct };
  if (totalSize) upHeaders['content-length'] = String(totalSize);

  const r = await fetch(uploadUrl, { method: 'PUT', headers: upHeaders, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error('drive_upload_' + r.status + ':' + String((j && j.error && j.error.message) || '').slice(0, 120));
  return { id: j.id, name: j.name || name, size: Number(j.size || totalSize || 0) };
}

/* Trash, never delete: the file stays recoverable in the owner's Drive. */
export async function trashFile(env, fileId){
  const r = await call(env, '/files/' + encodeURIComponent(fileId) + '?fields=id,trashed', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ trashed: true })
  });
  return { ok: r.ok, status: r.status };
}

export async function trashUserFolder(env, userId){
  const key = 'udir:' + userId;
  const id = await KV(env).get(key);
  if (!id) return { trashed: false, why: 'no_folder' };
  const t = await trashFile(env, id);
  if (t.ok) await KV(env).delete(key);
  return { trashed: t.ok, status: t.status, folderId: id };
}

export async function driveHealth(env){
  try { const t = await ownerAccessToken(env); return { ok: !!t }; }
  catch (e) { return { ok: false, why: String((e && e.message) || e) }; }
}
