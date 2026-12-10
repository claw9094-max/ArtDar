/* POST /api/media/orphans — trash whatever is left in the caller's own Drive folder once the
   caller has no live media rows left.
   Files whose records are gone used to sit in Drive for ever: DELETE /api/media/:id needs a
   row to find the Drive id, so a record with no row can never reach its own file.
   Only ever touches the caller's own folder, and refuses while any media row is live, so it
   cannot take a file an existing record still needs. */
import { envReady, fail, json, KV } from '../../_lib/core.js';
import { currentUser } from '../../_lib/user.js';
import { ownerAccessToken, ownerUnavailable } from '../../_lib/drive.js';
import { all } from '../../_lib/db.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  const live = await all(env.DB, 'SELECT id FROM media WHERE user_id = ? AND deleted_at IS NULL', me.id);
  if (live.length) return json({ ok: false, error: 'live_media_present', live: live.length }, 409);
  const folderId = await KV(env).get('udir:' + me.id);
  if (!folderId) return json({ ok: true, files: 0, bytes: 0, why: 'no_folder' });
  let token;
  try { token = await ownerAccessToken(env); } catch (e) { return ownerUnavailable(e); }
  const q = encodeURIComponent("'" + folderId + "' in parents and trashed = false");
  let listed;
  try {
    listed = await fetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name,size)&pageSize=1000',
      { headers: { authorization: 'Bearer ' + token } });
  } catch (e) { return fail(502, 'drive_unreachable'); }
  if (!listed.ok) return fail(502, 'drive_' + listed.status);
  const body = await listed.json();
  const files = body.files || [];
  const bytes = files.reduce((n, f) => n + (Number(f.size) || 0), 0);
  /* the folder goes to the trash, so its children follow it and stay restorable for 30 days */
  let trashed;
  try {
    trashed = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(folderId), {
      method: 'PATCH',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ trashed: true })
    });
  } catch (e) { return fail(502, 'drive_unreachable'); }
  if (!trashed.ok) return fail(502, 'trash_' + trashed.status);
  try { await KV(env).delete('udir:' + me.id); } catch (e) {}
  return json({ ok: true, files: files.length, bytes, folderId });
}
