import * as M from '../model.js';
import { inTagen } from './zeit.js';
import { nextMeeting } from './ssm.js';
import * as db from '../db.js';
import { isSsm } from './finanzen.js';
import { esc, pad, fmt, daysTo, hhmm, local, iso, today, addDays, mondayOf, todayIso } from '../util.js';
import { eggSVG, eggText, calendar, dinoOf } from '../widgets.js';
import aufgabenPage, { taskRow, todayList } from './aufgaben.js';
import * as A from '../arbeit.js';

const ui = { month: null, bilanz: null };

// bilan du vendredi : s'ouvre tout seul ven–dim, sinon par le bouton
function bilanz() {
  const st = M.settings(), mon = mondayOf(today()), m0 = iso(mon), sun = iso(addDays(mon, 6));
  const nm0 = iso(addDays(mon, 7)), nm1 = iso(addDays(mon, 13));
  const h = M.weekHours().reduce((a, b) => a + b, 0), diff = h - st.weekTarget;
  const known = new Set(M.odooProjects());
  const notExp = M.entries().filter(e => !e.exported && e.date <= todayIso()), notExpH = notExp.reduce((a, e) => a + e.h, 0);
  const zuKl = notExp.filter(e => !e.project || !known.has(e.project));
  const doneW = M.tasks().filter(t => !t.rec && t.done && t.doneAt && String(t.doneAt).slice(0, 10) >= m0).length;
  const act = M.activeTasks(); // sans les tâches qui attendent une réponse
  const late = act.filter(t => !M.isDone(t) && M.dueOf(t) && M.dueOf(t) < todayIso());
  const meet = act.filter(t => t.meeting && !M.isDone(t));
  const nextT = act.filter(t => !M.isDone(t) && t.due && t.due >= nm0 && t.due <= nm1);
  const nextMs = M.myEvents().flatMap(e => [...(e.date >= nm0 && e.date <= nm1 ? [{ e, l: 'rennen', dt: e.date }] : []), ...(e.ms || []).filter(m => m.date >= nm0 && m.date <= nm1).map(m => ({ e, l: m.label, dt: m.date }))]).sort((a, b) => a.dt.localeCompare(b.dt));
  const nmt = nextMeeting();
  const line = (ok, txt, act = '') => `<li class="${ok ? 'ok' : 'todo'}">${ok ? '✓' : '○'} ${txt}${act}</li>`;
  return `<div class="card bilanz"><h2 class="sec" style="margin-top:0">wochenbilanz · ${fmt(m0)} – ${fmt(sun)} <small><button class="btn small" data-act="bilanz" data-v="0">schliessen</button></small></h2>
    <div class="grid-2"><div><h3 class="sub" style="margin-top:0">diese woche</h3><ul class="bl">
      ${line(diff >= -0.25, `${hhmm(h)} von ${hhmm(st.weekTarget)}${diff < -0.25 ? ` · es fehlen ${hhmm(-diff)}` : diff > 0.25 ? ` · ${hhmm(diff)} mehr` : ''}`)}
      ${line(!notExp.length, notExp.length ? `${notExp.length} einträge (${hhmm(notExpH)}) noch nicht nach odoo exportiert` : 'alles nach odoo exportiert', notExp.length ? ' <button class="btn small" data-act="goto" data-pg="zeit">zeit öffnen</button>' : '')}
      ${zuKl.length ? line(false, `${zuKl.length} einträge « zu klassieren » (kein odoo-projekt)`) : ''}
      ${M.ueberSaldo() != null ? line(true, `überstunden-saldo ${(M.ueberSaldo() < 0 ? '−' : '+') + hhmm(Math.abs(M.ueberSaldo()))}`) : ''}
      ${line(true, `${pad(doneW)} aufgaben erledigt`)}
      ${line(!late.length, late.length ? `${late.length} aufgaben überfällig` : 'nichts überfällig', late.length ? ' <button class="btn small" data-act="goto" data-pg="aufgaben">aufgaben</button>' : '')}
      ${A.prioThisWeek() ? line(A.prioThisWeek().items.every(x => x.done), `prioritäten : ${A.prioThisWeek().items.filter(x => x.done).length}/${A.prioThisWeek().items.length} erledigt`) : line(false, 'keine prioritäten festgelegt')}
      ${line(!A.waits().length, A.waits().length ? `wartet noch auf ${A.waits().length} antwort(en)` : 'auf niemanden mehr am warten')}
      ${line(!meet.length, meet.length ? `${meet.length} offene punkte aus meetings` : 'keine offenen meeting-punkte')}
    </ul></div>
    <div><h3 class="sub" style="margin-top:0">nächste woche · ${fmt(nm0)} – ${fmt(nm1)}</h3>
      ${nextMs.map(x => `<div class="term"><span class="num muted">${fmt(x.dt)}</span><span><b style="color:${x.e.color}">●</b> ${esc(x.e.name)}</span><span class="tag">${esc(x.l)}</span></div>`).join('')}
      ${nmt >= nm0 && nmt <= nm1 ? `<div class="term"><span class="num muted">${fmt(nmt)}</span><span>ssm-meeting</span><span class="tag">dienstag</span></div>` : ''}
      ${nextT.map(t => `<div class="term"><span class="num muted">${fmt(t.due)}</span><span>${esc(t.title)}</span><span class="tag">aufgabe</span></div>`).join('')}
      ${!nextMs.length && !nextT.length && !(nmt >= nm0 && nmt <= nm1) ? '<p class="muted">nichts geplant — ruhige woche ✿</p>' : ''}</div></div></div>`;
}

