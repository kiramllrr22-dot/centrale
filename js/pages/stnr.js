// stnr-produktion : vue d'ensemble des productions de dossards par course ; l'outil complet est tools/stnr.html
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, daysTo, pad } from '../util.js';
import reserve, { reserveOf } from './reserve.js';

const STATUS = [['offen', 'offen'], ['arbeit', 'in arbeit'], ['printcenter', 'beim printcenter'], ['kontrolliert', 'kontrolliert ✓']];
const ui = { past: false, q: '' };
// archiv der ansteuerungen (aus dem werkzeug « archiver dans tide »), nach jahr
function archiv() {
  const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const all = db.all('ansteuerung').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (!all.length) return `<h2 class="sec">ansteuerungen (archiv)</h2><p class="muted" style="font-size:.9rem">noch keine – im werkzeug « archiver dans tide » klicken, dann erscheint die seite hier und bleibt für nächstes jahr.</p>`;
  const words = norm(ui.q).split(/\s+/).filter(Boolean), list = all.filter(a => words.every(w => norm(`${a.name} ${a.note} ${a.date}`).includes(w)));
  const years = [...new Set(list.map(a => (a.date || '').slice(0, 4)))];
  return `<h2 class="sec">ansteuerungen (archiv)</h2><input type="search" data-input="ansQ" value="${esc(ui.q)}" placeholder="suchen (rennen, notiz, jahr)" style="max-width:320px;margin-bottom:8px">
    ${years.map(y => `<h3 class="muted" style="margin:10px 0 4px">${esc(y)}</h3>` + list.filter(a => (a.date || '').startsWith(y)).map(a => `<div class="card stnr-row"><div class="stnr-main"><b>${esc(a.name)}</b> <span class="muted">· produktion ${a.date ? fmt(a.date) : '—'}${a.who ? ' · ' + esc(a.who) : ''}</span>${a.note ? `<div class="muted">${esc(a.note)}</div>` : ''}</div>
      <button class="btn" data-act="ansOpen" data-id="${a.id}">ansehen / drucken</button><button class="ico" data-act="ansDel" data-id="${a.id}" aria-label="löschen">✕</button></div>`).join('')).join('') || '<p class="muted">nichts gefunden.</p>'}`;
}
const prodDate = e => (e.ms || []).find(m => /stnr/i.test(m.label) && m.date)?.date || null;

export default {
  reset: reserve.close,
  render() {
    if (reserve.active()) return reserve.render();
    const evs = M.myEvents().filter(e => e.date && (ui.past || daysTo(e.date) >= -3))
      .map(e => ({ e, d: prodDate(e) })).sort((a, b) => (a.d || a.e.date).localeCompare(b.d || b.e.date));
    const open = evs.filter(x => (x.e.stnrStatus || 'offen') !== 'kontrolliert').length;
    return `<h1 class="title">stnr-produktion</h1><p class="subtitle">${pad(open)} produktionen offen · das werkzeug öffnet sich pro rennen, mit eigener speicherung</p>
    <div class="toolbar"><a class="btn" href="tools/stnr.html" target="_blank" rel="noopener">werkzeug ohne event öffnen</a>
      <label class="chk"><input type="checkbox" data-act="stnrPast" ${ui.past ? 'checked' : ''}> vergangene</label></div>
    ${evs.map(({ e, d }) => {
      const st = e.stnrStatus || 'offen', rs = reserveOf(e.id)?.fix, dd = d ? daysTo(d) : null;
      return `<div class="card stnr-row ${st === 'kontrolliert' ? 'ok' : ''}" style="--gc:${e.color}"><div class="bar"></div>
        <div class="stnr-main"><b>${esc(e.name)}</b> <span class="muted">· rennen ${fmt(e.date)}</span>
          <div class="muted">${d ? `stnr-prod ${fmt(d)} · <span class="${dd !== null && dd < 3 && st !== 'kontrolliert' ? 'warn' : ''}">${dd >= 0 ? 'in ' + dd + ' tagen' : 'vor ' + -dd + ' tagen'}</span>` : 'kein « stnr-prod »-termin im event'}</div></div>
        <select data-stnrst="${e.id}" aria-label="status">${STATUS.map(([k, l]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn" data-act="rsOpen" data-id="${e.id}">reserve${rs === null || rs === undefined ? '' : ` · ${rs} ✓`}</button>
        <a class="btn primary" href="tools/stnr.html?ev=${e.id}&name=${encodeURIComponent(e.name + ' ' + e.date.slice(0, 4))}&date=${e.date}" target="_blank" rel="noopener">öffnen</a></div>`;
    }).join('') || '<p class="muted empty">keine kommenden rennen.</p>'}
    ${archiv()}
    <p class="muted" style="font-size:.85rem;margin-top:12px">die dateien (excel, emm, gzd) bleiben im browser dieses computers — sie werden nicht hochgeladen, weil sie teilnehmerdaten enthalten.</p>`;
  },
  changes: reserve.changes,
  files: reserve.files,
  actions: {
    ...reserve.actions,
    rsOpen(el, ctx) { reserve.open(el.dataset.id); ctx.render(); window.scrollTo(0, 0); },
    stnrPast(el, ctx) { ui.past = el.checked; ctx.render(); },
    ansOpen(el) {
      const a = db.get(el.dataset.id); if (!a) return;
      const w = window.open('', '_blank'); if (!w) return;
      w.document.write(`<!doctype html><title>Ansteuerung</title><style>@page{size:A4;margin:0}html,body{margin:0}svg{display:block}</style>${a.svg}`); w.document.close();
    },
    ansDel(el, ctx) { const a = db.get(el.dataset.id); if (a && confirm(`ansteuerung « ${a.name} » löschen ?`)) { db.del(a.id); ctx.render(); } },
  },
  inputs: { ansQ(el, ctx) { ui.q = el.value; ctx.render(); setTimeout(() => { const i = document.querySelector('[data-input=ansQ]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); } },
};

document.addEventListener('change', e => {
  const id = e.target.dataset?.stnrst; if (!id) return;
  const ev = db.get(id); db.put('event', { ...ev, stnrStatus: e.target.value });
});
