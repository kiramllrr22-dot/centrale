// presupuesto (personal, en espagnol) : ingreso du mois → fijos → grandes gastos → ahorro (huchas) → reste par semaine.
// gastos notés rapidement, camemberts et courbes, vue mois / année.
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, pad, toast } from '../util.js';
import { pieCard, ring } from '../widgets.js';
import { nettoMonat } from './finanzen.js';
import * as imp from './impuestos.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const COLORS = ['#9A86C9', '#E6C36A', '#7E9FD6', '#D98DAE', '#8FCBA0', '#E8B98A', '#86B6C9', '#B39DDB'];
const CATS = ['supermercado', 'restaurante', 'transporte', 'salidas', 'ropa', 'salud', 'casa', 'regalos', 'otros'];
const ui = { ym: todayIso().slice(0, 7), view: 'mes', editH: null, cel: null };
const chf = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const chf0 = n => Math.round(+n || 0).toLocaleString('de-CH');
const PER_MONTH = { mensual: 1, trimestral: 1 / 3, anual: 1 / 12 };

/* ---------- données ---------- */
export const huchas = () => db.all('hucha').sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99) || a.nombre.localeCompare(b.nombre));
const gastos = () => db.all('gasto');
const mesDoc = ym => db.all('presmes').find(x => x.ym === ym) || { ym, ahorro: {}, grandes: [] };
const saveMes = d => db.put('presmes', d);
const addYm = (ym, n) => { const d = new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthsBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5));
const daysIn = ym => new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();

function seed() {
  const s = M.settings();
  if (s.perso?.seeded || huchas().length) return;
  ['imprevistos', 'impuestos', 'viaje', 'boda'].forEach((n, i) => db.put('hucha', { nombre: n, color: COLORS[i], objetivo: null, fecha: null, inicial: 0, orden: i }));
  M.saveSettings({ perso: { ...(s.perso || {}), seeded: true } });
}
// saldo d'une hucha à la fin du mois `upto` (inclus) ; sans upto = tout
export const saldoHucha = h => saldo(h);
function saldo(h, upto = '9999-12') {
  return (+h.inicial || 0) + db.all('presmes').filter(m => m.ym <= upto).reduce((a, m) => a + (+m.ahorro?.[h.id] || 0), 0);
}
// pour les envies de listas : une alcancía de plus, et un montant ajouté (ou retiré) au mois en cours
export const crearHucha = v => db.put('hucha', { fecha: null, inicial: 0, color: COLORS[huchas().length % COLORS.length], orden: huchas().length, ...v });
export function depositar(id, monto) {
  const d = mesDoc(todayIso().slice(0, 7));
  saveMes({ ...d, ahorro: { ...(d.ahorro || {}), [id]: Math.round(((+d.ahorro?.[id] || 0) + monto) * 100) / 100 } });
}
function sugerencia(h, ym) {
  if (!h.objetivo || !h.fecha) return null;
  const rest = h.objetivo - saldo(h, addYm(ym, -1)), n = Math.max(1, monthsBetween(ym, h.fecha.slice(0, 7)) + 1);
  return rest > 0 ? Math.ceil(rest / n / 5) * 5 : 0;
}
function fijos() {
  const by = {};
  db.all('factura').filter(f => f.rec && (f.moneda || 'CHF') === 'CHF').forEach(f => { by[f.titulo.trim().toLowerCase()] = (+f.monto || 0) * PER_MONTH[f.rec]; });
  return Object.values(by).reduce((a, x) => a + x, 0);
}
// le plan d'un mois : tout se calcule ici
function plan(ym) {
  const d = mesDoc(ym), ing = nettoMonat(ym), fx = fijos();
  const gr = (d.grandes || []).reduce((a, g) => a + (+g.m || 0), 0);
  const ah = Object.values(d.ahorro || {}).reduce((a, x) => a + (+x || 0), 0);
  const G = gastos().filter(g => g.date.startsWith(ym));
  const gastado = G.reduce((a, g) => a + (+g.monto || 0), 0);
  const libre = ing.v - fx - gr - ah;
  return { d, ing, fx, gr, ah, G, gastado, libre, porDia: libre / daysIn(ym) };
}
function semanas(ym, p) {
  const first = parseIso(ym + '-01'), last = parseIso(ym + '-' + pad(daysIn(ym))), out = [];
  let s = addDays(first, -((first.getDay() + 6) % 7));
  while (s <= last) {
    const e = addDays(s, 6), a = s < first ? first : s, b = e > last ? last : e;
    const days = Math.round((b - a) / 864e5) + 1, from = iso(a), to = iso(b);
    const spent = p.G.filter(g => g.date >= from && g.date <= to).reduce((x, g) => x + (+g.monto || 0), 0);
    out.push({ from, to, budget: p.porDia * days, spent, now: todayIso() >= from && todayIso() <= to });
    s = addDays(s, 7);
  }
  return out;
}
// semaine en cours (pour le resumen), indépendante du mois affiché ici
export function semanaActual() {
  const ym = todayIso().slice(0, 7), p = plan(ym);
  return { ...semanas(ym, p).find(s => s.now), ingreso: p.ing.v };
}

