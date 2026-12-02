// casa (personal, espagnol du venezuela) : ce qu'il manque pour l'appart, par pièce et priorité, relié au presupuesto.
// kind `cosa` { nombre, cuarto, prioridad (1 alta · 2 media · 3 baja), precio, link, estado (idea|buscando|comprado), nota, compradoEl, pagado }
import * as db from '../db.js';
import { esc, fmt, todayIso, toast } from '../util.js';

const CUARTOS = ['sala', 'cocina', 'cuarto', 'baño', 'entrada', 'balcón', 'otro'];
const PRIO = { 1: 'alta', 2: 'media', 3: 'baja' };
const ESTADOS = [['idea', 'idea'], ['buscando', 'buscando'], ['comprado', 'comprado ✓']];
const ui = { edit: null, cuarto: '', showDone: false };
const chf0 = n => Math.round(+n || 0).toLocaleString('de-CH');
const cosas = () => db.all('cosa');

function row(c) {
  const done = c.estado === 'comprado';
  return `<div class="task ${done ? 'done' : ''}" style="--gc:#D98DAE">
    <span class="cprio p${c.prioridad || 2}" title="prioridad ${PRIO[c.prioridad || 2]}"></span>
    <span class="ttl">${esc(c.nombre)} <span class="chip">${esc(c.cuarto || 'otro')}</span>${c.link ? ` <a href="${esc(c.link)}" target="_blank" rel="noopener">ver ↗</a>` : ''}${c.nota ? `<br><span class="meta">${esc(c.nota)}</span>` : ''}</span>
    <select data-cest="${c.id}" aria-label="estado">${ESTADOS.map(([k, l]) => `<option value="${k}" ${(c.estado || 'idea') === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <span class="num" style="min-width:80px;text-align:right">${c.precio ? chf0(c.precio) + ' chf' : '—'}</span>
    <button class="ico" data-act="cEdit" data-id="${c.id}" aria-label="editar">✎</button><button class="ico" data-act="cDel" data-id="${c.id}" aria-label="borrar">×</button></div>`;
}

function render() {
  const C = cosas(), open = C.filter(c => c.estado !== 'comprado'), done = C.filter(c => c.estado === 'comprado');
  const sum = L => L.reduce((a, c) => a + (+c.precio || 0), 0);
  const e = ui.edit ? db.get(ui.edit) : null;
  const list = open.filter(c => !ui.cuarto || c.cuarto === ui.cuarto).sort((a, b) => (a.prioridad || 2) - (b.prioridad || 2) || (+a.precio || 0) - (+b.precio || 0));
  return `<h1 class="title">casa</h1><p class="subtitle">lo que falta para el apartamento · primero lo importante</p>
    <div class="grid">
      <div class="card"><div class="stat num">${chf0(sum(open.filter(c => (c.prioridad || 2) === 1)))}</div><div class="stat-label">chf · prioridad alta (${open.filter(c => (c.prioridad || 2) === 1).length})</div></div>
      <div class="card"><div class="stat num">${chf0(sum(open))}</div><div class="stat-label">chf · todo lo que falta (${open.length})</div></div>
      <div class="card"><div class="stat num">${chf0(sum(done))}</div><div class="stat-label">chf ya gastados (${done.length})</div></div></div>
    <form class="card add" data-form="cSave" style="margin-top:14px"><div class="fgrid">
      <label>qué<input type="text" name="nombre" value="${esc(e?.nombre)}" placeholder="sofá, lámpara, estante …" required></label>
      <label>dónde<select name="cuarto">${CUARTOS.map(x => `<option ${(e?.cuarto || 'sala') === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>prioridad<select name="prioridad">${[1, 2, 3].map(p => `<option value="${p}" ${(e?.prioridad || 2) === p ? 'selected' : ''}>${PRIO[p]}</option>`).join('')}</select></label>
      <label>precio (chf)<input type="number" step="5" name="precio" value="${e?.precio ?? ''}"></label>
      <label>link<input type="url" name="link" value="${esc(e?.link)}" placeholder="https://…"></label>
      <label>nota<input type="text" name="nota" value="${esc(e?.nota)}" placeholder="medidas, color, segunda mano …"></label></div>
      <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="cCancel">cancelar</button>' : ''}<button class="btn primary">${e ? 'guardar' : 'añadir'}</button></div></form>
    <div class="filters" style="margin-top:12px"><button class="${!ui.cuarto ? 'on' : ''}" data-act="cFilter" data-c="">todo</button>${CUARTOS.filter(x => open.some(c => c.cuarto === x)).map(x => `<button class="${ui.cuarto === x ? 'on' : ''}" data-act="cFilter" data-c="${x}">${x}</button>`).join('')}</div>
    ${list.map(row).join('') || '<p class="muted">nada por aquí ✿</p>'}
    <p class="muted" style="font-size:.8rem">al marcar « comprado », el monto entra en los grandes gastos del mes en presupuesto.</p>
    ${done.length ? `<h2 class="sec">comprado <small><button class="btn small" data-act="cShowDone">${ui.showDone ? 'ocultar' : 'mostrar'} (${done.length})</button></small></h2>${ui.showDone ? done.sort((a, b) => (b.compradoEl || '').localeCompare(a.compradoEl || '')).map(row).join('') : ''}` : ''}`;
}

// achat → ligne dans les grandes gastos du mois (presupuesto), retirée si on revient en arrière
function syncPresupuesto(c, bought) {
  const ym = (c.compradoEl || todayIso()).slice(0, 7);
  const d = db.all('presmes').find(x => x.ym === ym) || { ym, ahorro: {}, grandes: [] };
  const g = (d.grandes || []).filter(x => x.cosa !== c.id);
  if (bought && +c.precio) g.push({ t: 'casa · ' + c.nombre, m: +c.precio, cosa: c.id });
  db.put('presmes', { ...d, grandes: g });
}

export default {
  render,
  actions: {
    cEdit(el, ctx) { ui.edit = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
    cCancel(el, ctx) { ui.edit = null; ctx.render(); },
    cDel(el, ctx) { const c = db.get(el.dataset.id); if (!confirm('¿borrar?')) return; if (c?.estado === 'comprado') syncPresupuesto(c, false); db.del(el.dataset.id); ctx.render(); },
    cFilter(el, ctx) { ui.cuarto = el.dataset.c; ctx.render(); },
    cShowDone(el, ctx) { ui.showDone = !ui.showDone; ctx.render(); },
  },
  forms: {
    cSave(f, ctx) {
      const v = { nombre: f.nombre.value.trim(), cuarto: f.cuarto.value, prioridad: +f.prioridad.value, precio: f.precio.value ? +f.precio.value : null, link: f.link.value.trim(), nota: f.nota.value.trim() };
      const old = ui.edit ? db.get(ui.edit) : null;
      const c = old ? { ...old, ...v } : { ...v, estado: 'idea' };
      db.put('cosa', c); if (old?.estado === 'comprado') syncPresupuesto(c, true);
      ui.edit = null; toast(old ? 'guardado' : 'añadido'); ctx.render();
    },
  },
  reset() { ui.edit = null; ui.cuarto = ''; },
};

// changement d'état (select) : écouté globalement comme les autres selects de statut
document.addEventListener('change', ev => {
  const id = ev.target.dataset?.cest; if (!id) return;
  const c = db.get(id); if (!c) return;
  const was = c.estado === 'comprado', now = ev.target.value === 'comprado';
  const n = { ...c, estado: ev.target.value, compradoEl: now ? (c.compradoEl || todayIso()) : null };
  if (was && !now) syncPresupuesto(c, false);
  db.put('cosa', n); if (now && !was) { syncPresupuesto(n, true); if (+n.precio) toast('añadido a los grandes gastos del mes'); }
  document.dispatchEvent(new CustomEvent('centrale:render'));
});
