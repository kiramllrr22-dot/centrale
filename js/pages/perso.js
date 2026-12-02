// espace personal (en espagnol) : resumen, timeline, facturas, calendario & plazos, presupuesto
import * as db from '../db.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, daysTo, toast } from '../util.js';
import { calendar } from '../widgets.js';

const ui = { month: null, showPaid: false, draft: null, reading: false };
const facturas = () => db.all('factura');
const plazos = () => db.all('plazo');
const REC = [['', 'única'], ['mensual', 'mensual'], ['trimestral', 'trimestral'], ['anual', 'anual']];
const PER_MONTH = { mensual: 1, trimestral: 1 / 3, anual: 1 / 12 };
const chf = n => (Math.round((+n || 0) * 100) / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cuando = d => { const n = daysTo(d); return n < 0 ? `hace ${-n} d` : n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} d`; };
const nextDate = (d, rec) => { const x = parseIso(d); x.setMonth(x.getMonth() + { mensual: 1, trimestral: 3, anual: 12 }[rec]); return iso(x); };
const pendientes = () => facturas().filter(f => !f.pagada).sort((a, b) => (a.vence || '9').localeCompare(b.vence || '9'));
const abiertos = () => plazos().filter(p => !p.done).sort((a, b) => a.date.localeCompare(b.date));

/* ---------- resumen ---------- */
function resumen() {
  const P = pendientes(), soon = P.filter(f => f.vence && daysTo(f.vence) <= 14), late = P.filter(f => f.vence && daysTo(f.vence) < 0);
  const L = abiertos().filter(p => daysTo(p.date) <= 30);
  return `<h1 class="title">resumen</h1><p class="subtitle">lo que viene en las próximas semanas</p>
    <div class="grid-2"><div class="card"><div class="stat num">${P.length}</div><div class="stat-label">facturas pendientes${late.length ? ` · <b style="color:#C0587E">${late.length} atrasada${late.length > 1 ? 's' : ''}</b>` : ''}</div>
      <div class="stat num" style="margin-top:8px">${chf(soon.reduce((s, f) => s + (+f.monto || 0), 0))}</div><div class="stat-label">chf a pagar en 14 días</div></div>
      <div class="card"><h2 class="sec" style="margin-top:0">abrir</h2>
        <p><a class="btn primary" href="tools/timeline.html">timeline · semana y to do</a></p>
        <p class="muted" style="font-size:.85rem">tu horario de la semana y tus listas por tema, igual que antes.</p></div></div>
    <h2 class="sec">próximos 14 días · facturas</h2>${soon.map(facturaRow).join('') || '<p class="muted">nada que pagar pronto ✿</p>'}
    <h2 class="sec">próximos 30 días · plazos</h2>${L.map(plazoRow).join('') || '<p class="muted">ningún plazo cercano</p>'}`;
}

/* ---------- timeline ---------- */
function timeline() {
  return `<h1 class="title">timeline</h1><p class="subtitle">tu semana (grille, liste, cartes) y to do · <a href="tools/timeline.html">abrir en grande</a></p>
    <iframe class="tl-frame" src="tools/timeline.html" title="timeline"></iframe>`;
}

/* ---------- facturas ---------- */
function facturaRow(f) {
  const late = f.vence && !f.pagada && daysTo(f.vence) < 0;
  return `<div class="task ${f.pagada ? 'done' : ''}" style="--gc:#D98DAE"><button class="check" data-act="fPay" data-id="${f.id}" aria-label="pagada"></button>
    <span class="ttl">${esc(f.titulo)}${f.rec ? ` <span class="chip">${esc(f.rec)}</span>` : ''}${f.nota ? `<br><span class="meta">${esc(f.nota)}</span>` : ''}</span>
    <span class="meta num" ${late ? 'style="color:#C0587E;font-weight:600"' : ''}>${f.pagada ? 'pagada ' + fmt(f.pagadaEl) : f.vence ? fmt(f.vence) + ' · ' + cuando(f.vence) : 'sin fecha'}</span>
    <span class="num" style="min-width:90px;text-align:right">${esc(f.moneda || 'CHF')} ${chf(f.monto)}</span>
    <button class="ico" data-act="fEdit" data-id="${f.id}" aria-label="editar">✎</button><button class="ico" data-act="fDel" data-id="${f.id}" aria-label="borrar">×</button></div>`;
}
function facturasPage() {
  const d = ui.draft || {}, P = pendientes(), paid = facturas().filter(f => f.pagada).sort((a, b) => (b.pagadaEl || '').localeCompare(a.pagadaEl || ''));
  return `<h1 class="title">facturas</h1><p class="subtitle">${P.length} pendientes · ${chf(P.reduce((s, f) => s + (+f.monto || 0), 0))} chf</p>
    <form class="card add" data-form="fSave">
      <div class="toolbar"><label class="btn file">${ui.reading ? 'leyendo …' : 'leer un pdf o una foto'}<input type="file" accept=".pdf,image/*" data-change="fRead" hidden></label>
        <span class="muted" style="font-size:.85rem">el importe y la fecha se proponen solos : verifica antes de guardar. el archivo no se guarda.</span></div>
      <div class="fgrid">
        <label>qué<input type="text" name="titulo" value="${esc(d.titulo)}" placeholder="swisscom, seguro, alquiler …" required></label>
        <label>importe<input type="number" step="0.05" name="monto" value="${esc(d.monto)}"></label>
        <label>moneda<select name="moneda">${['CHF', 'EUR'].map(m => `<option ${(d.moneda || 'CHF') === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <label>vence el<input type="date" name="vence" value="${esc(d.vence)}"></label>
        <label>se repite<select name="rec">${REC.map(([k, l]) => `<option value="${k}" ${(d.rec || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>nota<input type="text" name="nota" value="${esc(d.nota)}" placeholder="ebill, lsv, por correo …"></label></div>
      <div class="dlg-actions">${d.id ? '<button type="button" class="btn" data-act="fCancel">cancelar</button>' : ''}<button class="btn primary">${d.id ? 'guardar' : 'añadir'}</button></div></form>
    <h2 class="sec">pendientes <small>${P.length}</small></h2>${P.map(facturaRow).join('') || '<p class="muted">todo pagado ✿</p>'}
    <p class="muted" style="font-size:.85rem">al marcar una factura que se repite, la siguiente se crea sola.</p>
    <h2 class="sec">pagadas <small><button class="btn small" data-act="fShowPaid">${ui.showPaid ? 'ocultar' : 'mostrar'} (${paid.length})</button></small></h2>
    ${ui.showPaid ? paid.slice(0, 60).map(facturaRow).join('') : ''}`;
}

/* ---------- calendario & plazos ---------- */
function plazoRow(p) {
  return `<div class="task ${p.done ? 'done' : ''}" style="--gc:#9A86C9"><button class="check" data-act="pDone" data-id="${p.id}" aria-label="hecho"></button>
    <span class="ttl">${esc(p.titulo)}${p.nota ? `<br><span class="meta">${esc(p.nota)}</span>` : ''}</span>
    <span class="meta num">${fmt(p.date)} · ${cuando(p.date)}</span><button class="ico" data-act="pDel" data-id="${p.id}" aria-label="borrar">×</button></div>`;
}
function calendarioPage() {
  const m = ui.month || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const items = [...plazos().filter(p => !p.done).map(p => ({ date: p.date, label: p.titulo, color: '#9A86C9' })),
    ...pendientes().filter(f => f.vence).map(f => ({ date: f.vence, label: f.titulo, color: '#D98DAE' }))];
  const done = plazos().filter(p => p.done).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  return `<h1 class="title">calendario & plazos</h1><p class="subtitle">plazos (violeta) y facturas (rosa). tus citas siguen en timetree.</p>
    <div class="card">${calendar(m, items, 'es')}</div>
    <h2 class="sec">plazos</h2>
    <form class="card add" data-form="pAdd"><div class="add-row"><input type="text" name="titulo" placeholder="nuevo plazo : impuestos, renovar pasaporte …" required><input type="date" name="date" required><input type="text" name="nota" placeholder="nota" style="flex:0 1 180px"><button class="btn primary">añadir</button></div></form>
    ${abiertos().map(plazoRow).join('') || '<p class="muted">ningún plazo</p>'}
    ${done.length ? `<h2 class="sec">hechos <small>${done.length}</small></h2>${done.map(plazoRow).join('')}` : ''}`;
}

/* ---------- presupuesto : vista simple a partir de las facturas ---------- */
function presupuestoPage() {
  const F = facturas(), fijos = {};
  F.filter(f => f.rec && (f.moneda || 'CHF') === 'CHF').forEach(f => { const k = f.titulo.trim().toLowerCase(); fijos[k] = { titulo: f.titulo, rec: f.rec, monto: +f.monto || 0 }; });
  const list = Object.values(fijos).sort((a, b) => b.monto * PER_MONTH[b.rec] - a.monto * PER_MONTH[a.rec]);
  const perMonth = list.reduce((s, f) => s + f.monto * PER_MONTH[f.rec], 0);
  const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return iso(d).slice(0, 7); });
  const paidBy = months.map(mo => F.filter(f => f.pagada && (f.pagadaEl || '').startsWith(mo) && (f.moneda || 'CHF') === 'CHF').reduce((s, f) => s + (+f.monto || 0), 0));
  const max = Math.max(1, ...paidBy);
  return `<h1 class="title">presupuesto</h1><p class="subtitle">calculado solo con tus facturas · sin cuentas bancarias</p>
    <div class="grid-2"><div class="card"><div class="stat num">${chf(perMonth)}</div><div class="stat-label">chf de gastos fijos por mes (facturas que se repiten)</div></div>
      <div class="card"><div class="stat num">${chf(paidBy[5])}</div><div class="stat-label">chf pagados este mes</div></div></div>
    <h2 class="sec">pagado por mes</h2><div class="card"><div class="bars">${months.map((mo, i) => `<div class="bar-col"><div class="bar" style="height:${paidBy[i] / max * 100}%" title="${chf(paidBy[i])} chf"></div><span class="num">${mo.slice(5)}|${mo.slice(2, 4)}</span></div>`).join('')}</div></div>
    <h2 class="sec">gastos fijos <small>${list.length}</small></h2>
    <div class="card" style="padding:6px 10px"><table class="entries"><tr><th>qué</th><th>ritmo</th><th>importe</th><th>por mes</th></tr>
      ${list.map(f => `<tr><td>${esc(f.titulo)}</td><td>${esc(f.rec)}</td><td class="num">${chf(f.monto)}</td><td class="num">${chf(f.monto * PER_MONTH[f.rec])}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">marca « se repite » en tus facturas para verlas aquí</td></tr>'}</table></div>`;
}

/* ---------- acciones ---------- */
const actions = {
  fPay(el, ctx) {
    const f = db.get(el.dataset.id); if (!f) return;
    if (f.pagada) { db.put('factura', { ...f, pagada: false, pagadaEl: null }); return ctx.render(); }
    db.put('factura', { ...f, pagada: true, pagadaEl: todayIso() });
    if (f.rec && f.vence) {
      const nv = nextDate(f.vence, f.rec);
      if (!facturas().some(x => x.titulo === f.titulo && x.vence === nv)) { const { id, ...rest } = f; db.put('factura', { ...rest, vence: nv, pagada: false, pagadaEl: null }); toast('siguiente factura : ' + fmt(nv)); }
    }
    ctx.render();
  },
  fEdit(el, ctx) { ui.draft = { ...db.get(el.dataset.id) }; ctx.render(); window.scrollTo(0, 0); },
  fCancel(el, ctx) { ui.draft = null; ctx.render(); },
  fDel(el, ctx) { if (confirm('¿borrar esta factura?')) { db.del(el.dataset.id); ctx.render(); } },
  fShowPaid(el, ctx) { ui.showPaid = !ui.showPaid; ctx.render(); },
  pDone(el, ctx) { const p = db.get(el.dataset.id); db.put('plazo', { ...p, done: !p.done }); ctx.render(); },
  pDel(el, ctx) { if (confirm('¿borrar este plazo?')) { db.del(el.dataset.id); ctx.render(); } },
  calMove(el, ctx) { const m = ui.month || new Date(new Date().getFullYear(), new Date().getMonth(), 1); ui.month = new Date(m.getFullYear(), m.getMonth() + +el.dataset.n, 1); ctx.render(); },
};
const forms = {
  fSave(f, ctx) {
    const v = { titulo: f.titulo.value.trim(), monto: f.monto.value ? +f.monto.value : null, moneda: f.moneda.value, vence: f.vence.value || null, rec: f.rec.value, nota: f.nota.value.trim() };
    if (!v.titulo) return;
    const old = ui.draft?.id ? db.get(ui.draft.id) : null;
    db.put('factura', old ? { ...old, ...v } : { ...v, pagada: false, pagadaEl: null });
    ui.draft = null; toast(old ? 'guardada' : 'añadida'); ctx.render();
  },
  pAdd(f, ctx) { db.put('plazo', { titulo: f.titulo.value.trim(), date: f.date.value, nota: f.nota.value.trim(), done: false }); ctx.render(); },
};
const files = {
  async fRead(file, ctx) {
    ui.reading = true; ctx.render();
    try {
      const o = await import('../ocr.js');
      let text = '';
      if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) { const r = await o.readPdf(file); text = r.text && r.text.trim().length > 40 ? r.text : await o.ocr(r.big); }
      else text = await o.ocr(await o.shrink(file));
      const p = o.parse(text);
      // date d'échéance : « zahlbar bis / échéance / fällig » si présent, sinon rien
      const due = text.match(/(zahlbar bis|fällig|f.llig am|échéance|payable jusqu|zahlungsfrist)[^\d]{0,20}(\d{1,2})[.\/](\d{1,2})[.\/](\d{2,4})/i);
      const vence = due ? `${due[4].length === 2 ? '20' + due[4] : due[4]}-${due[3].padStart(2, '0')}-${due[2].padStart(2, '0')}` : '';
      ui.draft = { ...(ui.draft || {}), titulo: ui.draft?.titulo || p.lieferant, monto: p.amount ?? '', moneda: p.currency, vence: vence || ui.draft?.vence || '' };
      toast('verifica los datos propuestos');
    } catch (e) { toast('no se pudo leer el archivo'); }
    ui.reading = false; ctx.render();
  },
};

const page = render => ({ render, actions, forms, files, reset() { ui.draft = null; } });
export const resumenPage = page(resumen);
export const timelinePage = page(timeline);
export const facturasP = page(facturasPage);
export const calendarioP = page(calendarioPage);
export const presupuestoP = page(presupuestoPage);
