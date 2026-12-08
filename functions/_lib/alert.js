/* One notification when a new account appears, addressed to the owner's own email as it
   came back from Google on the owner connection — never an address we typed ourselves.
   Delivery is recorded either way: a queued row that never left is visible in the alerts
   table instead of being a silent no-op. */
import { now, one, run, uid } from './db.js';

export async function notifyOwner(env, user, kind = 'signup'){
  const owner = await one(env.DB, "SELECT email FROM owner_conn WHERE id = 'default'");
  const to = (owner && owner.email) || '';
  const subject = 'ArtDar — حساب جديد: ' + (user.name || user.email);
  const body = [
    'حساب جديد دخل التطبيق.',
    'الاسم: ' + (user.name || '—'),
    'الإيميل: ' + user.email,
    'المعرّف: ' + user.id,
    'الوقت: ' + new Date().toISOString()
  ].join('\n');
  const id = uid('alert');

  if (!to){
    await run(env.DB, 'INSERT INTO alerts (id,user_id,kind,to_email,subject,body,status,error,created_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, user.id, kind, '', subject, body, 'failed', 'no_owner_connected', now(), null);
    return { ok: false, why: 'no_owner_connected' };
  }

  const from = env.ALERT_FROM || 'ArtDar <onboarding@resend.dev>';
  let status = 'failed', error = 'no_sender_configured', sentAt = null;
  try {
    if (env.RESEND_API_KEY){
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text: body })
      });
      if (r.ok){ status = 'sent'; error = null; sentAt = now(); }
      else { error = 'resend_' + r.status + ':' + String(await r.text()).slice(0, 180); }
    } else if (env.ALERT_WEBHOOK_URL){
      const r = await fetch(env.ALERT_WEBHOOK_URL, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, to, subject, text: body, user: { id: user.id, email: user.email, name: user.name || '' } })
      });
      if (r.ok){ status = 'sent'; error = null; sentAt = now(); }
      else { error = 'webhook_' + r.status; }
    }
  } catch (e) {
    error = 'send_failed:' + String((e && e.message) || e).slice(0, 180);
  }

  await run(env.DB, 'INSERT INTO alerts (id,user_id,kind,to_email,subject,body,status,error,created_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    id, user.id, kind, to, subject, body, status, error, now(), sentAt);
  try { console.log('alert', id, status, error || '', 'to', to); } catch (e) {}
  return { ok: status === 'sent', why: error || undefined };
}
