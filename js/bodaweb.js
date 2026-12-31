// lien avec la web de la boda (dépôt « wedding-list ») : même base et même connexion que vida (vida.js).
// on demande seulement des totaux, les tâches et les montants du budget : **jamais** de nom, message ou régime d'invité, ni `claims`, ni les notes.
// dernière lecture gardée sur l'appareil (local « bodaweb »), jamais dans la base de tide. relié = settings.boda.web.
import * as db from './db.js';
import * as M from './model.js';
import { local, toast, todayIso, daysTo } from './util.js';
import { cliente, conectada } from './vida.js';

export const ADMIN = new URL('../wedding-list/admin.html', location.href).href;
export const CAT = { Administratif: 'papeles', Lieu: 'lugar', Prestataires: 'proveedores', Organisation: 'organización', Style: 'estilo' };
const CADA = 5 * 60000;
export const on = () => !!M.settings().boda?.web;
const st = () => local.get('bodaweb', {}), setSt = p => local.set('bodaweb', { ...st(), ...p });
export const datos = () => st().d || null;
let mem = { login: false, error: '', intento: 0 }, version = 0, corre = null;
export const estado = () => mem;
export const olvida = () => { version++; local.set('bodaweb', {}); mem = { login: false, error: '', intento: 0 }; };
export const nuevas = () => Math.max(0, total() - (st().visto ?? total()));
const total = () => { const r = datos()?.r; return r ? r.si + r.no : 0; };
export const visto = () => setSt({ visto: total() });
export function hace() { const m = Math.round((Date.now() - st().at) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; }

/* ---------- lecture ---------- */
const n = x => +x || 0, suma = (L, k) => L.reduce((a, x) => a + n(x[k]), 0);
const ok = r => { if (r.error) throw new Error(r.error.message || 'la web no responde'); return r; };
const tarea = t => ({ id: t.id, titulo: t.title, due: t.due_date || null, done: !!t.done, cat: t.category });
async function lee() {
  const c = await cliente(), q = (t, cols) => c.from(t).select(cols);
  const [rs, di, it, es, gu, ta, ca, ga, re, se] = (await Promise.all([
    q('rsvps', 'attending,guests'), c.from('rsvps').select('id', { count: 'exact', head: true }).eq('attending', true).neq('diet', ''),
    q('items', 'id,kind,goal'), c.rpc('item_status'), q('plan_guests', 'ceremony_count'),
    q('plan_tasks', 'id,title,category,due_date,done').order('position').order('created_at'), q('plan_categories', 'id,name,estimated').order('position').order('created_at'),
    q('plan_expenses', 'category_id,amount'), q('plan_contributions', 'amount'), q('plan_settings', 'total_budget').eq('id', 1).maybeSingle(),
  ])).map(ok);
  const E = Object.fromEntries((es.data || []).map(x => [x.item_id, x])), G = it.data.filter(i => i.kind === 'gift'), F = it.data.filter(i => i.kind === 'fund'), si = rs.data.filter(r => r.attending);
  return {
    r: { si: si.length, no: rs.data.length - si.length, personas: suma(si, 'guests'), dietas: di.count || 0, previstos: suma(gu.data, 'ceremony_count') },
    g: { total: G.length, elegidos: G.filter(i => E[i.id]?.claimed).length },
    v: { hay: F.length > 0, total: F.reduce((a, i) => a + n(E[i.id]?.total), 0), meta: F.every(i => n(i.goal)) ? suma(F, 'goal') : 0 }, // un fonds sans objectif : pas de total trompeur
    t: ta.data.map(tarea),
    p: { total: n(se.data?.total_budget), gastado: suma(ga.data, 'amount'), recibido: suma(re.data, 'amount'), cats: ca.data.map(k => ({ nombre: k.name, previsto: n(k.estimated), gastado: suma(ga.data.filter(x => x.category_id === k.id), 'amount') })) },
  };
}
// saisie en cours : on ne redessine pas la page
export const escribiendo = () => { const m = document.querySelector('#main'), a = document.activeElement; return (m?.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || [...(m?.querySelectorAll('form input:not([type=checkbox]), form textarea') || [])].some(i => i.value !== i.defaultValue); };
export function refresca(ya = false) {
  if (!on()) return Promise.resolve();
  if (corre) return ya ? corre.then(() => refresca(true)) : corre;
  if (!ya && Date.now() - mem.intento < CADA) return Promise.resolve();
  mem.intento = Date.now();
  return corre = (async () => {
    try {
      if (!await conectada()) { mem.login = true; return; }
      const v = version, d = await lee();
      if (v !== version) { mem.intento = 0; return; } // modifié pendant la lecture : on relira
      setSt({ d, at: Date.now(), visto: st().visto ?? d.r.si + d.r.no }); mem.login = false; mem.error = '';
    } catch (e) { mem.error = e.message || 'sin conexión'; } finally { corre = null; if (!ya && !escribiendo()) document.dispatchEvent(new CustomEvent('centrale:render')); }
  })();
}

/* ---------- tâches ---------- */
// ce qui n'est que dans tide (`web` = déjà passé à la web ou caché par kira)
export const soloTide = () => ({ t: db.all('btarea').filter(t => !t.web), p: db.all('bpartida').filter(p => !p.web) });
export const tareasBoda = () => on() ? [...(datos()?.t || []), ...soloTide().t] : soloTide().t;
export const esWeb = id => on() ? datos()?.t.find(t => t.id === id) : undefined;
const setT = f => { const d = datos(); if (d) { version++; setSt({ d: { ...d, t: f(d.t) } }); } };
const una = r => { ok(r); if (!r.data?.length) throw new Error('la web no aceptó el cambio'); return r.data[0]; };
// affiché tout de suite, remis comme avant si la web refuse
export async function cambia(id, x, pinta) {
  const antes = esWeb(id), pon = v => setT(T => T.map(t => t.id === id ? { ...t, ...v } : t)); if (!antes) return;
  pon(x); pinta();
  try {
    const c = await cliente(), row = {}; if ('done' in x) row.done = x.done; if ('titulo' in x) row.title = x.titulo.slice(0, 200); if ('due' in x) row.due_date = x.due;
    una(await c.from('plan_tasks').update(row).eq('id', id).select('id')); version++;
  } catch (e) { pon(Object.fromEntries(Object.keys(x).map(k => [k, antes[k]]))); pinta(); toast('no se guardó en la web : ' + e.message, 6000); }
}
export async function borra(id, pinta) {
  try { const c = await cliente(); una(await c.from('plan_tasks').delete().eq('id', id).select('id')); setT(T => T.filter(t => t.id !== id)); pinta(); }
  catch (e) { toast('no se borró : ' + e.message, 6000); }
}
const urgencia = due => { const d = due ? daysTo(due) : 999; return d <= 14 ? 'urgent' : d <= 60 ? 'bientot' : 'plustard'; };
async function nueva(titulo, due, done = false) {
  const c = await cliente(), u = ok(await c.from('plan_tasks').select('position').order('position', { ascending: false }).limit(1)).data[0];
  const t = una(await c.from('plan_tasks').insert({ title: titulo.slice(0, 200), category: 'Organisation', urgency: urgencia(due), due_date: due, done, position: n(u?.position) + 1 }).select('id,title,category,due_date,done'));
  setT(T => [...T, tarea(t)]);
}
export const anade = (titulo, due) => nueva(titulo, due);

/* ---------- passer à la web ce qui n'est que dans tide ---------- */
const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const yaEsta = x => { const d = datos(); return !!d && (x.titulo ? d.t.some(t => norm(t.titulo) === norm(x.titulo)) : d.p.cats.some(c => norm(c.nombre) === norm(x.nombre))); };
export const esconde = x => { const { id, ...o } = x; db.put(x.titulo ? 'btarea' : 'bpartida', { ...o, id, web: todayIso() }); }; // rien n'est effacé dans tide
export async function pasa(tareas, partidas) {
  let k = 0;
  for (const t of tareas) { await nueva(t.titulo, t.due || null, !!t.done); esconde(t); k++; }
  if (partidas.length) {
    const c = await cliente(), u = ok(await c.from('plan_categories').select('position').order('position', { ascending: false }).limit(1)).data[0]; let pos = n(u?.position);
    for (const p of partidas) {
      const cat = una(await c.from('plan_categories').insert({ name: p.nombre.slice(0, 100), estimated: Math.max(0, n(p.previsto)), position: ++pos }).select('id'));
      if (n(p.real)) try { una(await c.from('plan_expenses').insert({ category_id: cat.id, description: (p.nota || 'desde tide').slice(0, 200), amount: n(p.real) }).select('id')); }
      catch (e) { await c.from('plan_categories').delete().eq('id', cat.id); throw e; } // sans son montant : on enlève la partida, à repasser entière
      esconde(p); k++;
    }
  }
  return k;
}
