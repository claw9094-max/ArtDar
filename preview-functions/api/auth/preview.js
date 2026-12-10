/* PREVIEW ONLY — POST /api/auth/preview. Mints a USER session for one fixed test account so a
   tester can walk the gate without a Google account. It answers 404 on any host that is not a
   preview hostname, so it does nothing on artdar.pages.dev even if it were somehow deployed
   there. This file is copied into the preview tree by hand and is absent from the production
   deploy tree; the deploy check asserts that. */
import { envReady, fail, json, rand, KV } from '../../_lib/core.js';
import { USER_TTL, userCookie } from '../../_lib/user.js';
import { one, run, now } from '../../_lib/db.js';

const TEST_USER = { id: 'preview-user-0001', sub: 'preview-sub-0001', email: 'preview@artdar.invalid', name: 'مستخدم تجربة' };

function onPreviewHost(request){
  const host = new URL(request.url).hostname;
  return host.endsWith('.artdar.pages.dev') && host !== 'artdar.pages.dev';
}

export async function onRequestPost({ request, env }){
  if (!onPreviewHost(request)) return fail(404, 'not_found');
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const row = await one(env.DB, 'SELECT id, status FROM users WHERE id = ?', TEST_USER.id);
  if (!row){
    await run(env.DB,
      'INSERT INTO users (id, google_sub, email, name, role, status, created_at, last_seen_at) VALUES (?,?,?,?,?,?,?,?)',
      TEST_USER.id, TEST_USER.sub, TEST_USER.email, TEST_USER.name, 'user', 'active', now(), now());
  } else if (row.status !== 'active'){
    await run(env.DB, "UPDATE users SET status = 'active' WHERE id = ?", TEST_USER.id);
  }
  const sid = rand(24);
  await KV(env).put('usess:' + sid, JSON.stringify({ user_id: TEST_USER.id, at: Date.now() }), { expirationTtl: USER_TTL });
  return json({ signedIn: true, sid, user: { id: TEST_USER.id, email: TEST_USER.email } }, 200, { 'set-cookie': userCookie(sid, USER_TTL) });
}