export default {
  render() {
    const view = local.get('termView', 'liste');
    const st = M.settings(), evs = M.myEvents();
    const todays = todayList().filter(t => !M.isDone(t));
    const weekH = M.weekHours().reduce((a, b) => a + b, 0);
    const next = evs.filter(e => e.date && daysTo(e.date) >= 0);
    const ms = evs.flatMap(e => (e.ms || []).filter(m => m.date).map(m => ({ e, l: m.label, dt: m.date })));
    // einsätze sans préparation (tm/am chez des collègues) : visibles dans les dates et le calendrier
    db.all('einsatz').filter(x => !isSsm(x)).forEach(x => ms.push({ e: { name: (M.evById(x.event)?.name || x.name || 'einsatz'), color: M.evById(x.event)?.color || '#B8B2BE' }, l: 'einsatz ' + String(x.rolle || '').toLowerCase(), dt: x.date }));
    ms.push({ e: { name: 'ssm-meeting', color: '#B8B2BE' }, l: 'dienstag', dt: nextMeeting() });
    const upcoming = ms.filter(x => daysTo(x.dt) >= 0 && daysTo(x.dt) <= 14).sort((a, b) => a.dt.localeCompare(b.dt));
    const month = ui.month || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const calItems = ms.map(x => ({ date: x.dt, label: `${x.e.name} · ${x.l}`, color: x.e.color }));

    const termine = view === 'kalender' ? calendar(month, calItems)
      : (upcoming.map(x => `<div class="term"><span class="num muted">${fmt(x.dt)}</span><span><b style="color:${x.e.color}">●</b> ${esc(x.e.name)}</span><span class="tag">${esc(x.l)}</span></div>`).join('')
        || '<p class="muted">keine termine in den nächsten 14 tagen.</p>') + '<p class="muted" style="font-size:.85rem;margin:8px 0 0">14 tage</p>';

    const showB = ui.bilanz ?? [5, 6, 0].includes(new Date().getDay());
    return `<h1 class="title">übersicht</h1><p class="subtitle">was heute zählt ${showB ? '' : '· <button class="btn small" data-act="bilanz" data-v="1">wochenbilanz</button>'}</p>
    ${showB ? bilanz() : ''}
    ${A.prioCard()}
    <div class="grid">
      <div class="card"><div class="stat num">${pad(todays.length)}</div><div class="stat-label">aufgaben heute / überfällig</div></div>
      <div class="card"><div class="stat num">${hhmm(weekH)}</div><div class="stat-label">diese woche · ziel ${hhmm(st.weekTarget)}</div></div>
      ${(() => { const u = M.ueberSaldo(); return u == null ? '' : `<div class="card"><div class="stat num" ${u < 0 ? 'style="color:#C0587E"' : ''}>${(u < 0 ? '−' : '+') + hhmm(Math.abs(u))}</div><div class="stat-label">überstunden · ${inTagen(u)}</div></div>`; })()}
      <div class="card"><div class="stat num">${pad(next.length)}</div><div class="stat-label">kommende events</div></div>
    </div>
    <div class="grid-2 ${view === 'kalender' ? 'wide' : ''}" style="margin-top:14px">
      <div class="card"><h2 class="sec" style="margin-top:0">${view === 'kalender' ? 'kalender' : 'nächste termine'}
        <span class="toggle"><button class="${view !== 'kalender' ? 'on' : ''}" data-act="termView" data-v="liste">liste</button><button class="${view === 'kalender' ? 'on' : ''}" data-act="termView" data-v="kalender">kalender</button></span></h2>
        ${termine}</div>
      <div class="card plant-card"><h2 class="sec" style="margin-top:0;width:100%">dein ei</h2>${eggSVG(weekH / st.weekTarget, weekH - st.weekTarget, iso(mondayOf(today())))}<p class="muted" style="font-size:.85rem;margin:2px 0 0">${weekH >= st.weekTarget ? dinoOf(iso(mondayOf(today())))[0] + ' ist geschlüpft' + (weekH - st.weekTarget >= 1 ? ` · +${Math.floor(weekH - st.weekTarget)} farne` : '') : eggText(weekH / st.weekTarget)}</p>
        <div class="muted">${Math.round(weekH / st.weekTarget * 100)} % der woche</div></div>
    </div>
    ${A.dueWaits().length ? `<h2 class="sec">heute nachfassen <small>${A.dueWaits().length}</small></h2>${A.dueWaits().map(w => A.waitRow(w)).join('')}` : ''}
    <h2 class="sec">heute</h2>${todays.map(taskRow).join('') ? `<div class="group">${todays.map(taskRow).join('')}</div>` : '<p class="muted">nichts mehr für heute ✿</p>'}`;
  },
  forms: { saveTask: aufgabenPage.forms.saveTask, ...A.forms },
  edits: aufgabenPage.edits,
  inputs: aufgabenPage.inputs,
  actions: {
    ...aufgabenPage.actions, // contient aussi A.actions
    bilanz(el, ctx) { ui.bilanz = el.dataset.v === '1'; ctx.render(); },
    goto(el, ctx) { ctx.go('work', el.dataset.pg); },
    termView(el, ctx) { local.set('termView', el.dataset.v); ctx.render(); },
    calMove(el, ctx) { const m = ui.month || new Date(new Date().getFullYear(), new Date().getMonth(), 1); ui.month = new Date(m.getFullYear(), m.getMonth() + +el.dataset.n, 1); ctx.render(); },
  },
};
