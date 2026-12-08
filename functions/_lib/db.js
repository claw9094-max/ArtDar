/* D1 helpers. Every statement that touches user data takes user_id from the caller's
   verified session, never from the request body. */
export const now = () => Date.now();
export const uid = (p) => p + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);

export const one = async (db, sql, ...args) => {
  try { return (await db.prepare(sql).bind(...args).first()) || null; } catch (e) { throw new Error('d1: ' + (e && e.message || e)); }
};
export const all = async (db, sql, ...args) => {
  try { const r = await db.prepare(sql).bind(...args).all(); return (r && r.results) || []; } catch (e) { throw new Error('d1: ' + (e && e.message || e)); }
};
export const run = async (db, sql, ...args) => {
  try { return await db.prepare(sql).bind(...args).run(); } catch (e) { throw new Error('d1: ' + (e && e.message || e)); }
};
export const dbReady = (env) => !!env.DB;
