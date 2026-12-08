/* POST /api/owner/remove {userId} — take someone's access away. Owner session only.
   Sessions are deleted, records are soft-deleted, the account is marked revoked, and the
   media folder for that account goes to the trash in the owner's Drive. Nothing is deleted
   permanently here, and a Drive failure is reported instead of being swallowed. */
import { envReady, fail, json } from '../../_lib/core.js';
import { currentOwner, revokeUser } from '../../_lib/user.js';
import { trashUserFolder } from '../../_lib/drive.js';
import { run, uid, now } from '../../_lib/db.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentOwner(env, request);
  if (!me) return fail(401, 'owner_only');
  let body = {};
  try { body = await request.json(); } catch (e) { body = {}; }
  const userId = (body && body.userId) || '';
  if (!userId) return fail(400, 'user_id_required');
  const r = await revokeUser(env, env.DB, userId, 'owner:' + (me.email || ''));
  let drive = { trashed: false, why: 'not_attempted' };
  try { drive = await trashUserFolder(env, userId); }
  catch (e) { drive = { trashed: false, why: String((e && e.message) || e).slice(0, 120) }; }
  await run(env.DB, 'INSERT INTO audit (id, actor_user_id, action, target_user_id, detail, created_at) VALUES (?,?,?,?,?,?)',
    uid('aud'), 'owner', 'user.drive_trash', userId, JSON.stringify(drive), now());
  return json({ ok: true, ...r, drive });
}
