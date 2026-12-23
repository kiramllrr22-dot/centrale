import * as db from '../db.js';
import * as A from '../arbeit.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, daysTo, iso, addDays, today, todayIso, shortOdoo, INTERN, EVENT_COLORS, parseIso, mondayOf, local } from '../util.js';
import { projectSelect, readProject, projFilter } from './zeit.js';
import * as AB from './ablauf.js';

// couleur stable pour un projet odoo sans event
const projColor = p => EVENT_COLORS[[...p].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % EVENT_COLORS.length];
const evOf = t => M.evById(t.event) || M.eventForProject(t.project);
// groupe d'une tâche : son event, sinon son projet odoo, sinon intern
const groupKey = t => evOf(t)?.id || (M.serieForProject(t.project) ? 's:' + M.serieForProject(t.project).id : null) || (t.project && t.project !== INTERN ? 'p:' + t.project : null);

const FILTERS = [['alle', 'alle'], ['heute', 'heute'], ['woche', 'diese woche'], ['dringend', 'dringend'], ['ueberfaellig', 'überfällig'], ['someday', 'someday'], ['erledigt', 'erledigt']];
const ui = { filter: 'alle', editing: null, full: null, view: local.get('tkView', 'jetzt'), add: local.get('tkAdd', 'schnell') };
// après « erhalten » : l'ancien titre et l'échéance d'origine, en petit
const prevTxt = t => t.prev && (t.prev.title || t.prev.due) ? `<small class="tk-prev">${[t.prev.title && 'vorher : ' + esc(t.prev.title), t.prev.due && 'frist ' + fmt(t.prev.due)].filter(Boolean).join(' · ')}</small>` : '';

/* ---------- vue « jetzt » : les tâches lointaines dorment jusqu'à X jours avant leur date ---------- */
const H = () => +(M.settings().taskHorizon || 14);
const showFrom = t => t.due ? iso(addDays(parseIso(t.due), -(t.lead ?? H()))) : null; // jour où elle apparaît
const awake = t => !t.due || showFrom(t) <= todayIso();
const groupOf = t => { const ev = evOf(t), se = !ev && M.serieForProject(t.project);
  return ev ? { name: ev.name, color: ev.color } : se ? { name: se.name, color: se.color } : t.project && t.project !== INTERN ? { name: shortOdoo(t.project), color: projColor(t.project) } : { name: 'intern', color: '#B8B2BE' }; };
