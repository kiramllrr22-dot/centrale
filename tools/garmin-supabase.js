// tide · garmin : fonction supabase « garmin », à coller dans supabase (edge functions) depuis tide → ajustes.
// la clé garmin est lue dans le secret GARMIN_KEY : elle n'est ni dans ce code, ni dans tide.
// lecture seule, et seulement pour le compte de tide indiqué ici :
const MI_ID = '__MI_ID__';

const GARMIN = 'https://personal.connectapi.garmin.com';
// seules ces adresses de garmin sont permises (séances, résumé du jour, sommeil, pouls, poids)
const OK = [
  /^\/activitylist-service\/activities\/search\/activities\?[\w=&-]*$/,
  /^\/usersummary-service\/v2\/dailysummaries\?[\w=&-]*$/,
  /^\/sleep-service\/sleep\/dailySleepSummariesByDate\?[\w=&-]*$/,
  /^\/wellness-service\/wellness\/dailyHeartRate\?[\w=&-]*$/,
  /^\/weight-service\/weight\/range\/[\d-]+\/[\d-]+\?[\w=&-]*$/,
];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const out = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

let token = null, until = 0; // jeton garmin (24 h), gardé seulement en mémoire
async function garminToken(key) {
  if (token && Date.now() < until) return token;
  const r = await fetch(GARMIN + '/personalapitoken-service/personal-api/personal-api-key/token', { method: 'POST', headers: { Authorization: 'ApiKey ' + key } });
  if (!r.ok) { await r.body?.cancel(); throw r.status; }
  token = (await r.text()).trim(); until = Date.now() + 12 * 3600e3;
  return token;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    // 1) qui demande ? supabase vérifie la connexion, puis on compare avec le compte permis
    const auth = req.headers.get('Authorization') || '';
    const u = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', { headers: { Authorization: auth, apikey: req.headers.get('apikey') || '' } });
    const user = u.ok ? await u.json() : null;
    if (!user?.id || user.id !== MI_ID) return out(403, { error: 'cuenta' });
    // 2) la clé
    const key = (Deno.env.get('GARMIN_KEY') || '').trim();
    if (!key) return out(200, { error: 'sin-clave' });
    // 3) lire garmin
    const { paths } = await req.json();
    if (!Array.isArray(paths) || !paths.length || paths.length > 8 || !paths.every(p => typeof p === 'string' && OK.some(re => re.test(p)))) return out(400, { error: 'pedido' });
    let t;
    try { t = await garminToken(key); } catch (s) { return out(200, { error: s === 401 || s === 403 ? 'clave' : 'garmin', status: +s || 0 }); }
    const results = await Promise.all(paths.map(async p => {
      try {
        const r = await fetch(GARMIN + p, { headers: { Authorization: 'Bearer ' + t, Accept: 'application/json' } });
        if (r.status === 401) token = null; // clé supprimée ou jeton fini : on en redemande un la prochaine fois
        const txt = await r.text();
        return { status: r.status, data: r.ok && txt ? JSON.parse(txt) : null };
      } catch { return { status: 0, data: null }; }
    }));
    return out(200, { results });
  } catch { return out(500, { error: 'funcion' }); }
});
