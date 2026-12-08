/* GET /api/auth/me — who the current USER session belongs to, and the session id the client
   stores so it can rehydrate after a reload. The sid is the value of the user's own HttpOnly
   cookie; returning it to the same origin's own script is what lets the app stay signed in. */
import { envReady, fail, json, cookie } from '../../_lib/core.js';
import { currentUser, USER_COOKIE } from '../../_lib/user.js';

export async function onRequestGet({ request, env }){
  if (!envReady(env) || !env.DB) return fail(500, 'not_configured');
  const u = await currentUser(env, request);
  if (!u) return json({ signedIn: false });
  const sid = cookie(request, USER_COOKIE) || '';
  return json({ signedIn: true, sid, user: { id: u.id, email: u.email, name: u.name || '', role: u.role } });
}