// ligne compacte : coche, titre, pastille de la course, boutons au survol
function rowC(t) {
  const g = groupOf(t), done = M.isDone(t);
  const title = ui.editing === t.id ? `<input type="text" class="ttl-edit" data-edit="${t.id}" value="${esc(t.title)}" aria-label="titel">`
    : `<span class="ttl" data-act="editTask" data-id="${t.id}" title="${esc(t.title)}">${esc(t.title)}${prevTxt(t)}</span>`;
  return `<div class="task tk-c ${done ? 'done' : ''}" style="--gc:${g.color}"><button class="check" data-act="checkTask" data-id="${t.id}" aria-label="erledigt"></button>${title}
    ${t.vorOrt ? '<span class="tag jaune">vor ort</span>' : ''}${t.prio === 'dringend' ? '<span class="tag rouge">!</span>' : ''}<span class="pill-ev" style="--pc:${g.color}">${esc(g.name)}</span>
    <span class="tk-acts"><button class="ico" data-act="taskWait" data-id="${t.id}" title="ich warte auf jemanden" aria-label="wartet auf">⏳</button><button class="ico" data-act="fullTask" data-id="${t.id}" title="bearbeiten" aria-label="bearbeiten">✎</button><button class="ico" data-act="playTask" data-id="${t.id}" title="timer starten" aria-label="timer starten">▶</button><button class="ico" data-act="delTask" data-id="${t.id}" title="löschen" aria-label="löschen">✕</button></span></div>${ui.full === t.id ? taskForm(t) : ''}`;
}
function jetzt(all) {
  const td = todayIso(), sun = iso(addDays(mondayOf(today()), 6)), sun2 = iso(addDays(mondayOf(today()), 13));
  const open = all.filter(t => !t.rec && !t.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || (b.prio === 'dringend') - (a.prio === 'dringend') || a.nr - b.nr);
  const vis = open.filter(awake), sleep = open.filter(t => !awake(t));
  const B = [['überfällig', t => t.due < td, 'late'], ['heute', t => t.due === td], ['morgen', t => daysTo(t.due) === 1], ['diese woche', t => t.due <= sun], ['nächste woche', t => t.due <= sun2], ['bald', () => true]];
  const left = new Set(vis.filter(t => t.due)); let main = '';
  B.forEach(([l, f, cls]) => { const ts = [...left].filter(f); ts.forEach(t => left.delete(t)); if (ts.length) main += `<div class="tk-day ${cls || ''}">${l} · ${ts.length}</div>${ts.map(rowC).join('')}`; });
  const noDate = vis.filter(t => !t.due), rec = all.filter(t => t.rec), recOpen = rec.filter(t => !M.isDone(t));
  const doneToday = all.filter(t => !t.rec && t.done && t.doneAt === td);
  if (noDate.length) main += `<details class="tk-more"><summary>ohne datum · ${noDate.length}</summary>${noDate.map(rowC).join('')}</details>`;
  if (rec.length) main += `<details class="tk-more" ${recOpen.length ? '' : ''}><summary>↻ wiederkehrend · ${recOpen.length} offen</summary>${rec.map(rowC).join('')}</details>`;
  if (doneToday.length) main += `<details class="tk-more"><summary>heute erledigt · ${doneToday.length}</summary>${doneToday.map(rowC).join('')}</details>`;
  // colonne de droite : « später », groupé par course
  const sg = new Map(); sleep.forEach(t => { const g = groupOf(t), k = g.name; const x = sg.get(k) || { g, n: 0, from: '9' }; x.n++; if (showFrom(t) < x.from) x.from = showFrom(t); sg.set(k, x); });
  const later = [...sg.values()].sort((a, b) => a.from.localeCompare(b.from));
  const laterHtml = later.slice(0, 7).map(x => `<div class="tk-sp"><span class="pill-ev" style="--pc:${x.g.color}">${esc(x.g.name)}</span><span>${x.n} ab ${fmt(x.from).slice(0, 5)}</span></div>`).join('')
    + (later.length > 7 ? `<button class="linkish" data-act="tkView" data-v="rennen">+ ${later.length - 7} weitere rennen ›</button>` : '');
  return `<div class="tk-grid"><div class="card tk-main">${main || '<p class="muted">nichts zu tun in den nächsten tagen ✿</p>'}</div>
  <aside class="tk-side">
    <form class="card tk-add" data-form="addTask"><div class="tk-h"><b>neue aufgabe</b><span class="toggle">${['schnell', 'komplett'].map(m => `<button type="button" class="${ui.add === m ? 'on' : ''}" aria-pressed="${ui.add === m}" data-act="tkAdd" data-v="${m}">${m}</button>`).join('')}</span></div>
      <div class="tk-addrow"><input type="text" name="title" placeholder="+ neue aufgabe …" aria-label="neue aufgabe" required><button class="btn primary small">+</button></div>
      <fieldset class="tk-opts" ${ui.add === 'komplett' ? '' : 'hidden disabled'}>
      <label class="proj-row"><span>projekt</span>${projectSelect('proj', INTERN, null)}</label>
      <div class="add-row"><select name="prio" aria-label="priorität"><option>normal</option><option>dringend</option></select>
        <select name="rec" aria-label="wiederholung"><option value="">einmalig</option><option>täglich</option><option>wöchentlich</option></select>
        <input type="date" name="due" aria-label="fällig am"><button type="button" class="chip" data-act="dueQuick" data-n="0">heute</button><button type="button" class="chip" data-act="dueQuick" data-n="1">morgen</button>
        <label class="chk"><input type="checkbox" name="vorOrt"> vor ort</label></div></fieldset></form>
    <details class="card wt-box no-print" ${A.waits().length ? 'open' : ''}><summary><b>wartet auf</b> <small class="muted">${A.waits().length}${A.dueWaits().length ? ` · <b class="warn">${A.dueWaits().length} nachfassen</b>` : ''}</small></summary>
      ${A.waitForm()}${A.waits().map(w => A.waitRow(w)).join('') || '<p class="muted">niemand, auf den du wartest ✿</p>'}</details>
    <div class="card"><div class="tk-h"><b>später</b><small class="muted">${sleep.length} schlafen noch</small></div>
      ${laterHtml || '<p class="muted">nichts ✿</p>'}
      <label class="meta tk-hz">erscheinen <select data-change="tkHorizon">${[7, 14, 21, 30].map(n => `<option value="${n}" ${H() === n ? 'selected' : ''}>${n}</option>`).join('')}</select> tage vorher</label></div>
  </aside></div>`;
}

