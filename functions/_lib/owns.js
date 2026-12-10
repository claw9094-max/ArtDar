/* Who a media id belongs to. Every account's pictures sit in the same owner Drive and the
   same KV namespace, so an id alone must never be enough to read, overwrite or delete
   someone else's file or thumbnail. These checks are the one place that decides it.

   - mediaOwner: the user a record id is filed under (D1 media row, else a records row of
     kind 'media'), or '' when no account claims it.
   - foreignId: true only when the id provably belongs to ANOTHER account. Old thumbs whose
     row went missing still load for the account that holds them, as before.
   - ownsDriveFile: a raw Google file id is served only when one of the caller's own rows
     or records points at it. */
import { one } from './db.js';

export async function mediaOwner(env, id){
  const m = await one(env.DB, 'SELECT user_id FROM media WHERE id = ?', id);
  if (m && m.user_id) return String(m.user_id);
  const r = await one(env.DB, "SELECT user_id FROM records WHERE kind = 'media' AND id = ? LIMIT 1", id);
  return (r && r.user_id) ? String(r.user_id) : '';
}

export async function foreignId(env, id, uid, meta){
  if (meta && meta.uid) return String(meta.uid) !== String(uid);
  const owner = await mediaOwner(env, id);
  return !!owner && owner !== String(uid);
}

const likeSafe = (s) => String(s).replace(/[\\%_]/g, (c) => '\\' + c);

export async function ownsDriveFile(env, fileId, uid){
  const m = await one(env.DB, 'SELECT user_id FROM media WHERE drive_file_id = ? LIMIT 1', fileId);
  if (m && m.user_id) return String(m.user_id) === String(uid);
  const r = await one(env.DB,
    "SELECT 1 AS ok FROM records WHERE user_id = ? AND data LIKE ? ESCAPE '\\' LIMIT 1",
    uid, '%"' + likeSafe(fileId) + '"%');
  return !!r;
}
