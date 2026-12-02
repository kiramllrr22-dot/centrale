// saison : toutes mes courses sur une frise de 12 mois, avec les termine (stnr-prod, onreg…) et les semaines chargées.
import * as M from '../model.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, mondayOf, pad } from '../util.js';

const MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
const ui = { start: null };
const startMonth = () => ui.start || (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
const shape = l => /stnr/i.test(l) ? 'sq' : /onreg|anmeldung/i.test(l) ? 'tri' : 'dot';

function render() {
  const s = startMonth(), e = new Date(s.getFullYear(), s.getMonth() + 12, 1), from = iso(s), to = iso(addDays(e, -1));
  const span = (e - s) / 864e5, pos = d => ((parseIso(d) - s) / 864e5) / span * 100;
  const evs = M.myEvents().filter(v => v.date && (v.dateEnd || v.date) >= from && v.date <= to);
  // charge par semaine : jours de course + termine
  const load = {};
  const add = (d, w) => { if (d < from || d > to) return; const k = iso(mondayOf(parseIso(d))); load[k] = (load[k] || 0) + w; };
  evs.forEach(v => { add(v.date, 2); (v.ms || []).forEach(m => m.date && add(m.date, 1)); });
  const weeks = []; for (let w = mondayOf(s); w < e; w = addDays(w, 7)) weeks.push(iso(w));
  const max = Math.max(3, ...Object.values(load));
  const busy = weeks.filter(w => (load[w] || 0) >= 4).sort();
  const months = [...Array(12)].map((_, i) => new Date(s.getFullYear(), s.getMonth() + i, 1));
  const t = todayIso(), tx = t >= from && t <= to ? pos(t) : null;
  return `<h1 class="title">saison</h1><p class="subtitle">${pad(evs.length)} rennen · ■ stnr-prod · ▲ onreg / anmeldung · ● andere termine</p>
    <div class="weeknav"><button class="btn small" data-act="sMove" data-n="-3" aria-label="früher">‹</button><b>${MON[s.getMonth()]} ${s.getFullYear()} – ${MON[(s.getMonth() + 11) % 12]} ${new Date(e - 1).getFullYear()}</b><button class="btn small" data-act="sMove" data-n="3" aria-label="später">›</button>${ui.start ? '<button class="btn small" data-act="sToday">heute</button>' : ''}</div>
    <div class="card saison">
      <div class="sz-row sz-head"><span></span><div class="sz-track">${months.map(m => `<span style="left:${pos(iso(m))}%">${MON[m.getMonth()]}</span>`).join('')}</div></div>
      <div class="sz-row"><span class="muted">belastung</span><div class="sz-track">${weeks.map(w => `<i class="sz-load" style="left:${pos(w)}%;width:${700 / span}%;opacity:${Math.min(1, (load[w] || 0) / max) * .9 + .05}" title="woche ${fmt(w)} · ${load[w] || 0}"></i>`).join('')}</div></div>
      ${evs.map(v => `<div class="sz-row"><span title="${esc(v.name)}"><b style="color:${v.color}">●</b> ${esc(v.name)}</span><div class="sz-track">
          ${tx != null ? `<i class="sz-today" style="left:${tx}%"></i>` : ''}
          ${(v.ms || []).filter(m => m.date && m.date >= from && m.date <= to).map(m => `<i class="sz-ms ${shape(m.label)}" style="left:${pos(m.date)}%;--c:${v.color}" title="${esc(m.label)} · ${fmt(m.date)}"></i>`).join('')}
          <i class="sz-race" style="left:${pos(v.date)}%;width:${Math.max(.6, ((parseIso(v.dateEnd || v.date) - parseIso(v.date)) / 864e5 + 1) / span * 100)}%;--c:${v.color}" title="${esc(v.name)} · ${fmt(v.date)}"></i></div></div>`).join('') || '<p class="muted">keine rennen in diesem zeitraum.</p>'}
    </div>
    <h2 class="sec">volle wochen <small>${busy.length}</small></h2>
    ${busy.map(w => { const we = iso(addDays(parseIso(w), 6)); const items = [];
      evs.forEach(v => { if (v.date >= w && v.date <= we) items.push(`<b style="color:${v.color}">●</b> ${esc(v.name)} · rennen`); (v.ms || []).forEach(m => { if (m.date >= w && m.date <= we) items.push(`<b style="color:${v.color}">●</b> ${esc(v.name)} · ${esc(m.label)}`); }); });
      return `<div class="term"><span class="num muted">${fmt(w)} – ${fmt(we)}</span><span>${items.join('<br>')}</span></div>`; }).join('') || '<p class="muted">keine besonders vollen wochen ✿</p>'}`;
}

export default {
  render,
  actions: {
    sMove(el, ctx) { const s = startMonth(); ui.start = new Date(s.getFullYear(), s.getMonth() + +el.dataset.n, 1); ctx.render(); },
    sToday(el, ctx) { ui.start = null; ctx.render(); },
  },
  reset() { ui.start = null; },
};
