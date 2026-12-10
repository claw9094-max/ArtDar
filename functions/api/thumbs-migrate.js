/* POST /api/thumbs-migrate — one-off: move each image's KV thumb onto its record id.
   Body: { pairs: [{ id, old }] }. Owner-only. Idempotent: a pair whose target key is
   already present is reported as present and left alone. Nothing is deleted. */
import { envReady, fail, json, KV } from '../_lib/core.js';
import { currentUser } from '../_lib/user.js';

export async function onRequestPost({ request, env }){
  if (!envReady(env)) return fail(500, 'not_configured');
  const me = await currentUser(env, request);
  if (!me) return fail(401, 'sign_in_required');
  let body;
  try { body = await request.json(); } catch (e) { return fail(400, 'bad_json'); }
  const pairs = Array.isArray(body && body.pairs) ? body.pairs.slice(0, 500) : [];
  if (!pairs.length) return fail(400, 'no_pairs');
  const kv = KV(env);
  const out = { rekeyed: 0, present: 0, no_source: 0, failed: 0, rows: [] };
  for (const p of pairs){
    const id = String((p && p.id) || ''), old = String((p && p.old) || '');
    if (!id) { out.failed++; continue; }
    try {
      const tgt = await kv.getWithMetadata('mthumb:' + id, { type: 'arrayBuffer' });
      if (tgt && tgt.value){ out.present++; out.rows.push({ id, state: 'present' }); continue; }
      if (!old || old === id){ out.no_source++; out.rows.push({ id, state: 'no_source' }); continue; }
      const src = await kv.getWithMetadata('mthumb:' + old, { type: 'arrayBuffer' });
      if (!src || !src.value){ out.no_source++; out.rows.push({ id, state: 'no_source' }); continue; }
      await kv.put('mthumb:' + id, src.value, { metadata: (src.metadata && src.metadata.mime) ? src.metadata : { mime: 'image/jpeg' } });
      out.rekeyed++; out.rows.push({ id, state: 'rekeyed', bytes: src.value.byteLength || src.value.length || 0 });
    } catch (e){ out.failed++; out.rows.push({ id, state: 'error', why: String((e && e.message) || e).slice(0, 80) }); }
  }
  return json(out);
}
