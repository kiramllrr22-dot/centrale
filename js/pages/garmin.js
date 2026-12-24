// garmin dans nutrición & deporte : connexion (fonction supabase « garmin »), mise à jour et cartes. calculs dans ../garmin.js.
// kinds `dgarmin` { gid, date, hora, tipo, min, km?, fc?, i, z, sep? } et `drecup` { date, bb?, sl?, fc?, hora } ; poids → `dpeso` { …, src: 'garmin' }.
// réglage synchronisé : deporte.garmin { on, vence } ; dernière mise à jour et erreur : par appareil (local « garmin »).
import * as db from '../db.js';
import * as M from '../model.js';
import * as D from '../deporte.js';
import * as G from '../garmin.js';
import { SUPABASE_URL } from '../config.js';
import { esc, fmt, iso, todayIso, today, parseIso, addDays, local, toast, hhmm } from '../util.js';

const st = () => local.get('garmin', {}), setSt = p => local.set('garmin', { ...st(), ...p });
const cfgG = () => db.single('deporte').garmin || {};
const saveG = p => db.putSingle('deporte', { ...db.single('deporte'), garmin: { ...cfgG(), ...p } });
export const on = () => !!cfgG().on;
const panel = () => `https://supabase.com/dashboard/project/${new URL(SUPABASE_URL).hostname.split('.')[0]}/functions`;
let busy = false;

/* ---------- mise à jour ---------- */
const ERR = {
  cuenta: 'la función no reconoce tu cuenta. copia el código otra vez desde aquí y pégalo de nuevo en supabase.',
  'sin-clave': 'falta la clave : en supabase, guarda el secreto con el nombre GARMIN_KEY.',
  clave: 'garmin no acepta la clave : está vencida, borrada o incompleta. crea otra y reemplaza GARMIN_KEY.',
  garmin: 'garmin no responde. prueba más tarde.', funcion: 'la función dio un error. prueba más tarde.', pedido: 'el código de supabase es viejo : cópialo otra vez.',
  'no-existe': 'no encuentro la función : en supabase tiene que llamarse exactamente garmin.', acceso: 'supabase no dejó pasar el pedido. en la función, apaga « verify jwt » (el código ya revisa que seas tú).',
  red: 'no pude llegar a la función. revisa el internet, y que la función se llame garmin.', sesion: 'primero conéctate a tide.',
};
async function pedir(paths) {
  if (!db.sb || !db.status.user) throw 'sesion';
  const { data, error } = await db.sb.functions.invoke('garmin', { body: { paths } });
  if (error) {
    const s = error.context?.status; let j = null; try { j = await error.context.json(); } catch { /* pas de détail */ }
    throw ERR[j?.error] ? j.error : s === 404 ? 'no-existe' : s === 401 ? 'acceso' : s ? 'funcion' : 'red';
  }
  if (data?.error) throw ERR[data.error] ? data.error : 'funcion';
  if (!Array.isArray(data?.results)) throw 'funcion';
  return data.results;
}
const igual = (a, b) => Object.keys({ ...a, ...b }).every(k => k === 'id' || k === 'hora' || JSON.stringify(a[k]) === JSON.stringify(b[k]));
function guardar(r) {
  let n = 0;
  // supprimé par kira dans tide = ne revient pas (db.known)
  const put = (kind, key, o, keep) => { const id = M.stableId(kind + '|' + key), old = db.get(id); if (!old && db.known(id)) return; const x = { ...o, ...keep(old) }; if (!old || !igual(old, x)) { db.put(kind, { ...x, id }); n++; } };
  r.actividades.forEach(a => put('dgarmin', a.gid, a, old => (old?.sep ? { sep: true } : {})));
  // une valeur absente aujourd'hui (nuit pas encore synchronisée) n'efface pas celle déjà reçue
  if (r.rec) { const old = db.get(M.stableId('drecup|' + r.rec.date)) || {}, now = new Date(); put('drecup', r.rec.date, { ...old, ...r.rec, hora: `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}` }, () => ({})); }
  // poids : jamais avant le premier poids déjà noté (l'objectif part de lui), et jamais à la place d'un poids saisi à la main
  const P = db.all('dpeso').sort((a, b) => a.date.localeCompare(b.date)), desde = P[0]?.date || '';
  r.pesos.filter(p => p.date >= desde && !P.some(x => x.date === p.date && x.src !== 'garmin')).forEach(p => put('dpeso', p.date, { ...p, src: 'garmin' }, () => ({})));
  return n;
}
export async function actualizar({ manual = false } = {}) {
  if (busy) return false; busy = true; setSt({ intento: Date.now() });
  try {
    const s = st(), hoy = todayIso(), ultimo = s.last ? iso(new Date(s.last)) : null;
    const desde = iso(addDays(ultimo && ultimo > iso(addDays(today(), -20)) ? parseIso(ultimo) : addDays(today(), -20), -7)); // 27 jours la 1re fois, sinon la dernière semaine
    const res = await pedir(G.pedidos(desde, hoy));
    if (res.every(x => x.status !== 200 && x.status !== 204)) throw res.some(x => x.status === 401 || x.status === 403) ? 'clave' : 'garmin';
    const r = G.leer(res, hoy), n = guardar(r);
    setSt({ last: Date.now(), err: null, fallos: r.fallos });
    return { n, ...r };
  } catch (e) { const k = ERR[e] ? e : 'funcion'; if (k === 'funcion' && typeof e !== 'string') console.warn(e); setSt({ err: k }); if (manual) toast(ERR[k], 9000); return null; }
  finally { busy = false; }
}
// à l'ouverture de la page : au plus toutes les 30 minutes, puis redessine sans casser une saisie en cours
export function auto() {
  const s = st();
  if (!on() || busy || !db.sb || !db.status.user || !db.status.lastSync || !navigator.onLine || Date.now() - Math.max(s.last || 0, s.intento || 0) < 30 * 60e3) return;
  actualizar().then(r => { if (r !== false) { db.status.remoteVersion++; db.sync(); } });
}

