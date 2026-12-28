// boda (personal, espagnol du venezuela) — tout est personnalisable ; les montants s'ajoutent plus tard.
// réglages `settings.boda` { fecha, total, adminLink } · kinds `btarea` { titulo, due, done, nota } ·
// `bpartida` { nombre, previsto, real, nota } · `bprov` { nombre, servicio, contacto, presupuesto, sena, saldoFecha, estado, nota }
// une fois la web de la boda reliée (`settings.boda.web`), tâches et budget viennent d'elle (../bodaweb.js) ; les proveedores restent ici.
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, daysTo, toast } from '../util.js';
import { saldoHucha } from './presupuesto.js';
import * as W from '../bodaweb.js';
import * as V from '../vida.js';

const ESTADOS = ['contactar', 'contactado', 'reservado', 'pagado'];
const PARTIDAS = ['lugar', 'comida y bebida', 'vestido y traje', 'fotos y video', 'música', 'decoración y flores', 'invitaciones', 'anillos', 'peinado y maquillaje', 'otros'];
// modèle : jours avant la boda (négatif = après)
const PLANTILLA = [[120, 'definir la lista de invitados'], [120, 'reservar fotógrafo'], [120, 'buscar el vestido'], [100, 'elegir la comida / catering'], [90, 'música o dj'], [90, 'enviar el link de la web a los invitados'],
  [60, 'decoración y flores'], [60, 'prueba de peinado y maquillaje'], [60, 'anillos'], [45, 'traje'], [30, 'confirmar el número de invitados'], [30, 'plan de mesas'],
  [21, 'programa del día (horarios)'], [14, 'prueba final del vestido'], [14, 'confirmar todos los proveedores'], [7, 'preparar los pagos del día'], [7, 'kit de emergencia'],
  [2, 'entregar la decoración al lugar'], [-14, 'mensajes de agradecimiento'], [-14, 'devolver lo alquilado']];
const ui = { tab: 'tareas', editP: null, editV: null, showDone: false, login: false, error: '', pasar: false, no: new Set() };
const B = () => ({ fecha: '', total: null, adminLink: '', web: false, ...(M.settings().boda || {}) });
const chf0 = n => n == null || n === '' ? '—' : Math.round(+n).toLocaleString('de-CH');
const tareas = () => (W.on() ? [...(W.datos()?.t || [])] : W.soloTide().t).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));

function etapa(due, fecha) {
  if (!due || !fecha) return 'sin fecha';
  const d = Math.round((parseIso(fecha) - parseIso(due)) / 864e5);
  return d < 0 ? 'después' : d === 0 ? 'el día' : d <= 7 ? 'la última semana' : d <= 31 ? 'el último mes' : d <= 92 ? '1 a 3 meses antes' : 'más de 3 meses antes';
}

function tareasTab(b) {
  const T = tareas(), open = T.filter(t => !t.done), done = T.filter(t => t.done);
  const grupos = ['más de 3 meses antes', '1 a 3 meses antes', 'el último mes', 'la última semana', 'el día', 'después', 'sin fecha'];
  return `<form class="card add" data-form="btAdd"><div class="add-row"><input type="text" name="titulo" placeholder="nueva tarea …" required><input type="date" name="due"><button class="btn primary">añadir</button></div></form>
    ${!T.length && !W.on() ? `<div class="card"><p>¿empezamos con una lista modelo? son ${PLANTILLA.length} tareas clásicas con fechas calculadas desde ${b.fecha ? 'el ' + fmt(b.fecha) : 'la fecha de la boda'} : después puedes cambiar, borrar o añadir lo que quieras.</p><button class="btn primary" data-act="btModelo">usar la lista modelo</button></div>` : ''}
    ${grupos.map(g => { const L = open.filter(t => etapa(t.due, b.fecha) === g); return L.length ? `<h2 class="sec">${g} <small>${L.length}</small></h2>${L.map(row).join('')}` : ''; }).join('')}
    ${done.length ? `<h2 class="sec">hecho <small><button class="btn small" data-act="btShowDone">${ui.showDone ? 'ocultar' : 'mostrar'} (${done.length})</button></small></h2>${ui.showDone ? done.map(row).join('') : ''}` : ''}`;
}
function row(t) {
  const late = !t.done && t.due && daysTo(t.due) < 0;
  return `<div class="task ${t.done ? 'done' : ''} ${late ? 'late' : ''}" style="--gc:#D98DAE"><button class="check" data-act="btDone" data-id="${t.id}" aria-label="hecho"></button>
    <input class="ttl-edit plain" data-edit="btTitulo" data-id="${t.id}" value="${esc(t.titulo)}" aria-label="tarea">
    <input type="date" class="mini-date" data-edit="btDue" data-id="${t.id}" value="${esc(t.due || '')}" aria-label="fecha">${t.cat ? `<span class="chip bw-cat">${esc(W.CAT[t.cat] || t.cat)}</span>` : ''}
    <button class="ico" data-act="btDel" data-id="${t.id}" aria-label="borrar">×</button></div>`;
}

