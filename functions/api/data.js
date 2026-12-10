/* GET  /api/data — every record this signed-in user owns (deleted ones included, flagged),
                     so a client can rebuild its library from the server alone.
   POST /api/data — {changes:[{kind,id,rev,deletedAt,data}]} applied per record in a single D1 batch.
                     A change wins only when its rev is at least the stored rev, so an old
                     device cannot quietly overwrite a newer edit; the loser is reported back
                     as a conflict instead of being dropped in silence. */
import { envReady, fail, json } from '../_lib/core.js';
import { currentUser } from '../_lib/user.js';
import { all, now } from '../_lib/db.js';

const KINDS = new Set(['project', 'post', 'carousel', 'client', 'media', 'setting', 'note']);
const MAX_CHANGES = 300;
const MAX_DATA = 200 * 1024;

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  const rows = await all(env.DB,
    'SELECT kind, id, rev, data, updated_at, deleted_at FROM records WHERE user_id = ? ORDER BY updated_at ASC', me.id);
  const records = rows.map(r => {
    let data = null;
    try { data = JSON.parse(r.data || '{}'); } catch (e) { data = {}; }
    return { kind: r.kind, id: r.id, rev: r.rev, updatedAt: r.updated_at, deletedAt: r.deleted_at || 0, data };
  });
  return json({ ok: true, count: records.length, records, serverTime: now() });
}

export async function onRequestPost({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  let body = {};
  try { body = await request.json(); } catch (e) { return fail(400, 'bad_json'); }
  const changes = Array.isArray(body && body.changes) ? body.changes : null;
  if (!changes) return fail(400, 'changes_required');
  if (changes.length > MAX_CHANGES) return fail(413, 'too_many_changes');

  const existingRows = await all(env.DB, 'SELECT kind, id, rev FROM records WHERE user_id = ?', me.id);
  const revMap = new Map();
  for (const r of existingRows){
    revMap.set(r.kind + ':' + r.id, r.rev);
  }

  const ts = now();
  const applied = [], conflicts = [], rejected = [], stmts = [];
  const insStmt = env.DB.prepare('INSERT INTO records (user_id, kind, id, rev, data, created_at, updated_at, deleted_at) VALUES (?,?,?,?,?,?,?,?)');
  const updStmt = env.DB.prepare('UPDATE records SET rev = ?, data = ?, updated_at = ?, deleted_at = ? WHERE user_id = ? AND kind = ? AND id = ?');

  for (const c of changes){
    const kind = String((c && c.kind) || '');
    const id = String((c && c.id) || '');
    if (!KINDS.has(kind) || !id || id.length > 80){ rejected.push({ kind, id, why: 'bad_record' }); continue; }
    const data = (c && typeof c.data === 'object' && c.data) ? c.data : {};
    const json_ = JSON.stringify(data);
    if (json_.length > MAX_DATA){ rejected.push({ kind, id, why: 'too_large' }); continue; }
    const rev = Math.max(1, Math.floor(Number(c && c.rev) || 1));
    const deletedAt = c && c.deletedAt ? Math.floor(Number(c.deletedAt)) || 0 : 0;

    const key = kind + ':' + id;
    const curRev = revMap.get(key);
    /* A row written by a build that stamped rev in milliseconds can never be beaten by a
       client that now sends seconds: 1796775058 < 1796774000000. Every edit and every
       delete of such a row was dropped as a stale conflict, the route still answered ok,
       and the row came back on the next pull. Compare in seconds, and let a deletion win. */
    const secs = (n) => (n > 1e12 ? Math.floor(n / 1000) : n);
    const curSecs = curRev === undefined ? null : secs(curRev);
    if (curRev === undefined){
      stmts.push(insStmt.bind(me.id, kind, id, rev, json_, ts, ts, deletedAt || null));
      revMap.set(key, rev);
      applied.push({ kind, id, rev });
    } else if (deletedAt || secs(rev) >= curSecs){
      const newRev = Math.max(secs(rev), curSecs + 1);
      stmts.push(updStmt.bind(newRev, json_, ts, deletedAt || null, me.id, kind, id));
      revMap.set(key, newRev);
      applied.push({ kind, id, rev: newRev });
    } else {
      conflicts.push({ kind, id, serverRev: curRev, rev });
    }
  }

  if (stmts.length){
    await env.DB.batch(stmts);
  }

  return json({ ok: true, applied: applied.length, conflicts: conflicts.length, rejected: rejected.length, conflictList: conflicts, rejectedList: rejected, serverTime: ts });
}
