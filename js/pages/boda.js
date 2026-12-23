// boda (personal, espagnol du venezuela) — tout est personnalisable ; les montants s'ajoutent plus tard.
// réglages `settings.boda` { fecha, total, adminLink } · kinds `btarea` { titulo, due, done, nota } ·
// `bpartida` { nombre, previsto, real, nota } · `bprov` { nombre, servicio, contacto, presupuesto, sena, saldoFecha, estado, nota }
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, daysTo, toast } from '../util.js';
import { saldoHucha } from './presupuesto.js';

const ESTADOS = ['contactar', 'contactado', 'reservado', 'pagado'];
const PARTIDAS = ['lugar', 'comida y bebida', 'vestido y traje', 'fotos y video', 'música', 'decoración y flores', 'invitaciones', 'anillos', 'peinado y maquillaje', 'otros'];
// modèle : jours avant la boda (négatif = après)
const PLANTILLA = [[120, 'definir la lista de invitados'], [120, 'reservar fotógrafo'], [120, 'buscar el vestido'], [100, 'elegir la comida / catering'], [90, 'música o dj'], [90, 'enviar el link de la web a los invitados'],
  [60, 'decoración y flores'], [60, 'prueba de peinado y maquillaje'], [60, 'anillos'], [45, 'traje'], [30, 'confirmar el número de invitados'], [30, 'plan de mesas'],
  [21, 'programa del día (horarios)'], [14, 'prueba final del vestido'], [14, 'confirmar todos los proveedores'], [7, 'preparar los pagos del día'], [7, 'kit de emergencia'],
  [2, 'entregar la decoración al lugar'], [-14, 'mensajes de agradecimiento'], [-14, 'devolver lo alquilado']];
const ui = { tab: 'tareas', editP: null, editV: null, showDone: false };
const B = () => ({ fecha: '', total: null, adminLink: '', ...(M.settings().boda || {}) });
const chf0 = n => n == null || n === '' ? '—' : Math.round(+n).toLocaleString('de-CH');
const tareas = () => db.all('btarea').sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));

function etapa(due, fecha) {
  if (!due || !fecha) return 'sin fecha';
  const d = Math.round((parseIso(fecha) - parseIso(due)) / 864e5);
  return d < 0 ? 'después' : d === 0 ? 'el día' : d <= 7 ? 'la última semana' : d <= 31 ? 'el último mes' : d <= 92 ? '1 a 3 meses antes' : 'más de 3 meses antes';
}

function tareasTab(b) {
  const T = tareas(), open = T.filter(t => !t.done), done = T.filter(t => t.done);
  const grupos = ['más de 3 meses antes', '1 a 3 meses antes', 'el último mes', 'la última semana', 'el día', 'después', 'sin fecha'];
  return `<form class="card add" data-form="btAdd"><div class="add-row"><input type="text" name="titulo" placeholder="nueva tarea …" required><input type="date" name="due"><button class="btn primary">añadir</button></div></form>
    ${!T.length ? `<div class="card"><p>¿empezamos con una lista modelo? son ${PLANTILLA.length} tareas clásicas con fechas calculadas desde ${b.fecha ? 'el ' + fmt(b.fecha) : 'la fecha de la boda'} : después puedes cambiar, borrar o añadir lo que quieras.</p><button class="btn primary" data-act="btModelo">usar la lista modelo</button></div>` : ''}
    ${grupos.map(g => { const L = open.filter(t => etapa(t.due, b.fecha) === g); return L.length ? `<h2 class="sec">${g} <small>${L.length}</small></h2>${L.map(row).join('')}` : ''; }).join('')}
    ${done.length ? `<h2 class="sec">hecho <small><button class="btn small" data-act="btShowDone">${ui.showDone ? 'ocultar' : 'mostrar'} (${done.length})</button></small></h2>${ui.showDone ? done.map(row).join('') : ''}` : ''}`;
}
function row(t) {
  const late = !t.done && t.due && daysTo(t.due) < 0;
  return `<div class="task ${t.done ? 'done' : ''} ${late ? 'late' : ''}" style="--gc:#D98DAE"><button class="check" data-act="btDone" data-id="${t.id}" aria-label="hecho"></button>
    <input class="ttl-edit plain" data-edit="btTitulo" data-id="${t.id}" value="${esc(t.titulo)}" aria-label="tarea">
    <input type="date" class="mini-date" data-edit="btDue" data-id="${t.id}" value="${esc(t.due || '')}" aria-label="fecha">
    <button class="ico" data-act="btDel" data-id="${t.id}" aria-label="borrar">×</button></div>`;
}

