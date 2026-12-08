/* GET /api/config — the switches the client reads at startup.
   readApi is off unless the Pages variable READ_API is exactly "1", so the API read path
   can be turned off from the dashboard without rebuilding or redeploying the app. */
import { json } from '../_lib/core.js';

export async function onRequestGet({ env }){
  return json({ readApi: String(env.READ_API || '') === '1' });
}