/* ---------- web de la boda ---------- */
const chf = n => chf0(n) + ' chf';
const link = (b, tab) => esc((b.adminLink || W.ADMIN).split('#')[0] + '#' + tab);
const regalo = si => `<svg viewBox="0 0 26 26" class="${si ? 'si' : ''}"><rect x="3" y="10" width="20" height="13" rx="2.5"/><path d="M13 10v13M13 10C9 3 4 7 13 10C22 7 17 3 13 10"/></svg>`;
const login = () => `<form class="card es-login" data-form="bwLogin"><p>conéctate con tu cuenta de administración de la web (la misma de los coulisses de vida). la contraseña no se guarda en tide.</p>
    <div><input type="email" name="e" placeholder="correo" autocomplete="username" required aria-label="correo"><input type="password" name="p" placeholder="contraseña" autocomplete="current-password" required aria-label="contraseña"><button class="btn primary">conectar</button>${W.on() ? '' : '<button type="button" class="btn" data-act="bwNo">cancelar</button>'}</div>${ui.error ? `<p class="warn">${esc(ui.error)}</p>` : ''}</form>`;
// el viaje : una curva con un punto en el lugar donde va el dinero
function viaje(p) {
  const pt = t => [(1 - t) ** 2 * 10 + 2 * t * (1 - t) * 100 + t * t * 190, (1 - t) ** 2 * 60 - 40 * t * (1 - t) + t * t * 60];
  const arco = (t, col) => `<polyline points="${[...Array(41)].map((_, i) => pt(t * i / 40).map(n => n.toFixed(1)).join()).join(' ')}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`;
  const [x, y] = pt(p);
  return `<svg viewBox="0 0 200 72" class="bw-v" aria-hidden="true">${arco(1, 'var(--acc-pale)')}${p ? arco(p, 'var(--acc)') : ''}<circle cx="${x}" cy="${y}" r="8" fill="var(--acc-fonce)"/></svg>`;
}
function webCards(b) {
  const w = W.datos(), e = W.estado();
  if (!W.on()) return ui.login ? login() : `<div class="card bw-con"><span><b>conecta la web de la boda</b><br><small class="muted">respuestas, regalos, tareas y presupuesto que compartes con dan. tide solo pide totales : nunca nombres ni mensajes de los invitados.</small></span><button class="btn primary" data-act="bwConectar">conectar</button></div>${ui.error ? `<p class="warn">${esc(ui.error)}</p>` : ''}`;
  if (!w) return e.login ? login() : `<p class="muted">${e.error ? `no pude leer la web : ${esc(e.error)} <button class="btn small" data-act="bwYa">probar otra vez</button>` : 'leyendo la web …'}</p>`;
  const { r, g, v } = w, base = Math.max(r.previstos, r.personas), p = base ? r.personas / base : 0, c = 2 * Math.PI * 46, nuevas = W.nuevas();
  return `${e.login ? login() : ''}<div class="bw">
    <div class="card"><div class="re-h"><h2>respuestas</h2>${nuevas ? `<button class="bw-new" data-act="bwVisto" title="marcar como vistas">${nuevas} ${nuevas > 1 ? 'nuevas' : 'nueva'} ✓</button>` : ''}</div>
      <div class="re-row"><svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46" fill="none" stroke="var(--acc-pale)" stroke-width="13"/>${p ? `<circle cx="60" cy="60" r="46" fill="none" stroke="var(--acc)" stroke-width="13" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 60 60)"/>` : ''}<text x="60" y="69" text-anchor="middle" font-size="26" fill="var(--encre)" font-family="inherit">${r.personas}</text></svg>
      <div><div class="re-big">vienen ${r.personas}${r.previstos ? ' de ' + r.previstos : ''}</div><div class="bw-leg"><span><i style="background:var(--acc)"></i>${r.si} ${r.si === 1 ? 'respuesta' : 'respuestas'} : sí</span><span><i style="background:#9A86C9"></i>${r.no} ${r.no === 1 ? 'respuesta : no puede' : 'respuestas : no pueden'}</span><span><i style="background:#E8B98A"></i>${r.dietas} con dieta o alergia</span></div></div></div></div>
    <div class="card"><div class="re-h"><h2>regalos</h2></div>${g.total && g.total <= 24 ? `<div class="bw-g" aria-hidden="true">${[...Array(g.total)].map((_, i) => regalo(i < g.elegidos)).join('')}</div>` : ''}<div class="re-big">${g.total ? `${g.elegidos} de ${g.total}` : '—'}</div><small class="muted">${g.total ? 'ya elegidos' : 'todavía no hay regalos en la lista'}</small></div>
    ${v.hay ? `<div class="card"><div class="re-h"><h2>viaje</h2></div>${v.meta ? viaje(Math.min(1, v.total / v.meta)) : ''}<div class="re-big">${chf(v.total)}</div><small class="muted">prometidos${v.meta ? ', de ' + chf0(v.meta) : ''}</small></div>` : ''}</div>
    <p class="muted bw-pie">${e.error ? '<b class="warn">sin conexión con la web</b> · ' : ''}leído ${W.hace()} <button class="btn small" data-act="bwYa" aria-label="leer otra vez">↻</button> · <a href="${link(b, 'rsvps')}" target="_blank" rel="noopener">ver los nombres en la web ↗</a></p>`;
}
// lo que está solo en tide → a la web, elegido por kira
function pasarCard() {
  if (!W.on() || !W.datos()) return '';
  const { t, p } = W.soloTide(), n = t.length + p.length; if (!n) return '';
  if (!ui.pasar) return `<div class="card bw-con"><span><b>${n} ${n > 1 ? 'cosas están' : 'cosa está'} solo en tide</b><br><small class="muted">${[t.length && `tareas : ${t.length}`, p.length && `partidas del presupuesto : ${p.length}`].filter(Boolean).join(' · ')}. dan no las ve.</small></span><button class="btn" data-act="bwPasar">elegir cuáles pasar</button></div>`;
  const li = (x, txt) => `<label><input type="checkbox" data-change="bwMarca" data-id="${x.id}" ${ui.no.has(x.id) ? '' : 'checked'}> <span>${esc(txt)}${W.yaEsta(x) ? ' <small class="warn">ya hay una igual en la web</small>' : ''}</span></label>`;
  return `<div class="card"><h2 class="bw-t">¿qué pasamos a la web?</h2><p class="muted">quita las que ya están en la web con otro nombre, por ejemplo en francés. dan verá las que pases.</p>
    <div class="bw-lista">${t.map(x => li(x, x.titulo + (x.due ? ' · ' + fmt(x.due) : '') + (x.done ? ' ✓' : ''))).join('')}${p.map(x => li(x, `partida · ${x.nombre}${x.previsto ? ' · ' + chf0(x.previsto) : ''}${x.real ? ` (gastado ${chf0(x.real)})` : ''}`)).join('')}</div>
    <div class="dlg-actions"><button class="btn" data-act="bwPasar">cerrar</button><button class="btn" data-act="bwOcultar">ocultar las no marcadas</button><button class="btn primary" data-act="bwPasarYa">pasar las marcadas</button></div></div>`;
}
function presupuestoWeb(b) {
  const w = W.datos(); if (!w) return '';
  const { total, gastado, recibido, cats } = w.p, prev = cats.reduce((a, c) => a + c.previsto, 0), hucha = db.all('hucha').find(h => h.nombre.trim().toLowerCase() === 'boda');
  const K = [[total, 'presupuesto total'], [gastado, 'gastado'], [recibido, 'dinero recibido'], [total - gastado + recibido, 'queda']]; if (hucha) K.push([saldoHucha(hucha), 'en la alcancía « boda »']);
  return `<div class="grid">${K.map(([n, l]) => `<div class="card"><div class="stat num">${chf0(n)}</div><div class="stat-label">${l}</div></div>`).join('')}</div>
    <div class="card bw-cats">${cats.map(c => { const de = c.gastado > c.previsto; return `<div><span>${esc(c.nombre)}</span><div class="progress"><i style="width:${c.previsto ? Math.min(100, c.gastado / c.previsto * 100) : c.gastado ? 100 : 0}%${de ? ';background:#C0587E' : ''}"></i></div><small class="num ${de ? 'warn' : 'muted'}">${chf0(c.gastado)} / ${chf0(c.previsto)}</small></div>`; }).join('') || '<p class="muted">todavía no hay partidas en la web</p>'}
      <p class="muted">previsto en total : ${chf(prev)} · <a href="${link(b, 'plan-budget')}" target="_blank" rel="noopener">cambiar en la web ↗</a></p></div>`;
}

function presupuestoTab(b) {
  if (W.on()) return presupuestoWeb(b);
  const P = W.soloTide().p.sort((x, y) => (x.orden ?? 99) - (y.orden ?? 99));
  const prev = P.reduce((a, p) => a + (+p.previsto || 0), 0), real = P.reduce((a, p) => a + (+p.real || 0), 0);
  const hucha = db.all('hucha').find(h => h.nombre.trim().toLowerCase() === 'boda'), ahorrado = hucha ? saldoHucha(hucha) : null;
  return `<div class="grid">
      <div class="card"><div class="stat num">${chf0(b.total)}</div><div class="stat-label">presupuesto total${b.total ? '' : ' · <i>por definir</i>'}</div></div>
      <div class="card"><div class="stat num">${chf0(prev)}</div><div class="stat-label">previsto por partidas</div></div>
      <div class="card"><div class="stat num">${chf0(real)}</div><div class="stat-label">gastado de verdad</div></div>
      ${ahorrado != null ? `<div class="card"><div class="stat num">${chf0(ahorrado)}</div><div class="stat-label">en la alcancía « boda »</div></div>` : ''}</div>
    <div class="card" style="margin-top:14px;padding:6px 10px;overflow-x:auto"><table class="entries"><tr><th>partida</th><th>previsto</th><th>real</th><th>nota</th><th></th></tr>
      ${P.map(p => `<tr><td><input class="plain" data-edit="bpNombre" data-id="${p.id}" value="${esc(p.nombre)}" aria-label="partida"></td>
        <td><input class="plain num" type="number" step="10" data-edit="bpPrevisto" data-id="${p.id}" value="${p.previsto ?? ''}" placeholder="—" aria-label="previsto"></td>
        <td><input class="plain num" type="number" step="10" data-edit="bpReal" data-id="${p.id}" value="${p.real ?? ''}" placeholder="—" aria-label="real"></td>
        <td><input class="plain" data-edit="bpNota" data-id="${p.id}" value="${esc(p.nota)}" placeholder="…" aria-label="nota"></td>
        <td><button class="ico" data-act="bpDel" data-id="${p.id}" aria-label="borrar">×</button></td></tr>`).join('')}
    </table>
    <form data-form="bpAdd" class="add-row" style="margin:8px 0"><input type="text" name="nombre" placeholder="+ partida" required><button class="btn small">añadir</button>${P.length ? '' : '<button type="button" class="btn small" data-act="bpModelo">partidas modelo</button>'}</form></div>
    <p class="muted" style="font-size:.85rem">los montos se escriben directo en la tabla, cuando los tengas. ${hucha ? '' : 'crea una alcancía « boda » en presupuesto para ver aquí lo que llevas ahorrado.'}</p>`;
}

function provTab() {
  const V = db.all('bprov'), e = ui.editV ? db.get(ui.editV) : null;
  return `<form class="card add" data-form="bvSave"><div class="fgrid">
      <label>nombre<input type="text" name="nombre" value="${esc(e?.nombre)}" required></label>
      <label>servicio<input type="text" name="servicio" value="${esc(e?.servicio)}" placeholder="fotos, catering …"></label>
      <label>contacto<input type="text" name="contacto" value="${esc(e?.contacto)}" placeholder="tel, mail, web"></label>
      <label>presupuesto (chf)<input type="number" step="10" name="presupuesto" value="${e?.presupuesto ?? ''}"></label>
      <label>seña pagada<input type="number" step="10" name="sena" value="${e?.sena ?? ''}"></label>
      <label>saldo a pagar el<input type="date" name="saldoFecha" value="${esc(e?.saldoFecha || '')}"></label>
      <label>estado<select name="estado">${ESTADOS.map(s => `<option ${(e?.estado || 'contactar') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label>nota<input type="text" name="nota" value="${esc(e?.nota)}"></label></div>
      <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="bvCancel">cancelar</button>' : ''}<button class="btn primary">${e ? 'guardar' : 'añadir'}</button></div></form>
    ${V.map(v => `<div class="task" style="--gc:#D98DAE"><span class="chip">${esc(v.estado || 'contactar')}</span>
      <span class="ttl"><b>${esc(v.nombre)}</b>${v.servicio ? ` · ${esc(v.servicio)}` : ''}${v.contacto ? `<br><span class="meta">${esc(v.contacto)}</span>` : ''}</span>
      <span class="meta num">${v.presupuesto ? chf0(v.presupuesto) + ' chf' : ''}${v.sena ? ` · seña ${chf0(v.sena)}` : ''}${v.saldoFecha ? ` · saldo ${fmt(v.saldoFecha)}` : ''}</span>
      <button class="ico" data-act="bvEdit" data-id="${v.id}" aria-label="editar">✎</button><button class="ico" data-act="bvDel" data-id="${v.id}" aria-label="borrar">×</button></div>`).join('') || '<p class="muted">ningún proveedor todavía</p>'}`;
}

function ajustesTab(b) {
  return `<form class="card" data-form="bAjustes"><div class="fgrid">
      <label>fecha de la boda<input type="date" name="fecha" value="${esc(b.fecha)}"></label>
      ${W.on() ? '' : `<label>presupuesto total (chf)<input type="number" step="100" name="total" value="${b.total ?? ''}" placeholder="más tarde"></label>`}
      <label>link de la administración de la web<input type="url" name="adminLink" value="${esc(b.adminLink)}" placeholder="https://…"></label></div>
      <div class="dlg-actions"><button class="btn primary">guardar</button></div></form>
    ${W.on() ? '<div class="card bw-con"><span><b>web de la boda conectada</b><br><small class="muted">las tareas y el presupuesto son los de la web, compartidos con dan.</small></span><button class="btn" data-act="bwQuitar">desconectar de tide</button></div>' : ''}
    <p class="muted" style="font-size:.85rem">esta página de tide solo la ves tú. dan ve las tareas y el presupuesto en la web.</p>`;
}

function render() {
  W.refresca();
  const b = B(), d = b.fecha ? daysTo(b.fecha) : null, T = tareas(), open = T.filter(t => !t.done);
  const TABS = [['tareas', 'tareas'], ['presupuesto', 'presupuesto'], ['proveedores', 'proveedores'], ['ajustes', 'ajustes']];
  return `<h1 class="title">boda</h1><p class="subtitle">${d === null ? 'pon la fecha en « ajustes »' : d > 0 ? `faltan <b>${d}</b> días · ${fmt(b.fecha)}` : d === 0 ? '¡hoy es el día! ✿' : `fue el ${fmt(b.fecha)} ✿`} · ${open.length} tareas abiertas
      ${b.adminLink ? ` · <a href="${esc(b.adminLink)}" target="_blank" rel="noopener">web de la boda ↗</a>` : ''}</p>
    ${webCards(b)}
    <div class="filters">${TABS.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="bTab" data-v="${k}">${l}</button>`).join('')}</div>
    ${ui.tab === 'tareas' || ui.tab === 'presupuesto' ? pasarCard() : ''}
    ${ui.tab === 'tareas' ? tareasTab(b) : ui.tab === 'presupuesto' ? presupuestoTab(b) : ui.tab === 'proveedores' ? provTab() : ajustesTab(b)}`;
}

async function conecta(ctx) { M.saveSettings({ boda: { ...B(), web: true } }); ui.login = false; ui.error = ''; await W.refresca(true); ctx.render(); }

export default {
  render,
  actions: {
    bTab(el, ctx) { ui.tab = el.dataset.v; ctx.render(); },
    btModelo(el, ctx) { const f = B().fecha; if (!f) return toast('primero pon la fecha en « ajustes »'); PLANTILLA.forEach(([n, t]) => db.put('btarea', { titulo: t, due: iso(addDays(parseIso(f), -n)), done: false })); toast('lista modelo añadida ✿'); ctx.render(); },
    async bwConectar(el, ctx) {
      el.disabled = true; ui.error = '';
      try { if (await V.conectada()) return conecta(ctx); ui.login = true; } catch (e) { ui.error = e.message; }
      ctx.render(); document.querySelector('[data-form=bwLogin] [name=e]')?.focus();
    },
    bwNo(el, ctx) { ui.login = false; ui.error = ''; ctx.render(); },
    async bwYa(el, ctx) { el.disabled = true; await W.refresca(true); ctx.render(); },
    bwVisto(el, ctx) { W.visto(); ctx.render(); },
    bwQuitar(el, ctx) { M.saveSettings({ boda: { ...B(), web: false } }); W.olvida(); ctx.render(); },
    bwPasar(el, ctx) { ui.pasar = !ui.pasar; ui.no = new Set(Object.values(W.soloTide()).flat().filter(W.yaEsta).map(x => x.id)); ctx.render(); },
    bwOcultar(el, ctx) { Object.values(W.soloTide()).flat().filter(x => ui.no.has(x.id)).forEach(W.esconde); ctx.render(); },
    async bwPasarYa(el, ctx) {
      const { t, p } = W.soloTide(), si = L => L.filter(x => !ui.no.has(x.id)); if (!si(t).length && !si(p).length) return toast('no hay nada marcado');
      el.disabled = true;
      try { const n = await W.pasa(si(t), si(p)); toast(`${n} ${n > 1 ? 'cosas pasadas' : 'cosa pasada'} a la web ✿`); ui.pasar = false; } catch (e) { toast('no se pasó todo : ' + e.message, 6000); }
      await W.refresca(true); ctx.render();
    },
    btDone(el, ctx) { const w = W.esWeb(el.dataset.id); if (w) return W.cambia(w.id, { done: !w.done }, ctx.render); const t = db.get(el.dataset.id); db.put('btarea', { ...t, done: !t.done }); ctx.render(); },
    btDel(el, ctx) { if (W.esWeb(el.dataset.id)) { if (confirm('¿borrar esta tarea también para dan?')) W.borra(el.dataset.id, ctx.render); return; } db.del(el.dataset.id); ctx.render(); },
    btShowDone(el, ctx) { ui.showDone = !ui.showDone; ctx.render(); },
    bpDel(el, ctx) { if (confirm('¿borrar esta partida?')) { db.del(el.dataset.id); ctx.render(); } },
    bpModelo(el, ctx) { PARTIDAS.forEach((n, i) => db.put('bpartida', { nombre: n, previsto: null, real: null, nota: '', orden: i })); ctx.render(); },
    bvEdit(el, ctx) { ui.editV = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
    bvCancel(el, ctx) { ui.editV = null; ctx.render(); },
    bvDel(el, ctx) { if (confirm('¿borrar este proveedor?')) { db.del(el.dataset.id); ctx.render(); } },
  },
  changes: { bwMarca(el) { ui.no[el.checked ? 'delete' : 'add'](el.dataset.id); } },
  forms: {
    async bwLogin(f, ctx) {
      f.querySelector('.primary').disabled = true; ui.error = '';
      try { await V.entrar(f.e.value.trim(), f.p.value); await conecta(ctx); } catch (e) { ui.error = e.message; ctx.render(); }
    },
    async btAdd(f, ctx) {
      if (W.on()) {
        const b = f.querySelector('button'); b.disabled = true;
        try { await W.anade(f.titulo.value.trim(), f.due.value || null); ctx.render(); } catch (e) { b.disabled = false; toast('no se guardó en la web : ' + e.message, 6000); }
        return;
      }
      db.put('btarea', { titulo: f.titulo.value.trim(), due: f.due.value || null, done: false }); ctx.render();
    },
    bpAdd(f, ctx) { db.put('bpartida', { nombre: f.nombre.value.trim(), previsto: null, real: null, nota: '', orden: db.all('bpartida').length }); ctx.render(); },
    bvSave(f, ctx) {
      const n = x => x === '' ? null : +x;
      const v = { nombre: f.nombre.value.trim(), servicio: f.servicio.value.trim(), contacto: f.contacto.value.trim(), presupuesto: n(f.presupuesto.value), sena: n(f.sena.value), saldoFecha: f.saldoFecha.value || null, estado: f.estado.value, nota: f.nota.value.trim() };
      const old = ui.editV ? db.get(ui.editV) : null; db.put('bprov', old ? { ...old, ...v } : v); ui.editV = null; ctx.render();
    },
    bAjustes(f, ctx) { M.saveSettings({ boda: { ...B(), fecha: f.fecha.value || B().fecha, total: !f.total ? B().total : f.total.value ? +f.total.value : null, adminLink: f.adminLink.value.trim() } }); toast('guardado'); ctx.render(); },
  },
  edits: {
    commit(el, ctx) {
      const id = el.dataset.id, k = el.dataset.edit, w = W.esWeb(id);
      if (w) {
        const c = k === 'btDue' ? 'due' : 'titulo', v = el.value.trim() || null;
        if ((c === 'titulo' && !v) || v === w[c]) { el.value = w[c] || ''; return; }
        return W.cambia(id, { [c]: v }, () => { if (!W.escribiendo()) ctx.render(); });
      }
      const x = db.get(id); if (!x) return;
      const map = { btTitulo: ['btarea', 'titulo', v => v.trim()], btDue: ['btarea', 'due', v => v || null], bpNombre: ['bpartida', 'nombre', v => v.trim()], bpPrevisto: ['bpartida', 'previsto', v => v === '' ? null : +v], bpReal: ['bpartida', 'real', v => v === '' ? null : +v], bpNota: ['bpartida', 'nota', v => v] }[k];
      if (!map) return; const val = map[2](el.value); if ((map[1] === 'titulo' || map[1] === 'nombre') && !val) return; if (x[map[1]] === val) return; db.put(map[0], { ...x, [map[1]]: val });
    },
  },
  reset() { ui.editV = null; ui.login = false; ui.error = ''; ui.pasar = false; },
};
