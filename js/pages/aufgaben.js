import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, daysTo, iso, addDays, today, todayIso } from '../util.js';

const FILTERS = [['alle', 'alle'], ['heute', 'heute'], ['woche', 'diese woche'], ['dringend', 'dringend'], ['ueberfaellig', 'überfällig'], ['someday', 'someday'], ['erledigt', 'erledigt']];
const ui = { filter: 'alle', editing: null };

export function taskRow(t) {
  const ev = M.evById(t.event), done = M.isDone(t), due = M.dueOf(t), dt = !t.rec && t.due ? daysTo(t.due) : null;
  const when = t.rec ? t.rec : dt === null ? 'someday' : dt === 0 ? 'heute' : dt === 1 ? 'morgen' : dt < 0 ? `${-dt} t. überfällig` : fmt(t.due);
  const title = ui.editing === t.id
    ? `<input type="text" class="ttl-edit" data-edit="${t.id}" value="${esc(t.title)}" aria-label="titel">`
    : `<span class="ttl" data-act="editTask" data-id="${t.id}" title="klicken zum umbenennen">${esc(t.title)}${t.vorOrt ? ' <span class="tag jaune">vor ort</span>' : ''}${t.prio === 'dringend' ? ' <span class="tag rouge">dringend</span>' : ''}</span>`;
  return `<div class="task ${done ? 'done' : ''} ${dt !== null && dt < 0 && !done ? 'late' : ''}" style="--gc:${ev?.color || '#B8B2BE'}">
    <button class="check" data-act="checkTask" data-id="${t.id}" aria-label="erledigt"></button>
    <span class="nr num">${pad(t.nr || 0, 3)}</span>${title}
    <span class="meta">${esc(when)}</span>
    <button class="ico" data-act="playTask" data-id="${t.id}" title="timer starten" aria-label="timer starten">▶</button>
    <button class="ico" data-act="delTask" data-id="${t.id}" title="löschen" aria-label="löschen">✕</button></div>`;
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
    const groups = [...evs.map(e => ({ key: e.id, name: `${e.name}${e.date ? ' ' + fmt(e.date) : ''}`, color: e.color })),
      { key: null, name: 'intern · wiederkehrend', color: '#B8B2BE' }];
    const html = groups.map(g => {
      const ts = all.filter(t => (t.event || null) === g.key && match(t, f))
        .sort((a, b) => M.isDone(a) - M.isDone(b) || (M.dueOf(a) || '9').localeCompare(M.dueOf(b) || '9') || (a.nr - b.nr));
      if (!ts.length) return '';
      return `<div class="group" style="--gc:${g.color}"><div class="group-head"><span class="name">${esc(g.name)}</span><span class="muted num">${pad(ts.length)} aufgaben</span></div>${ts.map(taskRow).join('')}</div>`;
    }).join('');
    return `<h1 class="title">aufgaben</h1><p class="subtitle num">${pad(doneToday)}/${pad(todays.length)} heute erledigt</p>
    <div class="progress"><i style="width:${todays.length ? doneToday / todays.length * 100 : 0}%"></i></div>
    <form class="card add" data-form="addTask">
      <div class="add-row"><input type="text" name="title" placeholder="neue aufgabe …" aria-label="neue aufgabe" required>
        <select name="event" aria-label="event"><option value="">intern</option>${evs.filter(e => !e.date || daysTo(e.date) >= -14).map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div>
      <div class="add-row">
        <select name="prio" aria-label="priorität"><option>normal</option><option>dringend</option></select>
        <select name="rec" aria-label="wiederholung"><option value="">einmalig</option><option>täglich</option><option>wöchentlich</option></select>
        <input type="date" name="due" aria-label="fällig am">
        <button type="button" class="chip" data-act="dueQuick" data-n="0">heute</button><button type="button" class="chip" data-act="dueQuick" data-n="1">morgen</button>
        <label class="chk"><input type="checkbox" name="vorOrt"> vor ort</label>
        <button class="btn primary">hinzufügen</button></div>
    </form>
    <div class="filters no-print">${FILTERS.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="taskFilter" data-f="${k}">${l}</button>`).join('')}</div>
    ${html || `<p class="muted empty">${all.length ? 'keine aufgaben in diesem filter.' : 'noch keine aufgaben. schreib oben deine erste ✿'}</p>`}
    <div class="no-print" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" data-act="printDay">tagesliste drucken / pdf</button><button class="btn small" data-act="clearDone">erledigte aufräumen</button></div>`;
  },
  actions: {
    taskFilter(el, ctx) { ui.filter = el.dataset.f; ctx.render(); },
    dueQuick(el) { el.form.due.value = iso(addDays(today(), +el.dataset.n)); },
    checkTask(el, ctx) { M.toggleTask(db.get(el.dataset.id)); ctx.render(); },
    delTask(el, ctx) { if (confirm('aufgabe löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    editTask(el, ctx) { ui.editing = el.dataset.id; ctx.render(); const i = $(`[data-edit="${el.dataset.id}"]`); i?.focus(); i?.select(); },
    playTask(el, ctx) {
      const t = db.get(el.dataset.id), ev = M.evById(t.event);
      M.startTimer({ event: t.event || null, project: ev ? (ev.odoo || '') : 'Datasport intern', desc: t.title, taskId: t.id });
      ctx.go('work', 'zeit');
    },
    clearDone(el, ctx) {
      const done = M.tasks().filter(t => !t.rec && t.done);
      if (done.length && confirm(`${done.length} erledigte aufgaben ins archiv löschen ?`)) { done.forEach(t => db.del(t.id)); ctx.render(); }
    },
    printDay(el, ctx) { ui.filter = 'heute'; ctx.render(); setTimeout(() => window.print(), 50); },
  },
  forms: {
    addTask(form, ctx) {
      const v = Object.fromEntries(new FormData(form));
      if (!v.title.trim()) return;
      db.put('task', { title: v.title.trim(), event: v.event || null, prio: v.prio, rec: v.rec || null, due: v.rec ? null : (v.due || null), vorOrt: !!v.vorOrt, done: false, nr: M.nextNr(), created: todayIso() });
      ctx.render(); $('[data-form=addTask] [name=title]')?.focus();
    },
  },
  edits: {
    // renommer : entrée ou sortie du champ
    commit(input, ctx) {
      const t = db.get(input.dataset.edit); ui.editing = null;
      if (t && input.value.trim() && input.value.trim() !== t.title) db.put('task', { ...t, title: input.value.trim() });
      ctx.render();
    },
  },
};