export function taskRow(t) {
  const ev = evOf(t), done = M.isDone(t), due = M.dueOf(t), dt = !t.rec && t.due ? daysTo(t.due) : null;
  const when = t.rec ? t.rec : dt === null ? 'someday' : dt === 0 ? 'heute' : dt === 1 ? 'morgen' : dt < 0 ? `${-dt} t. überfällig` : fmt(t.due);
  const title = ui.editing === t.id
    ? `<input type="text" class="ttl-edit" data-edit="${t.id}" value="${esc(t.title)}" aria-label="titel">`
    : `<span class="ttl" data-act="editTask" data-id="${t.id}" title="klicken zum umbenennen">${esc(t.title)}${t.vorOrt ? ' <span class="tag jaune">vor ort</span>' : ''}${t.prio === 'dringend' ? ' <span class="tag rouge">dringend</span>' : ''}${prevTxt(t)}</span>`;
  return `<div class="task ${done ? 'done' : ''} ${dt !== null && dt < 0 && !done ? 'late' : ''}" style="--gc:${ev?.color || M.serieForProject(t.project)?.color || (t.project && t.project !== INTERN ? projColor(t.project) : '#B8B2BE')}">
    <button class="check" data-act="checkTask" data-id="${t.id}" aria-label="erledigt"></button>
    <span class="nr num">${pad(t.nr || 0, 3)}</span>${title}
    <span class="meta">${esc(when)}</span>
    <button class="ico" data-act="taskWait" data-id="${t.id}" title="ich warte auf jemanden" aria-label="wartet auf">⏳</button><button class="ico" data-act="fullTask" data-id="${t.id}" title="bearbeiten (datum, projekt …)" aria-label="bearbeiten">✎</button>
    <button class="ico" data-act="playTask" data-id="${t.id}" title="timer starten" aria-label="timer starten">▶</button>
    <button class="ico" data-act="delTask" data-id="${t.id}" title="löschen" aria-label="löschen">✕</button></div>${ui.full === t.id ? taskForm(t) : ''}`;
}
// formulaire complet d'une tâche existante (titre, projekt, date, prio, wiederholung, vor ort)
function taskForm(t) {
  return `<form class="task-edit" data-form="saveTask" data-id="${t.id}">
    <input type="text" name="title" value="${esc(t.title)}" aria-label="titel" required>
    <label class="proj-row"><span>projekt</span>${projectSelect('proj', t.project || (t.event ? '' : INTERN), t.event)}</label>
    <div class="add-row">
      <select name="prio" aria-label="priorität">${['normal', 'dringend'].map(p => `<option ${t.prio === p ? 'selected' : ''}>${p}</option>`).join('')}</select>
      <select name="rec" aria-label="wiederholung"><option value="">einmalig</option>${['täglich', 'wöchentlich'].map(r => `<option ${t.rec === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <input type="date" name="due" value="${esc(t.due || '')}" aria-label="fällig am">
      <label class="chk"><input type="checkbox" name="vorOrt" ${t.vorOrt ? 'checked' : ''}> vor ort</label>
      <button type="button" class="btn" data-act="fullTask" data-id="">abbrechen</button><button class="btn primary">speichern</button></div></form>`;
}

// tâches d'aujourd'hui : récurrentes, à faire (échues) et faites aujourd'hui
export function todayList(all = M.activeTasks()) {
  return all.filter(t => t.rec || (t.done ? t.doneAt === todayIso() : (t.due && daysTo(t.due) <= 0)));
}

function match(t, f) {
  const done = M.isDone(t), due = M.dueOf(t), dt = due ? daysTo(due) : null;
  if (f === 'erledigt') return done;
  if (f === 'alle') return true;
  if (done) return false;
  return (f === 'heute' && dt !== null && dt <= 0) || (f === 'woche' && dt !== null && dt <= 7)
    || (f === 'dringend' && t.prio === 'dringend') || (f === 'ueberfaellig' && !t.rec && dt !== null && dt < 0) || (f === 'someday' && !due && !t.rec);
}

export default {
  render() {
    const f = ui.filter, all = f === 'erledigt' && ui.view === 'rennen' ? M.tasks() : M.activeTasks(); // sans celles qui attendent une réponse
    const todays = todayList();
    const doneToday = todays.filter(M.isDone).length;
    const evs = M.events();
    const projKeys = [...new Set(all.map(t => groupKey(t)).filter(k => k && k.startsWith('p:')))];
    const groups = [...evs.map(e => ({ key: e.id, name: `${e.name}${e.date ? ' ' + fmt(e.date) : ''}`, color: e.color })),
      ...M.series().map(x => ({ key: 's:' + x.id, name: x.name + ' · allgemein', color: x.color })),
      ...projKeys.map(k => ({ key: k, name: shortOdoo(k.slice(2)), color: projColor(k.slice(2)) })),
      { key: null, name: 'intern · wiederkehrend', color: '#B8B2BE' }];
    const gk = new Map(all.map(t => [t.id, groupKey(t)])); // une seule fois par tâche
    const html = groups.map(g => {
      const ts = all.filter(t => gk.get(t.id) === g.key && match(t, f))
        .sort((a, b) => M.isDone(a) - M.isDone(b) || (M.dueOf(a) || '9').localeCompare(M.dueOf(b) || '9') || (a.nr - b.nr));
      if (!ts.length) return '';
      return `<div class="group" style="--gc:${g.color}"><div class="group-head"><span class="name">${esc(g.name)}</span><span class="muted num">${pad(ts.length)} aufgaben</span></div>${ts.map(taskRow).join('')}</div>`;
    }).join('');
    const head = `<h1 class="title">aufgaben</h1><p class="subtitle num">${pad(doneToday)}/${pad(todays.length)} heute erledigt</p>
    <div class="progress"><i style="width:${todays.length ? doneToday / todays.length * 100 : 0}%"></i></div>
    <div class="filters no-print tk-tabs">${[['jetzt', 'jetzt'], ['rennen', 'nach rennen'], ['ablauf', 'ablauf']].map(([k, l]) => `<button class="${ui.view === k ? 'on' : ''}" data-act="tkView" data-v="${k}">${l}</button>`).join('')}</div>`;
    if (ui.view === 'jetzt') return head + jetzt(all);
    if (ui.view === 'ablauf') { setTimeout(() => AB.bindDrag({ render: () => document.dispatchEvent(new CustomEvent('centrale:render')) }), 0); return head + AB.ablauf(); }
    return `${head}
    <form class="card add" data-form="addTask">
      <input type="text" name="title" placeholder="neue aufgabe …" aria-label="neue aufgabe" required>
      <label class="proj-row"><span>projekt</span>${projectSelect('proj', INTERN, null)}</label>
      ${M.settings().odooProjects.length ? '' : `<p class="hint">die odoo-projekte erscheinen hier, sobald du die liste in ⚙ importiert hast.</p>`}
      <div class="add-row">
        <select name="prio" aria-label="priorität"><option>normal</option><option>dringend</option></select>
        <select name="rec" aria-label="wiederholung"><option value="">einmalig</option><option>täglich</option><option>wöchentlich</option></select>
        <input type="date" name="due" aria-label="fällig am">
        <button type="button" class="chip" data-act="dueQuick" data-n="0">heute</button><button type="button" class="chip" data-act="dueQuick" data-n="1">morgen</button>
        <label class="chk"><input type="checkbox" name="vorOrt"> vor ort</label>
        <button class="btn primary">hinzufügen</button></div>
    </form>
    <details class="card wt-box no-print" ${A.waits().length ? 'open' : ''}><summary><h2 class="sec" style="margin:0;display:inline">wartet auf <small>${A.waits().length} offen${A.dueWaits().length ? ` · <b class="warn">${A.dueWaits().length} nachfassen</b>` : ''}</small></h2></summary>
      ${A.waitForm()}${A.waits().map(w => A.waitRow(w)).join('') || '<p class="muted">niemand, auf den du wartest ✿</p>'}</details>
    <div class="filters no-print">${FILTERS.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="taskFilter" data-f="${k}">${l}</button>`).join('')}</div>
    ${html || `<p class="muted empty">${all.length ? 'keine aufgaben in diesem filter.' : 'noch keine aufgaben. schreib oben deine erste ✿'}</p>`}
    <div class="no-print" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" data-act="printDay">tagesliste drucken / pdf</button><button class="btn small" data-act="clearDone">erledigte aufräumen</button></div>`;
  },
  actions: {
    ...A.actions,
    ...AB.actions,
    tkView(el, ctx) { ui.view = el.dataset.v; local.set('tkView', ui.view); ctx.render(); },
    // choix gardé par appareil ; pas de rendu, pour ne pas effacer un titre déjà tapé
    tkAdd(el) {
      ui.add = el.dataset.v; local.set('tkAdd', ui.add);
      el.parentElement.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', b === el); });
      const fs = $('.tk-opts', el.form); fs.hidden = fs.disabled = ui.add !== 'komplett';
      $('[name=title]', el.form).focus();
    },
    taskWait(el, ctx) { if (ui.view === 'ablauf') ui.view = 'jetzt'; A.actions.taskWait(el, ctx); }, // « ablauf » n'a pas de formulaire « wartet auf »
    taskFilter(el, ctx) { ui.filter = el.dataset.f; ctx.render(); },
    dueQuick(el) { el.form.due.value = iso(addDays(today(), +el.dataset.n)); },
    checkTask(el, ctx) { M.toggleTask(db.get(el.dataset.id)); ctx.render(); },
    delTask(el, ctx) { if (confirm('aufgabe löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    fullTask(el, ctx) { ui.full = ui.full === el.dataset.id || !el.dataset.id ? null : el.dataset.id; ctx.render(); },
    editTask(el, ctx) { ui.editing = el.dataset.id; ctx.render(); const i = $(`[data-edit="${el.dataset.id}"]`); i?.focus(); i?.select(); },
    playTask(el, ctx) {
      const t = db.get(el.dataset.id), ev = evOf(t);
      M.startTimer({ event: ev?.id || null, project: t.project || ev?.odoo || (t.event ? '' : INTERN), desc: t.title, taskId: t.id });
      ctx.go('work', 'zeit');
    },
    clearDone(el, ctx) {
      const done = M.tasks().filter(t => !t.rec && t.done);
      if (done.length && confirm(`${done.length} erledigte aufgaben ins archiv löschen ?`)) { done.forEach(t => db.del(t.id)); ctx.render(); }
    },
    printDay(el, ctx) { ui.filter = 'heute'; ui.view = 'rennen'; ctx.render(); setTimeout(() => window.print(), 50); },
  },
  changes: { tkHorizon(el, ctx) { M.saveSettings({ taskHorizon: +el.value }); ctx.render(); } },
  forms: {
    ...A.forms,
    ...AB.forms,
    saveTask(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), t = db.get(form.dataset.id); if (!t || !v.title.trim()) return;
      db.put('task', { ...t, title: v.title.trim(), ...readProject(v.proj), prio: v.prio, rec: v.rec || null, due: v.rec ? null : (v.due || null), vorOrt: !!v.vorOrt, prev: t.prev && (v.due || null) !== (t.due || null) ? { ...t.prev, due: null } : t.prev || null });
      ui.full = null; ctx.render();
    },
    addTask(form, ctx) {
      const v = Object.fromEntries(new FormData(form));
      if (!v.title.trim()) return;
      db.put('task', { title: v.title.trim(), ...readProject(v.proj || 'p:' + INTERN), prio: v.prio || 'normal', rec: v.rec || null, due: v.rec ? null : (v.due || null), vorOrt: !!v.vorOrt, done: false, nr: M.nextNr(), created: todayIso() });
      ctx.render(); $('[data-form=addTask] [name=title]')?.focus();
    },
  },
  inputs: { projFilter },
  edits: {
    // renommer : entrée ou sortie du champ
    commit(input, ctx) {
      const t = db.get(input.dataset.edit); ui.editing = null;
      if (t && input.value.trim() && input.value.trim() !== t.title) db.put('task', { ...t, title: input.value.trim() });
      ctx.render();
    },
  },
};
