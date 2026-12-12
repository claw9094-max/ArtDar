/* POST /api/media — the bytes go into the owner's Drive, the record stays in D1,
   and any compressed thumbnail stays on Cloudflare KV for instant grid loading.
   multipart/form-data: file (required), thumb (optional), label, kind, projectId. */
import { envReady, fail, json, KV } from '../_lib/core.js';
import { currentUser } from '../_lib/user.js';
import { ensureUserFolder, uploadFile, safeName, MAX_UPLOAD, trashFile } from '../_lib/drive.js';
import { run, uid, now } from '../_lib/db.js';

const MAX_THUMB = 512 * 1024;

export async function onRequestPost({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');

  /* Two ways in. The normal one is multipart. The second is the file as the raw body with the
     fields in the query string: some iPhone uploads arrived as a multipart body the runtime
     could not parse, and the phone retries that way instead of giving up. */
  let form;
  const ctype = String(request.headers.get('content-type') || '');
  if (/^multipart\//i.test(ctype)){
    try { form = await request.formData(); } catch (e) { return fail(400, 'not_multipart'); }
  } else {
    const q = new URL(request.url).searchParams;
    let buf;
    try { buf = await request.arrayBuffer(); } catch (e) { return fail(400, 'bad_body'); }
    const raw = new File([buf], q.get('name') || 'file', { type: ctype.split(';')[0].trim() || 'application/octet-stream' });
    const fields = { file: raw, id: q.get('id') || '', label: q.get('label') || '', kind: q.get('kind') || '', projectId: q.get('projectId') || '' };
    form = { get: (k) => (k in fields ? fields[k] : null) };
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') return fail(400, 'file_required');
  const size = Number(file.size || 0);
  if (!size) return fail(400, 'empty_file');
  if (size > MAX_UPLOAD) return fail(413, 'too_large');

  const label = String(form.get('label') || file.name || 'ملف').slice(0, 200);
  const kind = String(form.get('kind') || 'file').slice(0, 40);
  const projectId = String(form.get('projectId') || '').slice(0, 80) || null;
  const mime = file.type || 'application/octet-stream';
  const thumb = form.get('thumb');

  let folderId, up;
  try {
    folderId = await ensureUserFolder(env, me);
    up = await uploadFile(env, folderId, safeName(file.name, 'file'), mime, file, size);
  } catch (e){
    const why = String((e && e.message) || e);
    await run(env.DB, 'INSERT INTO alerts (id,user_id,kind,to_email,subject,body,status,error,created_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uid('alert'), me.id, 'media_upload', '', 'فشل رفع ملف', JSON.stringify({ label, mime, size }), 'failed', why.slice(0, 200), now(), null);
    return fail(502, why.startsWith('no_owner_token') ? 'storage_not_connected' : 'storage_failed');
  }

  /* ONE id per image. The client sends the record id it already made; that id becomes the
     D1 row id, the KV thumb key (below) and the device cache key. A client that sends
     nothing or a bad id still gets a server id, so the endpoint never depends on it. */
  const asked = String(form.get('id') || '').trim();
  let id = /^[A-Za-z0-9_-]{6,80}$/.test(asked) ? asked : uid('m');
  try {
    await run(env.DB,
      'INSERT INTO media (id, user_id, project_id, kind, label, mime, size, drive_file_id, drive_folder_id, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id, me.id, projectId, kind, label, mime, up.size || size, up.id, folderId, 1, now(), now());
  } catch (e0){
    let inserted = false;
    if (id !== asked){
      /* nothing more to try */
    } else {
      /* the client's id was already taken: fall back to a server id rather than fail the upload */
      try {
        const alt = uid('m');
        await run(env.DB,
          'INSERT INTO media (id, user_id, project_id, kind, label, mime, size, drive_file_id, drive_folder_id, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          alt, me.id, projectId, kind, label, mime, up.size || size, up.id, folderId, 1, now(), now());
        id = alt; inserted = true;
      } catch (e1) {}
    }
    if (inserted) return finishThumb();
    const why = String((e0 && e0.message) || e0);
    let undone = 'not_needed';
    try { const t = await trashFile(env, up.id); undone = t.ok ? 'trashed' : ('trash_failed_' + t.status); }
    catch (e2){ undone = 'trash_failed'; }
    try {
      await run(env.DB, 'INSERT INTO alerts (id,user_id,kind,to_email,subject,body,status,error,created_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        uid('alert'), me.id, 'media_record', '', 'فشل تسجيل ملف', JSON.stringify({ label, mime, size, driveFile: up.id, undo: undone }), 'failed', ('record_failed:' + why).slice(0, 200), now(), null);
    } catch (e3){}
    return fail(500, 'record_failed');
  }

  return finishThumb();

  async function finishThumb(){
    if (thumb && typeof thumb !== 'string' && thumb.size > 0 && thumb.size <= MAX_THUMB){
      try {
        await KV(env).put('mthumb:' + id, await thumb.arrayBuffer(), {
          metadata: { mime: thumb.type || 'image/jpeg', uid: me.id }
        });
      } catch (e) {}
    }
    return json({ ok: true, media: { id, kind, label, mime, size: up.size || size, projectId, rev: 1, createdAt: now() } });
  }
}
