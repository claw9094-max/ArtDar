/* POST /api/media — the bytes go into the owner's Drive, the record stays in D1.
   multipart/form-data: file (required), label, kind, projectId.
   The browser never sees a Drive token and never talks to Google. */
import { envReady, fail, json } from '../_lib/core.js';
import { currentUser } from '../_lib/user.js';
import { ensureUserFolder, uploadFile, safeName, MAX_UPLOAD, trashFile } from '../_lib/drive.js';
import { one, run, uid, now } from '../_lib/db.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');

  let form;
  try { form = await request.formData(); } catch (e) { return fail(400, 'not_multipart'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return fail(400, 'file_required');
  const bytes = await file.arrayBuffer();
  if (!bytes.byteLength) return fail(400, 'empty_file');
  if (bytes.byteLength > MAX_UPLOAD) return fail(413, 'too_large');

  const label = String(form.get('label') || file.name || 'ملف').slice(0, 200);
  const kind = String(form.get('kind') || 'file').slice(0, 40);
  const projectId = String(form.get('projectId') || '').slice(0, 80) || null;
  const mime = file.type || 'application/octet-stream';

  let folderId, up;
  try {
    folderId = await ensureUserFolder(env, me);
    up = await uploadFile(env, folderId, safeName(file.name, 'file'), mime, bytes);
  } catch (e){
    const why = String((e && e.message) || e);
    /* the failure is recorded where the owner screen can see it, and the user gets a code */
    await run(env.DB, 'INSERT INTO alerts (id,user_id,kind,to_email,subject,body,status,error,created_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uid('alert'), me.id, 'media_upload', '', 'فشل رفع ملف', JSON.stringify({ label, mime, size: bytes.byteLength }), 'failed', why.slice(0, 200), now(), null);
    return fail(502, why.startsWith('no_owner_token') ? 'storage_not_connected' : 'storage_failed');
  }

  const id = uid('m');
  /* the row and the file land together or not at all: if the record cannot be written, the
     file that was just uploaded is moved to the trash (never deleted) instead of being left
     in his Drive with nothing pointing at it */
  try {
    await run(env.DB,
      'INSERT INTO media (id, user_id, project_id, kind, label, mime, size, drive_file_id, drive_folder_id, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id, me.id, projectId, kind, label, mime, up.size || bytes.byteLength, up.id, folderId, 1, now(), now());
  } catch (e){
    const why = String((e && e.message) || e);
    let undone = 'not_needed';
    try { const t = await trashFile(env, up.id); undone = t.ok ? 'trashed' : ('trash_failed_' + t.status); }
    catch (e2){ undone = 'trash_failed'; }
    try {
      await run(env.DB, 'INSERT INTO alerts (id,user_id,kind,to_email,subject,body,status,error,created_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        uid('alert'), me.id, 'media_record', '', 'فشل تسجيل ملف', JSON.stringify({ label, mime, size: bytes.byteLength, driveFile: up.id, undo: undone }), 'failed', ('record_failed:' + why).slice(0, 200), now(), null);
    } catch (e3){}
    return fail(500, 'record_failed');
  }
  return json({ ok: true, media: { id, kind, label, mime, size: up.size || bytes.byteLength, projectId, rev: 1, createdAt: now() } });
}
