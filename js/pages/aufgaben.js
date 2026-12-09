import * as db from '../db.js';
import * as A from '../arbeit.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, daysTo, iso, addDays, today, todayIso, shortOdoo, INTERN, EVENT_COLORS } from '../util.js';
import { projectSelect, readProject, projFilter } from './zeit.js';

// couleur stable pour un projet odoo sans event
const projColor = p => EVENT_COLORS[[...p].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % EVENT_COLORS.length];
const evOf = t => M.evById(t.event) || M.eventForProject(t.project);
// groupe d'une tâche : son event, sinon son projet odoo, sinon intern
const groupKey = t => evOf(t)?.id || (M.serieForProject(t.project) ? 's:' + M.serieForProject(t.project).id : null) || (t.project && t.project !== INTERN ? 'p:' + t.project : null);

const FILTERS = [['alle', 'alle'], ['heute', 'heute'], ['woche', 'diese woche'], ['dringend', 'dringend'], ['ueberfaellig', 'überfällig'], ['someday', 'someday'], ['erledigt', 'erledigt']];
const ui = { filter: 'alle', editing: null, full: null };

export function taskRow(t) {
  const ev = evOf(t), done = M.isDone(t), due = M.dueOf(t), dt = !t.rec && t.due ? daysTo(t.due) : null;
  const when = t.rec ? t.rec : dt === null ? 'someday' : dt === 0 ? 'heute' : dt === 1 ? 'morgen' : dt < 0 ? `${-dt} t. überfällig` : fmt(t.due);
  const title = ui.editing === t.id
    ? `<input type="text" class="ttl-edit" data-edit="${t.id}" value="${esc(t.title)}" aria-label="titel">`
    : `<span class="ttl" data-act="editTask" data-id="${t.id}" title="klicken zum umbenennen">${esc(t.title)}${t.vorOrt ? ' <span class="tag jaune">vor ort</span>' : ''}${t.prio === 'dringend' ? ' <span class="tag rouge">dringend</span>' : ''}</span>`;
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
export function todayList(all = M.tasks()) {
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
    const all = M.tasks(), f = ui.filter;
    const todays = todayList(all);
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
    return `<h1 class="title">aufgaben</h1><p class="subtitle num">${pad(doneToday)}/${pad(todays.length)} heute erledigt</p>
    <div class="progress"><i style="width:${todays.length ? doneToday / todays.length * 100 : 0}%"></i></div>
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
    printDay(el, ctx) { ui.filter = 'heute'; ctx.render(); setTimeout(() => window.print(), 50); },
  },
  forms: {
    ...A.forms,
    saveTask(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), t = db.get(form.dataset.id); if (!t || !v.title.trim()) return;
      db.put('task', { ...t, title: v.title.trim(), ...readProject(v.proj), prio: v.prio, rec: v.rec || null, due: v.rec ? null : (v.due || null), vorOrt: !!v.vorOrt });
      ui.full = null; ctx.render();
    },
    addTask(form, ctx) {
      const v = Object.fromEntries(new FormData(form));
      if (!v.title.trim()) return;
      db.put('task', { title: v.title.trim(), ...readProject(v.proj), prio: v.prio, rec: v.rec || null, due: v.rec ? null : (v.due || null), vorOrt: !!v.vorOrt, done: false, nr: M.nextNr(), created: todayIso() });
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
