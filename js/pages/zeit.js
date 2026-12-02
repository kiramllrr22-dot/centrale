import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, fmt, iso, addDays, today, todayIso, mondayOf, hhmm, pad, parseDuration, shortOdoo, shortTask, download, toast, INTERN } from '../util.js';
import { plantSVG, pieCard } from '../widgets.js';

const ui = { monday: null, editEntry: null, again: false };
const WD = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'];

// valeur d'option : "p:<projet odoo>" ou "e:<id event sans projet>"
export function projectSelect(name, cur, curEvent) {
  const evNoOdoo = M.myEvents().filter(e => !e.odoo && (!e.date || e.date >= iso(addDays(today(), -30))));
  const opts = M.projectOptions();
  const evProjects = new Set(M.myEvents().map(e => e.odoo).filter(Boolean));
  const serProjects = new Set(M.series().map(x => x.odoo).filter(Boolean));
  const val = cur ? 'p:' + cur : curEvent ? 'e:' + curEvent : 'p:' + INTERN;
  const o = (v, l) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`;
  return `<select name="${name}" aria-label="projekt">
    ${o('p:' + INTERN, 'intern')}
    ${serProjects.size ? `<optgroup label="serien · allgemein">${[...serProjects].map(p => o('p:' + p, (M.serieForProject(p)?.name || '') + ' · gesamt')).join('')}</optgroup>` : ''}
    <optgroup label="meine events">${opts.filter(p => evProjects.has(p)).map(p => o('p:' + p, shortOdoo(p))).join('')}${evNoOdoo.map(e => o('e:' + e.id, e.name + ' (zu klassieren)')).join('')}</optgroup>
    <optgroup label="andere odoo-projekte">${opts.filter(p => p !== INTERN && !evProjects.has(p) && !serProjects.has(p)).sort((a, b) => (b.match(/(20\d\d)\s*$/) || [0, 0])[1] - (a.match(/(20\d\d)\s*$/) || [0, 0])[1] || shortOdoo(a).localeCompare(shortOdoo(b))).map(p => o('p:' + p, shortOdoo(p))).join('')}</optgroup>
  </select>`;
}
// heures de début et de fin → durée en heures (passe minuit si fin < début)
const spanH = (a, b) => { if (!a || !b) return null; const m = t => +t.slice(0, 2) * 60 + +t.slice(3, 5); let d = m(b) - m(a); if (d < 0) d += 1440; return d / 60; };

export function readProject(v) {
  if (v.startsWith('e:')) return { project: '', event: v.slice(2) };
  const project = v.slice(2);
  return { project, event: M.eventForProject(project)?.id || null };
}
const taskSelect = (name, cur) => `<select name="${name}" aria-label="aufgabe">${M.settings().odooTasks.map(t => `<option value="${esc(t)}" ${t === cur ? 'selected' : ''}>${esc(shortTask(t))}</option>`).join('')}</select>`;

export function runtimeStr() {
  const t = M.timer(); if (!t.running) return '00:00:00';
  const s = Math.max(0, Math.floor((Date.now() - t.start) / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

export default {
  render() {
    const monday = ui.monday || mondayOf(today()), m0 = iso(monday), end = iso(addDays(monday, 7));
    const isThisWeek = m0 === iso(mondayOf(today()));
    const st = M.settings(), t = M.timer();
    const wh = M.weekHours(monday), total = wh.reduce((a, b) => a + b, 0);
    const days = wh[5] || wh[6] ? 7 : 5, max = Math.max(st.dayTarget + 1, ...wh);
    const list = M.entries().filter(e => e.date >= m0 && e.date < end).sort((a, b) => b.date.localeCompare(a.date));
    const ed = ui.editEntry ? db.get(ui.editEntry) : null;
    const byProject = new Map(), byTask = new Map();
    list.forEach(e => {
      const p = M.projectOf(e), key = M.projectLabel(p);
      const color = p === INTERN ? '#B8B2BE' : !p ? '#E6C36A' : (M.evById(e.event) || M.eventForProject(p))?.color;
      byProject.set(key, { label: key, h: (byProject.get(key)?.h || 0) + e.h, color });
      byTask.set(shortTask(e.task), { label: shortTask(e.task), h: (byTask.get(shortTask(e.task))?.h || 0) + e.h });
    });
    const exportable = list.filter(e => M.projectOf(e) && e.task && (ui.again || !e.exported));
    const held = list.filter(e => !M.projectOf(e)).length;

    return `<h1 class="title">zeit</h1><p class="subtitle">timer, woche und odoo-export</p>
    <div class="grid-2">
      <form class="card" data-form="timerForm">
        <h2 class="sec" style="margin-top:0">timer</h2>
        <div class="add-row">${projectSelect('proj', t.project, t.event)}${taskSelect('task', t.task)}</div>
        <input type="text" name="desc" value="${esc(t.desc)}" placeholder="beschreibung (optional)" aria-label="beschreibung" data-input="timerDesc" style="width:100%;margin-top:8px">
        <div class="runbar" style="margin-top:12px"><button type="button" class="play ${t.running ? 'running' : ''}" data-act="toggleTimer" aria-label="${t.running ? 'stopp' : 'start'}">${t.running ? '■' : '▶'}</button>
          <span class="runtime" id="runtime">${runtimeStr()}</span><span class="runlabel">${t.running ? 'läuft seit ' + new Date(t.start).toTimeString().slice(0, 5) : ''}</span></div>
      </form>
      <div class="card plant-card">
        <h2 class="sec" style="margin-top:0;width:100%">pflanze <small class="num">${hhmm(total)} / ${st.weekTarget}h</small></h2>
        ${plantSVG(total / st.weekTarget)}
        <p class="muted" style="text-align:center;font-size:.9rem;margin:4px 0 0">${total >= st.weekTarget ? 'sie blüht — wochenziel erreicht ✿' : `noch ${hhmm(st.weekTarget - total)} bis zur blüte`}</p>
      </div>
    </div>

    <div class="weeknav"><button class="btn small" data-act="weekMove" data-n="-1" aria-label="vorherige woche">‹</button>
      <b>woche ${fmt(m0)} – ${fmt(iso(addDays(monday, 6)))}</b>
      <button class="btn small" data-act="weekMove" data-n="1" aria-label="nächste woche" ${isThisWeek ? 'disabled' : ''}>›</button>
      ${isThisWeek ? '' : '<button class="btn small" data-act="weekNow">diese woche</button>'}</div>
    <div class="card">
      <div class="week-bars" style="grid-template-columns:repeat(${days},1fr)">${wh.slice(0, days).map(h => `<div style="height:100%" title="${hhmm(h)}"><i style="height:${h / max * 100}%"></i><span class="target" style="bottom:${st.dayTarget / max * 100}%"></span></div>`).join('')}</div>
      <div class="week-lbl" style="grid-template-columns:repeat(${days},1fr)">${wh.slice(0, days).map((h, i) => `<span>${WD[i]} · ${hhmm(h)}</span>`).join('')}</div>
    </div>

    <div class="grid-2 pies" style="margin-top:14px">${pieCard('projekte', [...byProject.values()])}${pieCard('aufgaben', [...byTask.values()])}</div>

    <h2 class="sec">${ed ? 'eintrag bearbeiten' : 'eintrag von hand'}</h2>
    <form class="card add" data-form="saveEntry">
      <div class="add-row">
        <input type="date" name="date" value="${esc(ed?.date || todayIso())}" aria-label="datum" required>
        ${projectSelect('proj', ed ? ed.project : INTERN, ed?.event)}${taskSelect('task', ed?.task)}
      </div>
      <div class="add-row"><input type="text" name="desc" value="${esc(ed?.desc || '')}" placeholder="beschreibung" aria-label="beschreibung">
        <span class="vonbis"><input type="time" name="von" value="${esc(ed?.von || '')}" aria-label="von" data-input="vonbis">–<input type="time" name="bis" value="${esc(ed?.bis || '')}" aria-label="bis" data-input="vonbis"></span>
        <input type="text" name="dur" value="${ed ? hhmm(ed.h) : ''}" placeholder="oder dauer, z.b. 1h30" aria-label="dauer" style="max-width:150px">
        ${ed ? '<button type="button" class="btn" data-act="cancelEntry">abbrechen</button>' : ''}<button class="btn primary">${ed ? 'speichern' : 'hinzufügen'}</button></div>
    </form>

    <h2 class="sec">einträge <small class="num">${hhmm(total)}</small></h2>
    <div class="card" style="padding:6px 10px;overflow-x:auto">${list.length ? `<table class="entries"><tr><th>datum</th><th>projekt</th><th>aufgabe</th><th>beschreibung</th><th>dauer</th><th>odoo</th><th></th></tr>
      ${list.map(e => { const p = M.projectOf(e); return `<tr><td class="num">${fmt(e.date)}</td><td>${p ? esc(shortOdoo(p)) : '<span class="warn">⚠ zu klassieren</span>'}</td><td>${esc(shortTask(e.task))}</td><td>${esc(e.desc)}</td><td class="num">${e.von ? `<small class="muted">${e.von}–${e.bis}</small> ` : ''}${hhmm(e.h)}</td><td>${e.exported ? '✓' : ''}</td>
        <td style="white-space:nowrap"><button class="ico" data-act="editEntry" data-id="${e.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="delEntry" data-id="${e.id}" aria-label="löschen">✕</button></td></tr>`; }).join('')}
    </table>` : '<p class="muted">keine einträge in dieser woche.</p>'}</div>
    <div class="export-row">
      <button class="btn primary" data-act="export" ${exportable.length ? '' : 'disabled'}>odoo-export · ${exportable.length} einträge</button>
      <label class="chk"><input type="checkbox" data-act="toggleAgain" ${ui.again ? 'checked' : ''}> auch bereits exportierte</label>
      ${held ? `<span class="warn">${held} eintrag(e) zu klassieren werden zurückgehalten</span>` : ''}
    </div>
    <p class="muted" style="font-size:.85rem">in odoo : zeiterfassung → importieren → diese datei wählen. die spalten heissen schon wie in odoo.</p>`;
  },
  actions: {
    toggleTimer(el, ctx) {
      const f = el.form, t = M.timer();
      if (t.running) { M.stopTimer(); toast('eintrag gespeichert ✿'); }
      else M.startTimer({ ...readProject(f.proj.value), task: f.task.value, desc: f.desc.value.trim() });
      ctx.render();
    },
    weekMove(el, ctx) { ui.monday = addDays(ui.monday || mondayOf(today()), 7 * +el.dataset.n); ctx.render(); },
    weekNow(el, ctx) { ui.monday = null; ctx.render(); },
    editEntry(el, ctx) { ui.editEntry = el.dataset.id; ctx.render(); $('[data-form=saveEntry]')?.scrollIntoView({ block: 'center' }); },
    cancelEntry(el, ctx) { ui.editEntry = null; ctx.render(); },
    delEntry(el, ctx) { if (confirm('eintrag löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    toggleAgain(el, ctx) { ui.again = el.checked; ctx.render(); },
    export(el, ctx) {
      const monday = ui.monday || mondayOf(today()), m0 = iso(monday), end = iso(addDays(monday, 7));
      const rows = M.entries().filter(e => e.date >= m0 && e.date < end && M.projectOf(e) && e.task && (ui.again || !e.exported)).sort((a, b) => a.date.localeCompare(b.date));
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = ['Datum,Projekt,Aufgabe,Beschreibung,Menge', ...rows.map(e => [e.date, M.projectOf(e), e.task, e.desc || '/', e.h.toFixed(2)].map(q).join(','))].join('\r\n');
      download(`odoo-${m0}.csv`, '﻿' + csv);
      rows.forEach(e => db.put('entry', { ...e, exported: true }));
      toast(`${rows.length} einträge exportiert`); ctx.render();
    },
  },
  forms: {
    timerForm() { },
    saveEntry(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), span = spanH(v.von, v.bis), h = span ?? parseDuration(v.dur);
      if (!(h > 0)) { toast('von–bis oder dauer eingeben (z.b. 08:15–11:45 oder 1h30)'); return; }
      const base = ui.editEntry ? db.get(ui.editEntry) : { exported: false };
      db.put('entry', { ...base, date: v.date, ...readProject(v.proj), task: v.task, desc: v.desc.trim(), von: span != null ? v.von : null, bis: span != null ? v.bis : null, h: Math.round(h * 100) / 100, exported: ui.editEntry ? false : false });
      ui.editEntry = null; toast('gespeichert'); ctx.render();
    },
  },
  changes: {
    // changer projet / tâche pendant que le timer tourne
    timerForm(form) { const t = M.timer(); db.putSingle('timer', { ...t, ...readProject(form.proj.value), task: form.task.value }); },
  },
  inputs: {
    timerDesc(el) { const t = M.timer(); db.putSingle('timer', { ...t, desc: el.value }); },
    vonbis(el) { const f = el.form, h = spanH(f.von.value, f.bis.value); if (h != null) f.dur.value = hhmm(h); },
  },
};