function presupuestoTab(b) {
  const P = db.all('bpartida').sort((x, y) => (x.orden ?? 99) - (y.orden ?? 99));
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
      <label>presupuesto total (chf)<input type="number" step="100" name="total" value="${b.total ?? ''}" placeholder="más tarde"></label>
      <label>link de la administración de la web<input type="url" name="adminLink" value="${esc(b.adminLink)}" placeholder="https://…"></label></div>
      <div class="dlg-actions"><button class="btn primary">guardar</button></div></form>
    <p class="muted" style="font-size:.85rem">por ahora solo tú ves esta página. el acceso para dan se puede añadir más tarde.</p>`;
}

function render() {
  const b = B(), d = b.fecha ? daysTo(b.fecha) : null, T = tareas(), open = T.filter(t => !t.done);
  const TABS = [['tareas', 'tareas'], ['presupuesto', 'presupuesto'], ['proveedores', 'proveedores'], ['ajustes', 'ajustes']];
  return `<h1 class="title">boda</h1><p class="subtitle">${d === null ? 'pon la fecha en « ajustes »' : d > 0 ? `faltan <b>${d}</b> días · ${fmt(b.fecha)}` : d === 0 ? '¡hoy es el día! ✿' : `fue el ${fmt(b.fecha)} ✿`} · ${open.length} tareas abiertas
      ${b.adminLink ? ` · <a href="${esc(b.adminLink)}" target="_blank" rel="noopener">web de la boda ↗</a>` : ''}</p>
    <div class="filters">${TABS.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="bTab" data-v="${k}">${l}</button>`).join('')}</div>
    ${ui.tab === 'tareas' ? tareasTab(b) : ui.tab === 'presupuesto' ? presupuestoTab(b) : ui.tab === 'proveedores' ? provTab() : ajustesTab(b)}`;
}

export default {
  render,
  actions: {
    bTab(el, ctx) { ui.tab = el.dataset.v; ctx.render(); },
    btModelo(el, ctx) { const f = B().fecha; if (!f) return toast('primero pon la fecha en « ajustes »'); PLANTILLA.forEach(([n, t]) => db.put('btarea', { titulo: t, due: iso(addDays(parseIso(f), -n)), done: false })); toast('lista modelo añadida ✿'); ctx.render(); },
    btDone(el, ctx) { const t = db.get(el.dataset.id); db.put('btarea', { ...t, done: !t.done }); ctx.render(); },
    btDel(el, ctx) { db.del(el.dataset.id); ctx.render(); },
    btShowDone(el, ctx) { ui.showDone = !ui.showDone; ctx.render(); },
    bpDel(el, ctx) { if (confirm('¿borrar esta partida?')) { db.del(el.dataset.id); ctx.render(); } },
    bpModelo(el, ctx) { PARTIDAS.forEach((n, i) => db.put('bpartida', { nombre: n, previsto: null, real: null, nota: '', orden: i })); ctx.render(); },
    bvEdit(el, ctx) { ui.editV = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
    bvCancel(el, ctx) { ui.editV = null; ctx.render(); },
    bvDel(el, ctx) { if (confirm('¿borrar este proveedor?')) { db.del(el.dataset.id); ctx.render(); } },
  },
  forms: {
    btAdd(f, ctx) { db.put('btarea', { titulo: f.titulo.value.trim(), due: f.due.value || null, done: false }); ctx.render(); },
    bpAdd(f, ctx) { db.put('bpartida', { nombre: f.nombre.value.trim(), previsto: null, real: null, nota: '', orden: db.all('bpartida').length }); ctx.render(); },
    bvSave(f, ctx) {
      const n = x => x === '' ? null : +x;
      const v = { nombre: f.nombre.value.trim(), servicio: f.servicio.value.trim(), contacto: f.contacto.value.trim(), presupuesto: n(f.presupuesto.value), sena: n(f.sena.value), saldoFecha: f.saldoFecha.value || null, estado: f.estado.value, nota: f.nota.value.trim() };
      const old = ui.editV ? db.get(ui.editV) : null; db.put('bprov', old ? { ...old, ...v } : v); ui.editV = null; ctx.render();
    },
    bAjustes(f, ctx) { M.saveSettings({ boda: { ...B(), fecha: f.fecha.value || B().fecha, total: f.total.value ? +f.total.value : null, adminLink: f.adminLink.value.trim() } }); toast('guardado'); ctx.render(); },
  },
  edits: {
    commit(el) {
      const id = el.dataset.id, k = el.dataset.edit, x = db.get(id); if (!x) return;
      const map = { btTitulo: ['btarea', 'titulo', v => v.trim()], btDue: ['btarea', 'due', v => v || null], bpNombre: ['bpartida', 'nombre', v => v.trim()], bpPrevisto: ['bpartida', 'previsto', v => v === '' ? null : +v], bpReal: ['bpartida', 'real', v => v === '' ? null : +v], bpNota: ['bpartida', 'nota', v => v] }[k];
      if (!map) return; const val = map[2](el.value); if ((map[1] === 'titulo' || map[1] === 'nombre') && !val) return; if (x[map[1]] === val) return; db.put(map[0], { ...x, [map[1]]: val });
    },
  },
  reset() { ui.editV = null; },
};