/* ---------- pour la page ---------- */
export const recup = d => db.get(M.stableId('drecup|' + d));
export function unidas(wk, extras) {
  if (!db.all('dgarmin').length) return {};
  const A = db.all('dgarmin');
  return Object.fromEntries(wk.map(w => [w.d, G.unir(w.items, extras.filter(e => e.date === w.d), A.filter(g => g.date === w.d))]));
}
const datos = g => [g.km ? String(g.km).replace('.', ',') + ' km' : '', g.min >= 100 ? hhmm(g.min / 60) : g.min + ' min', g.fc ? 'pulso ' + g.fc : ''].filter(Boolean).join(' · ');
export const resumen = datos;
const DS = ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'];
const fila = (g, u, i, d) => {
  const f = G.FAM[G.famOf(g.tipo)], nom = u.extra?.hit?.length ? u.extra.hit.join(' · ') : u.item?.fixed ? u.item.n : G.nombreOf(g.tipo);
  const tag = u.extra ? '⌚ + tu texto' : u.item ? `⌚ = ${u.item.fixed ? 'sesión fija' : D.nameOf(u.item)} ✓` : '⌚ garmin';
  return `<div class="dp-ex"><div class="dp-pic" style="--gc:${f[4]}">${D.fig(f[3], 44)}</div><div><b>${DS[i]} ${d} · ${esc(nom)}</b><small>${datos(g)}</small>${u.extra ? `<small>« ${esc(u.extra.txt.length > 70 ? u.extra.txt.slice(0, 70) + '…' : u.extra.txt)} »</small>` : ''}</div>
    <span class="dp-dose gm-tag">${tag}${u.extra || u.item ? `<button class="dp-link" data-act="gmSep" data-id="${g.id}">no es la misma</button>` : g.sep ? `<button class="dp-link" data-act="gmSep" data-id="${g.id}">volver a unir</button>` : ''}</span><button class="ico" data-act="dpDel" data-id="${u.extra?.id || g.id}" aria-label="borrar">×</button></div>`;
};
export const lista = (wk, U) => wk.flatMap((w, i) => (U[w.d] || []).map(u => fila(u.g, u, i, +w.d.slice(8)))).join('');

const aro = (v, txt, p, col, l) => `<div><svg viewBox="0 0 104 104" role="img" aria-label="${l} : ${txt}"><circle cx="52" cy="52" r="43" fill="none" stroke="var(--ligne-douce)" stroke-width="9"/>${v ? `<circle cx="52" cy="52" r="43" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="${D.clamp(p, 1, 100)} 100" transform="rotate(-90 52 52)"/>` : ''}<text x="52" y="59" text-anchor="middle" font-size="21" fill="var(--encre)">${txt}</text></svg><small>${l}</small></div>`;
export const aros = rc => `<div class="gm-aros">${aro(rc.bb, rc.bb || '–', +rc.bb, '#8FCBA0', 'body battery')}${aro(rc.sl, rc.sl ? hhmm(+rc.sl) : '–', rc.sl / 8 * 100, '#7E9FD6', 'sueño')}${aro(rc.fc, rc.fc || '–', +rc.fc, '#D98DAE', 'pulso en reposo')}</div>`;

