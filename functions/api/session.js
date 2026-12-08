/* GET /api/session: hands the app the id of the user session it already holds in its cookie,
   so a page load can rehydrate instead of showing the signed-out gate. Never a token. */
import { envReady, fail, json, KV, cookie } from '../_lib/core.js';
import { USER_COOKIE } from '../_lib/user.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env)) return fail(500, 'not_configured');
  const sid = cookie(request, USER_COOKIE);
  if (!sid) return json({ signedIn: false });
  const row = await KV(env).get('usess:' + sid);
  if (!row) return json({ signedIn: false });
  return json({ signedIn: true, sid });
}
