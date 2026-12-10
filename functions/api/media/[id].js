/* GET    /api/media/:id — full bytes from owner's Drive, or ?thumb=1 served from Cloudflare KV
                            (warming KV from Drive thumbnailLink once for older files).
   DELETE /api/media/:id — soft-deleted in D1 and trashed in Drive + KV thumb cleared. */
import { envReady, fail, json, KV, rand } from '../../_lib/core.js';
import { currentUser } from '../../_lib/user.js';
import { trashFile, ownerAccessToken, ownerUnavailable } from '../../_lib/drive.js';
import { one, run, now } from '../../_lib/db.js';
import { foreignId, ownsDriveFile } from '../../_lib/owns.js';

export async function onRequestGet({ request, env, params }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const id = String((params && params.id) || '');
  if (!id) return fail(400, 'id_required');
  const sp = new URL(request.url).searchParams;

  /* A ticket is a short-lived URL another app can open. The system PDF reader fetches the
     URL itself and carries none of our cookies, so a plain /api/media/<id> would answer 401
     to the very app he is handing the file to. The ticket names one record, one user and one
     expiry, and it is the only way in without a session. */
  let uid = '';
  const ticket = sp.get('t');
  if (ticket){
    let rec = null;
    try { const raw = await KV(env).get('mticket:' + ticket); if (raw) rec = JSON.parse(raw); } catch (e) {}
    if (!rec || rec.id !== id || !(Number(rec.exp) > Date.now())) return fail(403, 'ticket_invalid');
    uid = String(rec.uid || '');
    if (!uid) return fail(403, 'ticket_invalid');
  } else {
    const me = await currentUser(env, request);
    if (!me) return fail(401, 'sign_in_required');
    uid = me.id;
    /* ?sign=1 mints the ticket the hand-off uses. Ten minutes is enough to open the file. */
    if (sp.get('sign') === '1'){
      if (!/^m-[a-z0-9]+$/i.test(id)) return fail(400, 'bad_id');
      const own = await one(env.DB, 'SELECT id FROM media WHERE id = ? AND user_id = ? AND deleted_at IS NULL', id, uid);
      if (!own) return fail(404, 'not_found');
      const tk = rand(16);
      const exp = Date.now() + 10 * 60 * 1000;
      try { await KV(env).put('mticket:' + tk, JSON.stringify({ id, uid, exp }), { expirationTtl: 900 }); }
      catch (e) { return fail(503, 'ticket_failed'); }
      return json({ ok:true, url: '/api/media/' + encodeURIComponent(id) + '?t=' + tk, exp }, 200);
    }
  }

  /* served before any D1 lookup on purpose: a thumb in KV needs no row, and a row that is
     missing or filed under another user id was 404ing thumbnails we already hold. */
  if (new URL(request.url).searchParams.get('thumb') === '1'){
    const tKey = 'mthumb:' + id;
    try {
      const hit = await KV(env).getWithMetadata(tKey, { type: 'arrayBuffer' });
      /* one KV namespace holds every account's thumbs: an id that belongs to someone else is
         answered exactly like a missing one */
      if (hit && hit.value && await foreignId(env, id, uid, hit.metadata)) return fail(404, 'not_found');
      if (hit && hit.value){
        return new Response(hit.value, {
          status: 200,
          headers: {
            'content-type': (hit.metadata && hit.metadata.mime) || 'image/jpeg',
            'cache-control': 'private, max-age=31536000, immutable'
          }
        });
      }
    } catch (e) {}
  }

  const isServerId = /^m-[a-z0-9]+$/i.test(id);
  let row = null;
  if (isServerId){
    row = await one(env.DB, 'SELECT drive_file_id, mime, deleted_at FROM media WHERE id = ? AND user_id = ?', id, uid);
    if (!row || row.deleted_at) return fail(404, 'not_found');
    if (!row.drive_file_id) return fail(404, 'no_file');
  } else if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)){
    return fail(400, 'bad_id');
  } else if (!(await ownsDriveFile(env, id, uid))){
    /* a raw Google file id is read with the owner token, which reaches every account's
       files: only a file one of the caller's own records points at is served */
    return fail(404, 'not_found');
  }
  const fileId = row ? row.drive_file_id : id;
  const wantThumb = new URL(request.url).searchParams.get('thumb') === '1';

  /* ?probe=1 - what the stored file actually is, measured once and kept in KV.
     One Drive metadata call answers both questions (size in bytes, pixel size), so a picture
     uploaded before provenance existed can be judged from the file itself instead of being
     put to its owner as a question. No bytes are downloaded unless the metadata has no
     dimensions, and then only the head of the file. */
  if (sp.get('probe') === '1'){
    if (ticket) return fail(403, 'ticket_no_probe');
    if (!row || !row.drive_file_id) return json({ ok:false, error:'no_record' }, 200);
    const pKey = 'mprobe:' + id;
    try {
      const hit = await KV(env).get(pKey);
      if (hit){ const j = JSON.parse(hit); j.cached = true; return json(j, 200); }
    } catch (e) {}
    let tk;
    try { tk = await ownerAccessToken(env); } catch (e) { return json({ ok:false, error:'owner_unavailable', retryable:true, reason:(e && e.code) || 'refresh_failed' }, 200); }
    const out = await probeDriveFile(tk, row.drive_file_id);
    if (out && out.ok){
      try { await KV(env).put(pKey, JSON.stringify(out), { expirationTtl: 60 * 60 * 24 * 30 }); } catch (e) {}
    }
    return json(out, 200);
  }


  let token;
  try { token = await ownerAccessToken(env); } catch (e) { return ownerUnavailable(e); }

  if (wantThumb){
    try {
      const metaRes = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?fields=thumbnailLink,mimeType',
        { headers: { authorization: 'Bearer ' + token } });
      if (metaRes.ok){
        const meta = await metaRes.json().catch(() => ({}));
        if (meta && meta.thumbnailLink){
          const tUrl = String(meta.thumbnailLink).replace(/=s\d+$/, '=s480');
          const tRes = await fetch(tUrl, { headers: { authorization: 'Bearer ' + token } });
          if (tRes.ok){
            const buf = await tRes.arrayBuffer();
            const tMime = tRes.headers.get('content-type') || 'image/jpeg';
            if (buf.byteLength > 0 && buf.byteLength <= 512 * 1024){
              try { await KV(env).put('mthumb:' + id, buf, { metadata: { mime: tMime, uid } }); } catch (e) {}
            }
            return new Response(buf, {
              status: 200,
              headers: { 'content-type': tMime, 'cache-control': 'private, max-age=31536000, immutable' }
            });
          }
        }
      }
    } catch (e) {}
  }

  /* A video is watched, not downloaded: the browser asks for byte ranges to start playing
     and to seek inside the file. Passing that range through to Drive and answering 206 with
     the range headers is what makes <video> work on a phone; a plain 200 with the whole body
     only plays after the file has arrived in full. */
  const range = request.headers.get('range');
  const upHeaders = { authorization: 'Bearer ' + token };
  if (range) upHeaders.range = range;
  let up;
  try {
    up = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media',
      { headers: upHeaders });
  } catch (e) { return fail(502, 'drive_unreachable'); }
  if (!up.ok && up.status !== 206) return fail(502, 'drive_' + up.status);
  const headers = new Headers();
  headers.set('content-type', (row && row.mime) || up.headers.get('content-type') || 'application/octet-stream');
  headers.set('cache-control', 'private, max-age=3600');
  headers.set('accept-ranges', 'bytes');
  const len = up.headers.get('content-length');
  if (len) headers.set('content-length', len);
  const cr = up.headers.get('content-range');
  if (cr) headers.set('content-range', cr);
  return new Response(up.body, { status: up.status === 206 ? 206 : 200, headers });
}

