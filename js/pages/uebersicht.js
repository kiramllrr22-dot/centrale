import * as M from '../model.js';
import { nextMeeting } from './ssm.js';
import * as db from '../db.js';
import { isSsm } from './finanzen.js';
import { esc, pad, fmt, daysTo, hhmm, local } from '../util.js';
import { plantSVG, calendar } from '../widgets.js';
import { taskRow, todayList } from './aufgaben.js';

const ui = { month: null };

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

    return `<h1 class="title">übersicht</h1><p class="subtitle">was heute zählt</p>
    <div class="grid">
      <div class="card"><div class="stat num">${pad(todays.length)}</div><div class="stat-label">aufgaben heute / überfällig</div></div>
      <div class="card"><div class="stat num">${hhmm(weekH)}</div><div class="stat-label">diese woche · ziel ${st.weekTarget}h</div></div>
      <div class="card"><div class="stat num">${pad(next.length)}</div><div class="stat-label">kommende events</div></div>
    </div>
    <div class="grid-2 ${view === 'kalender' ? 'wide' : ''}" style="margin-top:14px">
      <div class="card"><h2 class="sec" style="margin-top:0">${view === 'kalender' ? 'kalender' : 'nächste termine'}
        <span class="toggle"><button class="${view !== 'kalender' ? 'on' : ''}" data-act="termView" data-v="liste">liste</button><button class="${view === 'kalender' ? 'on' : ''}" data-act="termView" data-v="kalender">kalender</button></span></h2>
        ${termine}</div>
      <div class="card plant-card"><h2 class="sec" style="margin-top:0;width:100%">deine pflanze</h2>${plantSVG(weekH / st.weekTarget)}
        <div class="muted">${Math.round(weekH / st.weekTarget * 100)} % der woche</div></div>
    </div>
    <h2 class="sec">heute</h2>${todays.map(taskRow).join('') ? `<div class="group">${todays.map(taskRow).join('')}</div>` : '<p class="muted">nichts mehr für heute ✿</p>'}`;
  },
  actions: {
    termView(el, ctx) { local.set('termView', el.dataset.v); ctx.render(); },
    calMove(el, ctx) { const m = ui.month || new Date(new Date().getFullYear(), new Date().getMonth(), 1); ui.month = new Date(m.getFullYear(), m.getMonth() + +el.dataset.n, 1); ctx.render(); },
  },
};
