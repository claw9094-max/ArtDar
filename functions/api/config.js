/* GET /api/config — the switches the client reads at startup.
   readApi is off unless the Pages variable READ_API is exactly "1". Absence means off: a
   safety switch whose default is on is not a switch. It can be turned off again from the
   dashboard without rebuilding or redeploying the client. */
import { json } from '../_lib/core.js';

export async function onRequestGet({ env }){
  return json({ readApi: String(env.READ_API || '') === '1' });
}