/* ---------- graphiques ---------- */
function lineChart(labels, series, money = true) {
  const W = 640, H = 220, L = 52, B = 26, T = 10, R = 10;
  const all = series.flatMap(s => s.values.filter(v => v != null));
  const max = Math.max(1, ...all), min = Math.min(0, ...all);
  const x = i => L + (labels.length < 2 ? 0 : i * (W - L - R) / (labels.length - 1)), y = v => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  const ticks = [0, .25, .5, .75, 1].map(k => min + (max - min) * k);
  const grid = ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--ligne)" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="var(--gris)">${chf0(v)}</text>`).join('');
  const lab = labels.map((l, i) => (labels.length <= 12 || i % Math.ceil(labels.length / 12) === 0) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--gris)">${esc(l)}</text>` : '').join('');
  const lines = series.map(s => {
    const pts = s.values.map((v, i) => v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean);
    return `<polyline fill="none" stroke="${s.color}" stroke-width="2.5" ${s.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round" points="${pts.join(' ')}"/>` +
      s.values.map((v, i) => v == null || s.dash ? '' : `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${s.color}"><title>${esc(s.label)} · ${esc(labels[i])} · ${money ? chf(v) : v}</title></circle>`).join('');
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="line-chart">${grid}${lab}${lines}</svg>
    <ul class="legend inline">${series.map(s => `<li><i style="background:${s.color}"></i>${esc(s.label)}</li>`).join('')}</ul>`;
}

/* ---------- vue mois ---------- */
function quickForm() {
  const used = [...new Set([...CATS, ...gastos().map(g => g.cat).filter(Boolean)])];
  return `<form class="card add" data-form="gastoAdd"><div class="add-row">
      <input type="number" step="0.05" name="monto" placeholder="monto" required style="flex:0 1 120px" aria-label="monto">
      <input type="text" name="cat" list="pCats" placeholder="categoría" style="flex:0 1 170px" aria-label="categoría">
      <input type="text" name="nota" placeholder="nota (opcional)" aria-label="nota">
      <input type="date" name="date" value="${todayIso()}" style="flex:0 1 150px" aria-label="fecha">
      <button class="btn primary">+ gasto</button></div>
    <datalist id="pCats">${used.map(c => `<option value="${esc(c)}">`).join('')}</datalist></form>`;
}
function mesView() {
  const ym = ui.ym, p = plan(ym), H = huchas(), S = semanas(ym, p), cur = S.find(s => s.now);
  const restoMes = p.libre - p.gastado;
  const byCat = {}; p.G.forEach(g => { const c = g.cat || 'otros'; byCat[c] = (byCat[c] || 0) + (+g.monto || 0); });
  // courbe du mois : dépenses cumulées vs rythme prévu
  const n = daysIn(ym), lastDay = ym === todayIso().slice(0, 7) ? +todayIso().slice(8) : ym < todayIso().slice(0, 7) ? n : 0;
  let cum = 0; const real = [...Array(n)].map((_, i) => { const day = `${ym}-${pad(i + 1)}`; cum += p.G.filter(g => g.date === day).reduce((a, g) => a + (+g.monto || 0), 0); return i < lastDay ? cum : null; });
  return `${quickForm()}
    <div class="grid" style="margin-top:14px">
      <div class="card"><div class="stat num">${chf0(p.ing.v)}</div><div class="stat-label">ingreso ${p.ing.real ? '(recibido)' : '<span class="warn">(estimado · entra el real en finanzen)</span>'}</div></div>
      <div class="card"><div class="stat num">${chf0(p.ah)}</div><div class="stat-label">ahorro del mes (${p.ing.v ? Math.round(p.ah / p.ing.v * 100) : 0} %)</div></div>
      <div class="card pr-week">${cur ? `${ring(Math.min(1, cur.budget > 0 ? cur.spent / cur.budget : 1))}<div><div class="stat num" ${cur.spent > cur.budget ? 'style="color:#C0587E"' : ''}>${chf0(cur.budget - cur.spent)}</div><div class="stat-label">quedan esta semana<br>${chf0(cur.spent)} de ${chf0(cur.budget)}</div></div>` : `<div><div class="stat num" ${restoMes < 0 ? 'style="color:#C0587E"' : ''}>${chf0(restoMes)}</div><div class="stat-label">quedan en el mes</div></div>`}</div>
    </div>
    <div class="grid-2" style="margin-top:14px">
      <div class="card"><h2 class="sec" style="margin-top:0">plan del mes</h2>
        <table class="fin-tbl">
          <tr class="b"><td>ingreso</td><td class="num">${chf(p.ing.v)}</td></tr>
          <tr><td>− gastos fijos <small class="muted">(facturas que se repiten, por mes)</small></td><td class="num">${chf(p.fx)}</td></tr>
          <tr><td>− grandes gastos</td><td class="num">${chf(p.gr)}</td></tr>
          <tr><td>− ahorro</td><td class="num">${chf(p.ah)}</td></tr>
          <tr class="b"><td>= para gastar en el mes</td><td class="num" ${p.libre < 0 ? 'style="color:#C0587E"' : ''}>${chf(p.libre)}</td></tr>
          <tr><td>por semana <small class="muted">(7 días)</small></td><td class="num">${chf(p.porDia * 7)}</td></tr>
          <tr><td>gastado hasta ahora</td><td class="num">${chf(p.gastado)}</td></tr>
        </table></div>
      <div class="card"><h2 class="sec" style="margin-top:0">1 · ahorro <small><button class="btn small" data-act="usarSug">usar sugerencias</button></small></h2>
        <form data-form="ahorroSave">${H.map(h => { const sg = sugerencia(h, ym), v = p.d.ahorro?.[h.id]; return `<div class="ah-row"><i style="background:${h.color}"></i><span>${esc(h.nombre)}${sg != null ? ` <small class="muted">sugerido ${chf0(sg)}</small>` : ''}</span><input type="number" step="5" name="h_${h.id}" value="${v ?? ''}" placeholder="${sg ?? 0}" aria-label="${esc(h.nombre)}"></div>`; }).join('') || '<p class="muted">crea una alcancía abajo</p>'}
          <p class="muted" style="font-size:.8rem">un número negativo = sacar de la alcancía (ej. pagar los impuestos).</p>
          <div class="dlg-actions"><button class="btn primary">guardar</button></div></form>
        <h2 class="sec">2 · grandes gastos</h2>
        ${(p.d.grandes || []).map((g, i) => `<div class="ah-row"><span>${esc(g.t)}</span><span class="num">${chf(g.m)}</span><button class="ico" data-act="grandeDel" data-i="${i}" aria-label="borrar">×</button></div>`).join('')}
        <form data-form="grandeAdd" class="add-row" style="margin-top:6px"><input type="text" name="t" placeholder="regalo, pasaje de avión …" required><input type="number" step="0.05" name="m" placeholder="monto" required style="flex:0 1 110px"><button class="btn small">añadir</button></form></div>
    </div>
    <h2 class="sec">semanas</h2>
    <div class="card">${S.map(s => `<div class="wk-row ${s.now ? 'now' : ''}"><span class="num muted">${fmt(s.from)} – ${fmt(s.to)}</span>
      <div class="wk-bar"><div style="width:${Math.min(100, s.budget > 0 ? s.spent / s.budget * 100 : 0)}%;${s.spent > s.budget ? 'background:#C0587E' : ''}"></div></div>
      <span class="num">${chf0(s.spent)} / ${chf0(s.budget)}</span></div>`).join('')}</div>
    <div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">curva del mes <small>gastos acumulados</small></h2>
      ${lineChart([...Array(n)].map((_, i) => String(i + 1)), [{ label: 'gastado', color: '#D98DAE', values: real }, { label: 'ritmo previsto', color: '#9A86C9', dash: true, values: [...Array(n)].map((_, i) => p.porDia * (i + 1)) }])}</div>
    <div class="grid-2 pies" style="margin-top:14px">
      ${pieCard('reparto del mes', [{ label: 'fijos', h: p.fx, color: '#B8B0C8' }, { label: 'grandes gastos', h: p.gr, color: '#E8B98A' },
        ...H.map(h => ({ label: 'ahorro · ' + h.nombre, h: +p.d.ahorro?.[h.id] || 0, color: h.color })), { label: 'gastado', h: p.gastado, color: '#D98DAE' }, { label: 'aún libre', h: Math.max(0, restoMes), color: '#E4E0EA' }], 'entra tu ingreso en finanzen', chf0)}
      ${pieCard('gastos por categoría', Object.entries(byCat).map(([label, h]) => ({ label, h })), 'ningún gasto este mes', chf0)}
    </div>
    <h2 class="sec">gastos de ${MESES[+ym.slice(5) - 1]} <small>${p.G.length}</small></h2>
    ${p.G.sort((a, b) => b.date.localeCompare(a.date)).map(g => `<div class="task" style="--gc:#D98DAE"><span class="meta num" style="width:70px">${fmt(g.date)}</span><span class="ttl">${esc(g.cat || 'otros')}${g.nota ? ` <span class="meta">· ${esc(g.nota)}</span>` : ''}</span><span class="num">${chf(g.monto)}</span><button class="ico" data-act="gastoDel" data-id="${g.id}" aria-label="borrar">×</button></div>`).join('') || '<p class="muted">nada todavía</p>'}
    ${huchasView()}`;
}

function huchasView() {
  const H = huchas(), e = ui.editH ? db.get(ui.editH) : null;
  return `<h2 class="sec">alcancías <small>${chf0(H.reduce((a, h) => a + saldo(h), 0))} chf ahorrados</small></h2>
    <div class="hucha-grid">${H.map(h => { const s = saldo(h), p = h.objetivo ? Math.max(0, Math.min(1, s / h.objetivo)) : null; return `<div class="card hucha" style="--acc:${h.color};--acc-pale:${h.color}33">
      ${p != null ? ring(p) : ''}<div><b>${esc(h.nombre)}</b><div class="stat num">${chf0(s)}</div>
      <div class="stat-label">${h.objetivo ? 'de ' + chf0(h.objetivo) : 'sin objetivo'}${h.fecha ? ' · para el ' + fmt(h.fecha) : ''}</div>
      <button class="ico" data-act="huchaEdit" data-id="${h.id}" aria-label="editar">✎</button></div></div>`; }).join('')}</div>
    <form class="card" data-form="huchaSave" style="margin-top:12px"><h3 class="sub" style="margin-top:0">${e ? 'editar ' + esc(e.nombre) : 'nueva alcancía'}</h3><div class="fgrid">
      <label>nombre<input type="text" name="nombre" value="${esc(e?.nombre)}" required></label>
      <label>objetivo (chf)<input type="number" step="50" name="objetivo" value="${e?.objetivo ?? ''}"></label>
      <label>para el<input type="date" name="fecha" value="${esc(e?.fecha)}"></label>
      <label>ya ahorrado antes<input type="number" step="0.05" name="inicial" value="${e?.inicial ?? ''}"></label>
      <label>color<select name="color">${COLORS.map(c => `<option value="${c}" ${(e?.color || COLORS[H.length % COLORS.length]) === c ? 'selected' : ''} style="background:${c}">${c}</option>`).join('')}</select></label></div>
      <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="huchaDel">borrar</button><button type="button" class="btn" data-act="huchaCancel">cancelar</button>' : ''}<button class="btn primary">${e ? 'guardar' : 'crear'}</button></div></form>`;
}

/* ---------- tableau catégorie × mois (vue année) ---------- */
// limites par mois : settings.limites { categoría: chf }. la moyenne compte dès le 1er mois avec une dépense notée.
function tablaGastos(yms, P) {
  const now = todayIso().slice(0, 7), lim = M.settings().limites || {};
  const primero = [...gastos().map(g => g.date.slice(0, 7)), ...db.all('presmes').filter(m => m.grandes?.length).map(m => m.ym)].sort()[0] || now;
  const act = yms.map(ym => ym >= primero && ym <= now), n = act.filter(Boolean).length;
  const suma = (p, c) => p.G.filter(g => (g.cat || 'otros') === c).reduce((a, g) => a + (+g.monto || 0), 0);
  const tot = v => v.reduce((a, x) => a + x, 0);
  const cats = [...new Set([...P.flatMap(p => p.G.map(g => g.cat || 'otros')), ...Object.keys(lim)])].map(c => ({ c, v: P.map(p => suma(p, c)) })).sort((a, b) => tot(b.v) - tot(a.v));
  const fijo = P.map((p, i) => act[i] ? p.fx : 0), gr = P.map(p => p.gr);
  const total = yms.map((_, i) => fijo[i] + gr[i] + P[i].gastado);
  const cab = (l, c = '') => `<th scope="row">${esc(l)}</th><td class="lim">${c}</td>`;
  const fin = v => `<td class="num">${n ? chf0(tot(v) / n) : ''}</td><td class="num"><b>${chf0(tot(v))}</b></td>`;
  const plano = (l, v) => `<tr>${cab(l)}${v.map(x => `<td class="num ${x ? 'g0' : ''}">${x ? chf0(x) : ''}</td>`).join('')}${fin(v)}</tr>`;
  const cel = ui.cel && yms.includes(ui.cel.ym) ? ui.cel : null;
  const det = cel ? P[yms.indexOf(cel.ym)].G.filter(g => (g.cat || 'otros') === cel.c).sort((a, b) => a.date.localeCompare(b.date)) : [];
  return `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">mis gastos, mes a mes <small>color fuerte = por encima del límite</small></h2>
    <div style="overflow-x:auto"><table class="gm"><tr><th></th><th>límite</th>${MESES.map(m => `<th>${m.slice(0, 3)}</th>`).join('')}<th>media</th><th>total</th></tr>
      ${plano('fijos', fijo)}
      ${cats.map(({ c, v }) => `<tr>${cab(c, `<input type="number" min="0" step="10" data-change="limite" data-c="${esc(c)}" value="${lim[c] ?? ''}" placeholder="–" aria-label="límite por mes de ${esc(c)}">`)}${v.map((x, i) => {
        const k = !x ? '' : !lim[c] ? 'g1' : x > lim[c] ? 'g3' : x > lim[c] * .8 ? 'g2' : 'g1';
        return `<td class="num ${k} ${cel && cel.c === c && cel.ym === yms[i] ? 'sel' : ''}">${x ? `<button data-act="gmCel" data-c="${esc(c)}" data-ym="${yms[i]}">${chf0(x)}</button>` : act[i] ? '·' : ''}</td>`;
      }).join('')}${fin(v)}</tr>`).join('')}
      ${tot(gr) ? plano('grandes gastos', gr) : ''}
      <tr class="tot">${cab('total')}${total.map(x => `<td class="num">${x ? chf0(x) : ''}</td>`).join('')}${fin(total)}</tr></table></div>
    ${det.length ? `<h3 class="sub">${esc(cel.c)} · ${MESES[+cel.ym.slice(5) - 1]}</h3>${det.map(g => `<div class="ah-row"><span><span class="num muted">${fmt(g.date)}</span> ${esc(g.nota || '')}</span><span class="num">${chf(g.monto)}</span></div>`).join('')}`
      : `<p class="muted" style="font-size:.8rem;margin-bottom:0">${cats.length ? 'clic en una casilla = ver esos gastos. el límite es por mes.' : 'anota tus gastos en «mes» : aparecen aquí por categoría.'}</p>`}</div>`;
}

/* ---------- vue année ---------- */
function anoView() {
  const y = ui.ym.slice(0, 4), yms = [...Array(12)].map((_, i) => `${y}-${pad(i + 1)}`), P = yms.map(plan), H = huchas();
  const nowYm = todayIso().slice(0, 7), upTo = (ym, v) => ym <= nowYm ? v : null;
  const gastadoTot = P.map((p, i) => upTo(yms[i], p.fx + p.gr + p.gastado));
  const byCat = {}; P.forEach(p => p.G.forEach(g => { const c = g.cat || 'otros'; byCat[c] = (byCat[c] || 0) + (+g.monto || 0); }));
  const sum = k => P.reduce((a, p) => a + p[k], 0);
  return `<div class="grid">
      <div class="card"><div class="stat num">${chf0(P.reduce((a, p) => a + p.ing.v, 0))}</div><div class="stat-label">ingresos ${y}</div></div>
      <div class="card"><div class="stat num">${chf0(sum('ah'))}</div><div class="stat-label">ahorrado en ${y}</div></div>
      <div class="card"><div class="stat num">${chf0(sum('gastado') + sum('gr'))}</div><div class="stat-label">gastos variables + grandes</div></div></div>
    ${tablaGastos(yms, P)}
    <div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">ingresos, gastos y ahorro por mes</h2>
      ${lineChart(MESES.map(m => m.slice(0, 3)), [{ label: 'ingreso', color: '#7E9FD6', values: P.map((p, i) => upTo(yms[i], p.ing.v)) }, { label: 'gastado (fijos + grandes + gastos)', color: '#D98DAE', values: gastadoTot }, { label: 'ahorro', color: '#8FCBA0', values: P.map((p, i) => upTo(yms[i], p.ah)) }])}</div>
    <div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">alcancías a lo largo del año</h2>
      ${H.length ? lineChart(MESES.map(m => m.slice(0, 3)), H.map(h => ({ label: h.nombre, color: h.color, values: yms.map(ym => upTo(ym, saldo(h, ym))) }))) : '<p class="muted">ninguna alcancía</p>'}</div>
    <div class="grid-2 pies" style="margin-top:14px">
      ${pieCard('gastos por categoría · ' + y, Object.entries(byCat).map(([label, h]) => ({ label, h })), 'ningún gasto', chf0)}
      ${pieCard('ahorro por alcancía · ' + y, H.map(h => ({ label: h.nombre, h: P.reduce((a, p) => a + (+p.d.ahorro?.[h.id] || 0), 0), color: h.color })), 'nada ahorrado todavía', chf0)}</div>
    <h2 class="sec">mes a mes</h2>
    <div class="card" style="padding:6px 10px;overflow-x:auto"><table class="entries"><tr><th>mes</th><th>ingreso</th><th>fijos</th><th>grandes</th><th>gastos</th><th>ahorro</th><th>queda</th></tr>
      ${P.map((p, i) => `<tr class="clickable" data-act="goMes" data-ym="${yms[i]}"><td>${MESES[i]}</td><td class="num">${chf0(p.ing.v)}${p.ing.real ? '' : '*'}</td><td class="num">${chf0(p.fx)}</td><td class="num">${chf0(p.gr)}</td><td class="num">${chf0(p.gastado)}</td><td class="num">${chf0(p.ah)}</td><td class="num">${chf0(p.libre - p.gastado)}</td></tr>`).join('')}</table>
      <p class="muted" style="font-size:.8rem">* ingreso estimado. clic en un mes para abrirlo.</p></div>`;
}

/* ---------- page ---------- */
function render() {
  seed();
  const [y, m] = ui.ym.split('-').map(Number);
  return `<h1 class="title">presupuesto</h1><p class="subtitle">primero el ahorro, después lo que queda por semana</p>
    <div class="weeknav"><button class="btn small" data-act="pMove" data-n="-1" aria-label="anterior">‹</button>
      <b>${ui.view === 'mes' ? MESES[m - 1] + ' ' + y : y}</b><button class="btn small" data-act="pMove" data-n="1" aria-label="siguiente">›</button>
      ${ui.ym !== todayIso().slice(0, 7) ? '<button class="btn small" data-act="pHoy">hoy</button>' : ''}
      <span class="filters" style="margin:0 0 0 auto"><button class="${ui.view === 'mes' ? 'on' : ''}" data-act="pView" data-v="mes">mes</button><button class="${ui.view === 'ano' ? 'on' : ''}" data-act="pView" data-v="ano">año</button><button class="${ui.view === 'imp' ? 'on' : ''}" data-act="pView" data-v="imp">impuestos</button></span></div>
    ${ui.view === 'mes' ? mesView() : ui.view === 'imp' ? imp.impuestosView(y, { huchas: huchas(), saldo }) : anoView()}`;
}

const actions = {
  ...imp.actions,
  gmCel(el, ctx) { const { c, ym } = el.dataset; ui.cel = ui.cel?.c === c && ui.cel.ym === ym ? null : { c, ym }; ctx.render(); },
  pMove(el, ctx) { ui.ym = addYm(ui.ym, ui.view === 'mes' ? +el.dataset.n : 12 * +el.dataset.n); ctx.render(); },
  pHoy(el, ctx) { ui.ym = todayIso().slice(0, 7); ctx.render(); },
  pView(el, ctx) { ui.view = el.dataset.v; ctx.render(); },
  goMes(el, ctx) { ui.ym = el.dataset.ym; ui.view = 'mes'; ctx.render(); window.scrollTo(0, 0); },
  usarSug(el, ctx) {
    const d = mesDoc(ui.ym), ah = { ...(d.ahorro || {}) };
    huchas().forEach(h => { const s = sugerencia(h, ui.ym); if (s != null && ah[h.id] == null) ah[h.id] = s; });
    saveMes({ ...d, ahorro: ah }); toast('sugerencias aplicadas'); ctx.render();
  },
  grandeDel(el, ctx) { const d = mesDoc(ui.ym), g = [...(d.grandes || [])]; g.splice(+el.dataset.i, 1); saveMes({ ...d, grandes: g }); ctx.render(); },
  gastoDel(el, ctx) { db.del(el.dataset.id); ctx.render(); },
  huchaEdit(el, ctx) { ui.editH = el.dataset.id; ctx.render(); document.querySelector('[data-form=huchaSave]')?.scrollIntoView({ block: 'center' }); },
  huchaCancel(el, ctx) { ui.editH = null; ctx.render(); },
  huchaDel(el, ctx) { if (confirm('¿borrar esta alcancía? lo ahorrado en ella deja de contar.')) { db.del(ui.editH); ui.editH = null; ctx.render(); } },
};
const changes = {
  ...imp.changes,
  limite(el, ctx) {
    const l = { ...(M.settings().limites || {}) }; if (+el.value > 0) l[el.dataset.c] = +el.value; else delete l[el.dataset.c];
    M.saveSettings({ limites: l }); ctx.render();
  },
};
const forms = {
  ...imp.forms,
  gastoAdd(f, ctx) {
    const monto = +f.monto.value; if (!monto) return;
    db.put('gasto', { monto, cat: f.cat.value.trim().toLowerCase() || 'otros', nota: f.nota.value.trim(), date: f.date.value || todayIso() });
    toast('gasto anotado'); ctx.render(); document.querySelector('[data-form=gastoAdd] [name=monto]')?.focus();
  },
  ahorroSave(f, ctx) {
    const d = mesDoc(ui.ym), ah = {};
    huchas().forEach(h => { const v = f.elements['h_' + h.id]?.value; if (v !== '' && v != null) ah[h.id] = +v; });
    saveMes({ ...d, ahorro: ah }); toast('guardado'); ctx.render();
  },
  grandeAdd(f, ctx) { const d = mesDoc(ui.ym); saveMes({ ...d, grandes: [...(d.grandes || []), { t: f.t.value.trim(), m: +f.m.value }] }); ctx.render(); },
  huchaSave(f, ctx) {
    const v = { nombre: f.nombre.value.trim(), objetivo: f.objetivo.value ? +f.objetivo.value : null, fecha: f.fecha.value || null, inicial: +f.inicial.value || 0, color: f.color.value };
    const old = ui.editH ? db.get(ui.editH) : null;
    db.put('hucha', old ? { ...old, ...v } : { ...v, orden: huchas().length });
    ui.editH = null; toast(old ? 'guardada' : 'alcancía creada'); ctx.render();
  },
};

export default { render, actions, changes, forms, reset() { ui.ym = todayIso().slice(0, 7); ui.view = 'mes'; ui.editH = null; ui.cel = null; } };