const hace = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 2 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : 'el ' + fmt(iso(new Date(t))); };
const quedan = () => (cfgG().vence ? Math.round((parseIso(cfgG().vence) - today()) / 864e5) : null);
// petite ligne d'alerte sur « hoy » : seulement s'il y a quelque chose à faire
export function aviso() {
  if (!on()) return '';
  const s = st(), q = quedan(), t = s.err && !['red', 'garmin', 'sesion'].includes(s.err) ? ERR[s.err] : q !== null && q <= 30 ? (q < 0 ? 'tu clave de garmin venció.' : `tu clave de garmin vence en ${q} días.`) : '';
  return t ? `<section class="card gm-aviso"><span>⌚ ${t}</span><button class="btn small" data-act="dpTab" data-v="ajustes">ver ajustes</button></section>` : '';
}
export function tarjeta() {
  const s = st(), g = cfgG();
  const pasos = `<ol class="gm-pasos">
    <li><b>crea tu clave</b> en <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">garmin connect</a> : elige un año, y cópiala (se ve una sola vez).</li>
    <li><b>crea la función</b> en <a href="${panel()}" target="_blank" rel="noopener">supabase</a> : « deploy a new function » → « via editor ». borra lo que hay, pega el código, ponle el nombre <b>garmin</b> y « deploy ». <button class="btn small" data-act="gmCodigo">copiar el código</button></li>
    <li><b>guarda la clave</b> en <a href="${panel()}/secrets" target="_blank" rel="noopener">supabase → secrets</a> : nombre <b style="text-transform:none">GARMIN_KEY</b>, valor = tu clave. nunca la pegues aquí ni en un chat.</li></ol>`;
  if (!g.on) return `<section class="card"><div class="dp-h"><h2>⌚ garmin</h2><span>sin conectar</span></div>${pasos}<div class="dlg-actions">${s.err ? `<span class="muted" style="margin-right:auto">${ERR[s.err]}</span>` : ''}<button class="btn primary" data-act="gmProbar">conectar</button></div></section>`;
  return `<section class="card"><div class="dp-h"><h2>⌚ garmin</h2><span>${s.err ? '○ con un problema' : '● conectado'}</span></div>
    <p style="margin:0 0 8px">${s.err ? ERR[s.err] : `actualizado ${s.last ? hace(s.last) : 'nunca en este aparato'}${s.fallos ? ' · garmin no dio todos los datos esta vez' : ''}`}</p>
    <div class="gm-fila"><label>la clave vence el <input type="date" data-change="gmVence" value="${esc(g.vence)}"></label><button class="btn small" data-act="gmYa">actualizar</button><button class="dp-link" data-act="gmOff">desconectar</button></div>
    <details><summary class="muted">renovar la clave o rehacer la conexión</summary>${pasos}</details></section>`;
}

export const actions = {
  async gmCodigo() {
    if (!db.status.user) return toast(ERR.sesion);
    let t; try { const r = await fetch('tools/garmin-supabase.js'); if (!r.ok) throw 0; t = (await r.text()).replace('__MI_ID__', db.status.user.id); } catch { return toast('no pude leer el código. revisa el internet.'); }
    try { await navigator.clipboard.writeText(t); toast('código copiado ✿ pégalo en supabase'); } catch { prompt('copia este texto :', t); }
  },
  async gmProbar(el, ctx) {
    el.disabled = true; el.textContent = 'probando…';
    const r = await actualizar({ manual: true });
    if (r) { const v = today(); v.setFullYear(v.getFullYear() + 1); saveG({ on: true, vence: cfgG().vence >= todayIso() ? cfgG().vence : iso(v) }); toast(`garmin conectado ✿ ${r.actividades.length} actividades`, 6000); }
    ctx.render();
  },
  async gmYa(el, ctx) { el.disabled = true; el.textContent = 'actualizando…'; const r = await actualizar({ manual: true }); if (r) toast(r.n ? 'listo ✿ hay datos nuevos' : 'todo al día ✿'); ctx.render(); },
  gmOff(el, ctx) { if (!confirm('¿desconectar garmin? lo que ya llegó se queda.')) return; saveG({ on: false }); ctx.render(); },
  gmSep(el, ctx) { const g = db.get(el.dataset.id); if (g) { db.put('dgarmin', { ...g, sep: !g.sep }); ctx.render(); } },
};
export const changes = { gmVence(el) { saveG({ vence: el.value }); toast('guardado'); } };
