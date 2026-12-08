/* One-time setup code for the owner connection.

   /owner is a public URL, so "first Google account to finish the connect wins" would let a
   stranger become the storage owner and hold every user's media. The connect therefore
   needs a code that only the owner was given, compared in constant time, and the whole
   path closes the moment an owner exists.

   The code is a Worker secret (OWNER_SETUP_CODE). It is never written to a record, never
   returned by an endpoint, and never logged. */
import { KV } from './core.js';

export const SETUP_USED = 'owner:setup_used';

/* Compare digests, never the raw strings, and never stop early: the loop touches every
   byte so timing does not depend on how much of the code was right. */
export async function codeMatches(env, given){
  const want = String(env.OWNER_SETUP_CODE || '');
  const got = String(given || '');
  if (!want || !got) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(want)),
    crypto.subtle.digest('SHA-256', enc.encode(got))
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function setupUsed(env){
  return !!(await KV(env).get(SETUP_USED));
}

export async function markSetupUsed(env){
  await KV(env).put(SETUP_USED, String(Date.now()), { expirationTtl: 400 * 86400 });
}

/* One decision point, used by the start endpoint: the exact refusal code the screen shows. */
export async function setupRefusal(env, code, owner){
  if (!env.OWNER_SETUP_CODE) return 'setup_not_configured';
  if (owner && owner.email && !owner.revoked_at) return 'owner_exists';
  if (await setupUsed(env)) return 'setup_used';
  if (!code) return 'setup_code_required';
  if (!(await codeMatches(env, code))) return 'setup_code_wrong';
  return '';
}
