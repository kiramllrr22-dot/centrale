// stnr-produktion : vue d'ensemble des productions de dossards par course ; l'outil complet est tools/stnr.html
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, daysTo, pad } from '../util.js';

const STATUS = [['offen', 'offen'], ['arbeit', 'in arbeit'], ['printcenter', 'beim printcenter'], ['kontrolliert', 'kontrolliert ✓']];
const ui = { past: false };
const prodDate = e => (e.ms || []).find(m => /stnr/i.test(m.label) && m.date)?.date || null;

export default {
  render() {
    const evs = M.myEvents().filter(e => e.date && (ui.past || daysTo(e.date) >= -3))
      .map(e => ({ e, d: prodDate(e) })).sort((a, b) => (a.d || a.e.date).localeCompare(b.d || b.e.date));
    const open = evs.filter(x => (x.e.stnrStatus || 'offen') !== 'kontrolliert').length;
    return `<h1 class="title">stnr-produktion</h1><p class="subtitle">${pad(open)} produktionen offen · das werkzeug öffnet sich pro rennen, mit eigener speicherung</p>
    <div class="toolbar"><a class="btn" href="tools/stnr.html" target="_blank" rel="noopener">werkzeug ohne event öffnen</a>
      <label class="chk"><input type="checkbox" data-act="stnrPast" ${ui.past ? 'checked' : ''}> vergangene</label></div>
    ${evs.map(({ e, d }) => {
      const st = e.stnrStatus || 'offen', dd = d ? daysTo(d) : null;
      return `<div class="card stnr-row ${st === 'kontrolliert' ? 'ok' : ''}" style="--gc:${e.color}"><div class="bar"></div>
        <div class="stnr-main"><b>${esc(e.name)}</b> <span class="muted">· rennen ${fmt(e.date)}</span>
          <div class="muted">${d ? `stnr-prod ${fmt(d)} · <span class="${dd !== null && dd < 3 && st !== 'kontrolliert' ? 'warn' : ''}">${dd >= 0 ? 'in ' + dd + ' tagen' : 'vor ' + -dd + ' tagen'}</span>` : 'kein « stnr-prod »-termin im event'}</div></div>
        <select data-stnrst="${e.id}" aria-label="status">${STATUS.map(([k, l]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <a class="btn primary" href="tools/stnr.html?ev=${e.id}&name=${encodeURIComponent(e.name + ' ' + e.date.slice(0, 4))}" target="_blank" rel="noopener">öffnen</a></div>`;
    }).join('') || '<p class="muted empty">keine kommenden rennen.</p>'}
    <p class="muted" style="font-size:.85rem;margin-top:12px">die dateien (excel, emm, gzd) bleiben im browser dieses computers — sie werden nicht hochgeladen, weil sie teilnehmerdaten enthalten.</p>`;
  },
  actions: { stnrPast(el, ctx) { ui.past = el.checked; ctx.render(); } },
};

document.addEventListener('change', e => {
  const id = e.target.dataset?.stnrst; if (!id) return;
  const ev = db.get(id); db.put('event', { ...ev, stnrStatus: e.target.value });
});