export async function onRequestDelete({ request, env, params }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  const id = String((params && params.id) || '');
  if (!id) return fail(400, 'id_required');
  /* the thumb is cleared before the row lookup on purpose: an id with no row under this
     account used to return 404 straight away and leave its KV thumb behind for good.
     It is still never someone else's: an id another account holds is left alone. */
  try {
    const t = await KV(env).getWithMetadata('mthumb:' + id, { type: 'arrayBuffer' });
    if (t && t.value && !(await foreignId(env, id, me.id, t.metadata))) await KV(env).delete('mthumb:' + id);
  } catch (e) {}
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

/* ---------- measuring a stored file without downloading it ---------- */
async function probeDriveFile(token, fileId){
  const fields = 'size,mimeType,imageMediaMetadata(width,height),videoMediaMetadata(width,height)';
  let j = {};
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?fields=' + encodeURIComponent(fields),
      { headers: { authorization: 'Bearer ' + token } });
    if (!r.ok) return { ok:false, error:'drive_' + r.status };
    j = await r.json().catch(() => ({}));
  } catch (e) { return { ok:false, error:'drive_unreachable' }; }
  const bytes = Number(j.size || 0);
  const mime = String(j.mimeType || '');
  const im = j.imageMediaMetadata || {}, vm = j.videoMediaMetadata || {};
  let w = Number(im.width || vm.width || 0), h = Number(im.height || vm.height || 0);
  let how = (w && h) ? 'meta' : '';
  if ((!w || !h) && bytes && bytes <= 8 * 1024 * 1024){
    const d = await probeByHeader(token, fileId);
    if (d){ w = d[0]; h = d[1]; how = 'header'; }
  }
  return { ok:true, bytes, mime, px: (w && h) ? [w, h] : null, how: how || 'none', at: Date.now() };
}

/* the head of the file carries its pixel size in every format a plan or a render arrives in */
async function probeByHeader(token, fileId){
  let b;
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media',
      { headers: { authorization: 'Bearer ' + token, range: 'bytes=0-65535' } });
    if (!r.ok && r.status !== 206) return null;
    b = new Uint8Array(await r.arrayBuffer());
  } catch (e) { return null; }
  return imageSize(b);
}

function imageSize(b){
  const be16 = (i) => (b[i] << 8) | b[i + 1];
  const be32 = (i) => (((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return [be32(16), be32(20)];
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return [b[6] | (b[7] << 8), b[8] | (b[9] << 8)];
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45){
    const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (kind === 'VP8X') return [1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))];
    if (kind === 'VP8 ') return [be16(26) & 0x3fff, be16(28) & 0x3fff];
    if (kind === 'VP8L'){ const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8){
    let i = 2;
    while (i + 9 < b.length){
      if (b[i] !== 0xff){ i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)){ i += 2; continue; }
      const len = be16(i + 2);
      if (len < 2) return null;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [be16(i + 7), be16(i + 5)];
      i += 2 + len;
    }
  }
  return null;
}
