// saison : toutes mes courses sur une frise de 12 mois, avec les termine (stnr-prod, onreg…) et les semaines chargées.
import * as M from '../model.js';
import * as db from '../db.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, mondayOf, pad, local, vorOrtIch } from '../util.js';

const MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
const ui = { start: null, view: local.get('saisonView', 'liste'), termine: local.get('saisonTermine', false), filt: local.get('saisonFilter', 'alle') };
const WT = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'];
const startMonth = () => ui.start || new Date(new Date().getFullYear(), 0, 1); // une année civile entière (jan–déc)
const shape = l => /stnr/i.test(l) ? 'sq' : /onreg|anmeldung/i.test(l) ? 'tri' : 'dot';

function render() {
  const s = startMonth(), e = new Date(s.getFullYear(), s.getMonth() + 12, 1), from = iso(s), to = iso(addDays(e, -1));
  const span = (e - s) / 864e5, pos = d => ((parseIso(d) - s) / 864e5) / span * 100;
  // filtre : alle · vor ort (j'y vais, aussi courses de collègues avec un einsatz à moi) · nur ssm (je suis responsable mais je n'y vais pas)
  const myEin = new Set(db.all('einsatz').map(x => x.event).filter(Boolean));
  const keep = v => ui.filt === 'vorort' ? (M.isMine(v) ? vorOrtIch(v) : myEin.has(v.id)) : ui.filt === 'ssm' ? M.isMine(v) && !vorOrtIch(v) : M.isMine(v);
  const evs = M.events().filter(v => v.date && (v.dateEnd || v.date) >= from && v.date <= to && keep(v));
  // charge par semaine : jours de course + termine
  const load = {};
  const add = (d, w) => { if (d < from || d > to) return; const k = iso(mondayOf(parseIso(d))); load[k] = (load[k] || 0) + w; };
  evs.forEach(v => { add(v.date, 2); (v.ms || []).forEach(m => m.date && add(m.date, 1)); });
  const weeks = []; for (let w = mondayOf(s); w < e; w = addDays(w, 7)) weeks.push(iso(w));
  const max = Math.max(3, ...Object.values(load));
  const busy = weeks.filter(w => (load[w] || 0) >= 4).sort();
  const months = [...Array(12)].map((_, i) => new Date(s.getFullYear(), s.getMonth() + i, 1));
  const t = todayIso(), tx = t >= from && t <= to ? pos(t) : null;
  // vue liste : mois par mois, toutes les dates (courses + termine) dans l'ordre
  const items = [];
  evs.forEach(v => { if (v.date >= from && v.date <= to) items.push({ d: v.date, v, l: 'rennen', race: true }); (v.ms || []).forEach(m => { if (m.date && m.date >= from && m.date <= to) items.push({ d: m.date, v, l: m.label }); }); });
  // courses rendues à un·e collègue : visibles en gris dans la liste, sans compter dans la charge
  M.events().filter(v => !M.isMine(v) && !evs.includes(v) && ui.filt === 'alle' && v.date >= from && v.date <= to).forEach(v => items.push({ d: v.date, v, l: 'rennen', race: true, kolleg: true }));
  items.sort((a, b) => a.d.localeCompare(b.d) || (b.race ? 1 : 0) - (a.race ? 1 : 0));
  const busyW = new Set(busy);
  const liste = months.map(m => { const ym = iso(m).slice(0, 7), L = items.filter(x => x.d.startsWith(ym)); if (!L.some(x => x.race || ui.termine)) return '';
    return `<div class="card sz-month"><h2 class="sec" style="margin-top:0">${MON[m.getMonth()]} ${m.getFullYear()} <small>${L.filter(x => x.race && !x.kolleg).length} rennen</small></h2>
      ${L.filter(x => x.race || ui.termine).map(x => { const wk = iso(mondayOf(parseIso(x.d))), dd = parseIso(x.d);
        if (x.race) { const ms = (x.v.ms || []).filter(m => m.date).sort((a, b) => a.date.localeCompare(b.date));
          if (x.kolleg) return `<div class="szr kolleg" style="--c:#B8B2BE"><div class="szr-day"><b>${dd.getDate()}</b><span>${WT[dd.getDay()]}</span></div><div><div class="szr-name">${esc(x.v.name)} <small class="muted">· macht ${esc(x.v.kollege || 'kollege')}</small></div></div><span></span></div>`;
          return `<div class="szr ${x.d < t ? 'past' : ''}" style="--c:${x.v.color}"><div class="szr-day"><b>${dd.getDate()}</b><span>${WT[dd.getDay()]}</span></div>
            <div><div class="szr-name">${esc(x.v.name)}${x.v.ort ? ` <small class="muted">· ${esc(x.v.ort)}</small>` : ''}</div>
            ${!ui.termine && ms.length ? `<div class="szr-ms">${ms.map(m => `<span class="${m.date < t ? 'done' : ''}">${esc(m.label)} ${fmt(m.date).slice(0, 5)}</span>`).join('')}</div>` : ''}</div>
            ${busyW.has(wk) ? '<span class="sz-busy">volle woche</span>' : '<span></span>'}</div>`; }
        return `<div class="sz-item ${x.d < t ? 'past' : ''}"><span class="num muted">${WT[dd.getDay()]} ${fmt(x.d)}</span><span><b style="color:${x.v.color}">●</b> ${esc(x.v.name)}</span><span class="tag">${esc(x.l)}</span>${busyW.has(wk) ? '<span class="sz-busy">volle woche</span>' : '<span></span>'}</div>`; }).join('')}</div>`; }).join('');
  const filt = `<span class="filters" style="margin:0 12px 0 auto">${[['alle', 'alle'], ['vorort', 'ich vor ort'], ['ssm', 'nur ssm (nicht vor ort)']].map(([k, l]) => `<button class="${ui.filt === k ? 'on' : ''}" data-act="sFilt" data-f="${k}">${l}</button>`).join('')}</span>`;
  const toggle = filt + `${ui.view === 'liste' ? `<label class="chk"><input type="checkbox" data-change="sTermine" ${ui.termine ? 'checked' : ''}> termine als eigene zeilen</label>` : ''}<span class="filters" style="margin:0 0 0 12px"><button class="${ui.view === 'liste' ? 'on' : ''}" data-act="sView" data-v="liste">liste</button><button class="${ui.view === 'frise' ? 'on' : ''}" data-act="sView" data-v="frise">zeitstrahl</button></span>`;
  if (ui.view === 'liste') return `<h1 class="title">saison</h1><p class="subtitle">${pad(evs.length)} rennen · alle termine monat für monat</p>
    <div class="weeknav"><button class="btn small" data-act="sMove" data-n="-12" aria-label="früher">‹</button><b>${s.getFullYear()}</b><button class="btn small" data-act="sMove" data-n="12" aria-label="später">›</button>${s.getFullYear() !== new Date().getFullYear() ? '<button class="btn small" data-act="sToday">heute</button>' : ''}${toggle}</div>
    ${liste || '<p class="muted">keine rennen in diesem zeitraum.</p>'}`;
  return `<h1 class="title">saison</h1><p class="subtitle">${pad(evs.length)} rennen · ■ stnr-prod · ▲ onreg / anmeldung · ● andere termine</p>
    <div class="weeknav"><button class="btn small" data-act="sMove" data-n="-12" aria-label="früher">‹</button><b>${s.getFullYear()}</b><button class="btn small" data-act="sMove" data-n="12" aria-label="später">›</button>${s.getFullYear() !== new Date().getFullYear() ? '<button class="btn small" data-act="sToday">heute</button>' : ''}${toggle}</div>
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
    sFilt(el, ctx) { ui.filt = el.dataset.f; local.set('saisonFilter', ui.filt); ctx.render(); },
    sView(el, ctx) { ui.view = el.dataset.v; local.set('saisonView', ui.view); ctx.render(); },
  },
  changes: { sTermine(el, ctx) { ui.termine = el.checked; local.set('saisonTermine', ui.termine); ctx.render(); } },
  reset() { ui.start = null; },
};
