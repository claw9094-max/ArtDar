/* GET    /api/media/:id — the bytes, streamed from the owner's Drive. The browser never sees a
                            Drive token; it asks this Worker and gets the file back.
   DELETE /api/media/:id — the record is soft-deleted and the Drive file goes to the trash.
                            Nothing is ever deleted permanently, and a file that fails to trash
                            keeps its record so the two never disagree. */
import { envReady, fail, json } from '../../_lib/core.js';
import { currentUser } from '../../_lib/user.js';
import { trashFile, ownerAccessToken } from '../../_lib/drive.js';
import { one, run, now } from '../../_lib/db.js';

export async function onRequestGet({ request, env, params }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  const id = String((params && params.id) || '');
  if (!id) return fail(400, 'id_required');
  /* Two shapes of id reach this route. m-... is a record of ours and its Drive file id lives in
     D1. Anything else is a Google file id left by the old browser-Drive path: there is no row
     for it, so it is streamed straight from the owner's Drive. One route, both shapes, so a
     project of his paints whichever shape its records are in and no browser ever needs a
     Google token. */
  const isServerId = /^m-[a-z0-9]+$/i.test(id);
  let row = null;
  if (isServerId){
    row = await one(env.DB, 'SELECT drive_file_id, mime, deleted_at FROM media WHERE id = ? AND user_id = ?', id, me.id);
    if (!row || row.deleted_at) return fail(404, 'not_found');
    if (!row.drive_file_id) return fail(404, 'no_file');
  } else if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)){
    return fail(400, 'bad_id');
  }
  const fileId = row ? row.drive_file_id : id;
  let token;
  try { token = await ownerAccessToken(env); } catch (e) { return fail(503, 'owner_unavailable'); }
  let up;
  try {
    up = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media',
      { headers: { authorization: 'Bearer ' + token } });
  } catch (e) { return fail(502, 'drive_unreachable'); }
  if (!up.ok) return fail(502, 'drive_' + up.status);
  const headers = new Headers();
  headers.set('content-type', (row && row.mime) || up.headers.get('content-type') || 'application/octet-stream');
  headers.set('cache-control', 'private, max-age=3600');
  const len = up.headers.get('content-length');
  if (len) headers.set('content-length', len);
  return new Response(up.body, { status: 200, headers });
}

export async function onRequestDelete({ request, env, params }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  const id = String((params && params.id) || '');
  if (!id) return fail(400, 'id_required');
  const row = await one(env.DB, 'SELECT id, drive_file_id FROM media WHERE id = ? AND user_id = ?', id, me.id);
  if (!row) return fail(404, 'not_found');
  let trashed = false, why = '';
  if (row.drive_file_id){
    try { const t = await trashFile(env, row.drive_file_id); trashed = t.ok; if (!t.ok) why = 'drive_' + t.status; }
    catch (e){ why = String((e && e.message) || e).slice(0, 120); }
  } else { trashed = true; }
  if (!trashed) return json({ ok: false, error: 'trash_failed', why }, 502);
  await run(env.DB, 'UPDATE media SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?', now(), now(), id, me.id);
  return json({ ok: true, id, trashed: true });
}
