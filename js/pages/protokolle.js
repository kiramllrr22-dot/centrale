// protokolle : event-protokolle (eigene + pdf der kolleg·innen), suche plein texte + tags
import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, fmt, todayIso, toast } from '../util.js';

export const TAGS = ['rundenrennen', 'teams', 'virtuelle teams', 'etappen', 'staffel', 'kids', 'racemap / tracking', 'mylaps', 'rms', 'spezialwertung'];
export const RATINGS = ['--------', 'perfekt', 'gut', 'problemlos', 'mit problemen'];
export const HEAD = [['raceNr', 'racenr'], ['datum', 'datum'], ['ssm', 'ssm'], ['team', 'einsatz-team'], ['vorm', 'vormeldungen'], ['nachm', 'nachmeldungen'], ['klass', 'klassiert']];
export const FIELDS = [
  ['gesamteindruck', 'gesamteindruck', 1], ['orga', 'zusammenarbeit orga', 1], ['vorbereitung', 'vorbereitung datasport', 1], ['meldewesen', 'meldewesen', 1],
  ['onlineNach', 'online-nachmeldungen', 1], ['nachmeldungen', 'nachmeldungen', 1], ['start', 'start', 1], ['splits', 'splits / aussenstellen', 1],
  ['zeitmessung', 'zeitmessung / auswertung', 1], ['teamDs', 'team datasport', 1], ['exporte', 'daten-exporte', 1], ['produkte', 'produkte', 1],
  ['helfer', 'helfer veranstalter', 1], ['defekte', 'defekte / probleme material', 1], ['dispo', 'material dispo zuviel / zuwenig', 0], ['fahrzeuge', 'fahrzeuge', 0],
  ['zusatz', 'zusatzleistungen', 0], ['bewaehrt', 'was hat sich bewährt', 0], ['aendern', 'was müsste geändert werden', 0], ['bemerkungen', 'allgemeine bemerkungen', 0],
];
// mes champs à moi, en plus de l'event-protokoll officiel
export const EXTRA = [['config', 'besondere konfiguration (rr14, emm …)'], ['naechstes', 'fürs nächste mal']];

const ui = { q: '', tag: null, src: 'alle', open: null, edit: null };
const all = () => db.all('protokoll').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
export const forEvent = id => all().find(p => p.event === id) || null;

const autoTags = text => {
  const t = text.toLowerCase(), out = [];
  if (/runde|rundenrennen|lap/.test(t)) out.push('rundenrennen');
  if (/virtuell/.test(t)) out.push('virtuelle teams');
  if (/teamwertung|team-?anmeldung|teamkategorie|mannschaftswertung|firmenlauf/.test(t)) out.push('teams');
  if (/etappe|stage/.test(t)) out.push('etappen');
  if (/staffel|relais/.test(t)) out.push('staffel');
  if (/kids|kinder|schüler/.test(t)) out.push('kids');
  if (/racemap|tracking|tracker|gps/.test(t)) out.push('racemap / tracking');
  if (/mylaps/.test(t)) out.push('mylaps');
  if (/\brms\b/.test(t)) out.push('rms');
  return [...new Set(out)];
};
const textOf = p => [p.name, p.ssm, p.tech, ...(p.tags || []), ...FIELDS.map(([k]) => p[k]), ...EXTRA.map(([k]) => p[k]), p.text].filter(Boolean).join('\n');

/* ---------- import pdf « event-protokoll » ---------- */
async function readPdfText(file) {
  const pdfjs = await import('../lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let out = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent(); let lastY = null;
    c.items.forEach(it => { const y = Math.round(it.transform[5]); out += (lastY !== null && Math.abs(y - lastY) > 2 ? '\n' : ' ') + it.str; lastY = y; });
    out += '\n';
  }
  return out.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}
function parseKollege(text) {
  const g = re => (text.match(re) || [])[1]?.trim() || '';
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const iRace = lines.findIndex(l => /^racenr/i.test(l));
  let name = iRace > 0 ? lines[iRace - 1] : '';
  if (/^(event-protokoll|datum|zeit|seite|\d)/i.test(name)) name = '';
  const d = g(/Datum:\s*\S*\s*(\d{1,2}\.\d{1,2}\.\d{4})/);
  return { name: name || g(/^(.*\d{4})$/m), raceNr: g(/RaceNr:\s*(\d+)/), date: d ? d.split('.').reverse().map(x => x.padStart(2, '0')).join('-') : '', ssm: g(/SSM:\s*([^\n]+?)(?:\s{2,}|Total|\n|$)/), tech: g(/Technologie:\s*([^\n]+)/) };
}

/* ---------- éditeur (réutilisé par durchführung) ---------- */
export function editor(p, opts = {}) {
  const sel = (k, v) => `<select data-pf="${k}.r" class="pr-sel">${RATINGS.map(r => `<option ${r === (v || '--------') ? 'selected' : ''}>${r}</option>`).join('')}</select>`;
  return `<form class="card pr-form" data-form="${opts.form || 'savePr'}">
    ${opts.noName ? '' : `<div class="fgrid"><label>rennen<input name="name" value="${esc(p.name || '')}" required></label><label>datum<input type="date" name="date" value="${esc(p.date || todayIso())}"></label></div>`}
    <div class="fgrid" style="margin-top:8px">${HEAD.map(([k, l]) => `<label>${l}<input name="${k}" value="${esc(p[k] || '')}"></label>`).join('')}</div>
    <h3 class="sub">tags</h3><div class="tagpick">${TAGS.map(t => `<label class="chk"><input type="checkbox" name="tag" value="${esc(t)}" ${(p.tags || []).includes(t) ? 'checked' : ''}> ${t}</label>`).join('')}</div>
    <div class="pr-grid">${EXTRA.map(([k, l]) => `<div class="pr-box mine"><div class="pr-top"><h3>${l}</h3></div><textarea name="${k}" rows="3">${esc(p[k] || '')}</textarea></div>`).join('')}
    ${FIELDS.map(([k, l, r]) => `<div class="pr-box"><div class="pr-top"><h3>${l}</h3>${r ? sel(k, p[k + 'R']) : ''}<button type="button" class="cpy" data-act="prCopy" data-k="${k}">kopieren</button></div><textarea name="${k}" rows="2" placeholder="-">${esc(p[k] || '')}</textarea></div>`).join('')}</div>
    <div class="dlg-actions">${opts.cancel ? '<button type="button" class="btn" data-act="cancelPr">abbrechen</button>' : ''}<button type="button" class="btn" data-act="prCopyAll">alles kopieren</button><button class="btn primary">speichern</button></div>
  </form>`;
}
export function readEditor(form, base = {}) {
  const v = { ...base };
  ['name', 'date', ...HEAD.map(h => h[0]), ...FIELDS.map(f => f[0]), ...EXTRA.map(e => e[0])].forEach(k => { if (form.elements[k]) v[k] = form.elements[k].value.trim(); });
  form.querySelectorAll('[data-pf]').forEach(s => { v[s.dataset.pf.replace('.r', 'R')] = s.value; });
  v.tags = [...form.querySelectorAll('[name=tag]:checked')].map(c => c.value);
  return v;
}
async function copy(text, el) { try { await navigator.clipboard.writeText(text); el.textContent = '✓ kopiert'; } catch { el.textContent = 'kopieren nicht möglich'; } setTimeout(() => el.textContent = 'kopieren', 1400); }
export const copyActions = {
  prCopy(el) { const ta = el.closest('.pr-box').querySelector('textarea'); copy(ta.value, el); },
  prCopyAll(el) {
    const f = el.closest('form'), p = readEditor(f);
    const txt = HEAD.map(([k, l]) => `${l}: ${p[k] || ''}`).join('\n') + '\n\n' + FIELDS.map(([k, l, r]) => `${l}${r ? ' (' + (p[k + 'R'] || '--------') + ')' : ''}\n${p[k] || '-'}`).join('\n\n');
    copy(txt, el);
  },
};

/* ---------- vue ---------- */
function snippet(p) {
  if (!ui.q) return '';
  const q = ui.q.toLowerCase(), hits = textOf(p).split(/\n|(?<=[.!?])\s+/).filter(l => l.toLowerCase().includes(q)).slice(0, 4);
  const mark = s => esc(s).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`);
  return hits.map(h => `<p class="hit">${mark(h.slice(0, 260))}</p>`).join('');
}
function card(p) {
  const ev = M.evById(p.event), open = ui.open === p.id;
  const filled = FIELDS.filter(([k]) => p[k]);
  return `<article class="card pr-card">
    <div class="row"><div><b>${esc(p.name || ev?.name || '—')}</b> <span class="muted num">${fmt(p.date)}</span>
      <span class="tag ${p.source === 'kollege' ? 'jaune' : ''}">${p.source === 'kollege' ? 'kolleg·in' : 'eigen'}</span>${p.ssm ? ` <span class="muted">· ${esc(p.ssm)}</span>` : ''}</div>
      <div><button class="ico" data-act="togglePr" data-id="${p.id}" aria-label="details">${open ? '▴' : '▾'}</button>${p.source !== 'kollege' ? `<button class="ico" data-act="editPr" data-id="${p.id}" aria-label="bearbeiten">✎</button>` : ''}<button class="ico" data-act="delPr" data-id="${p.id}" aria-label="löschen">✕</button></div></div>
    <div class="chips">${(p.tags || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}${p.tech ? `<span class="chip muted">${esc(p.tech)}</span>` : ''}</div>
    ${p.naechstes ? `<p class="next-time">→ ${esc(p.naechstes)}</p>` : ''}
    ${snippet(p)}
    ${open ? `<div class="pr-detail">${p.config ? `<p><b>konfiguration</b><br>${esc(p.config)}</p>` : ''}${filled.map(([k, l]) => `<p><b>${l}</b>${p[k + 'R'] && p[k + 'R'] !== '--------' ? ` <span class="tag">${esc(p[k + 'R'])}</span>` : ''}<br>${esc(p[k])}</p>`).join('')}
      ${p.text ? `<details><summary>ganzer text</summary><pre class="texte">${esc(p.text)}</pre></details>` : ''}
      ${p.source === 'kollege' ? `<div class="tagpick">${TAGS.map(t => `<label class="chk"><input type="checkbox" data-act="tagToggle" data-id="${p.id}" value="${esc(t)}" ${(p.tags || []).includes(t) ? 'checked' : ''}> ${t}</label>`).join('')}</div>` : ''}</div>` : ''}
  </article>`;
}

export default {
  render() {
    if (ui.edit) return `<h1 class="title">protokolle</h1><p class="subtitle">${ui.edit.id ? 'protokoll bearbeiten' : 'neues protokoll'}</p>${editor(ui.edit, { cancel: true })}`;
    const q = ui.q.toLowerCase();
    const list = all().filter(p => (ui.src === 'alle' || (ui.src === 'eigen') === (p.source !== 'kollege')) && (!ui.tag || (p.tags || []).includes(ui.tag)) && (!q || textOf(p).toLowerCase().includes(q)));
    const counts = {}; all().forEach(p => (p.tags || []).forEach(t => counts[t] = (counts[t] || 0) + 1));
    return `<h1 class="title">protokolle</h1><p class="subtitle">aus allen rennen lernen — eigene und von kolleg·innen</p>
    <div class="toolbar"><input type="search" data-input="prSearch" value="${esc(ui.q)}" placeholder="suchen : rundenrennen, startrevolver, mylaps …" aria-label="suchen">
      <label class="btn file">📄 pdf importieren<input type="file" accept="application/pdf,.pdf" multiple data-change="prPdf" hidden></label>
      <button class="btn primary" data-act="newPr">+ eigenes protokoll</button></div>
    <div class="filters">${['alle', 'eigen', 'kollegen'].map(s => `<button class="${ui.src === s ? 'on' : ''}" data-act="prSrc" data-s="${s}">${s}</button>`).join('')}
      <span class="sep"></span>${TAGS.filter(t => counts[t]).map(t => `<button class="${ui.tag === t ? 'on' : ''}" data-act="prTag" data-t="${esc(t)}">${t} <small>${counts[t]}</small></button>`).join('')}</div>
    <p class="muted" style="font-size:.85rem">${list.length} protokolle${ui.q || ui.tag ? ' gefunden' : ''}</p>
    ${list.map(card).join('') || '<p class="muted empty">noch keine protokolle. importiere ein pdf oder schreib dein eigenes ✿</p>'}`;
  },
  actions: {
    ...copyActions,
    newPr(el, ctx) { ui.edit = { source: 'eigen', tags: [] }; ctx.render(); },
    editPr(el, ctx) { ui.edit = db.get(el.dataset.id); ctx.render(); window.scrollTo(0, 0); },
    cancelPr(el, ctx) { ui.edit = null; ctx.render(); },
    delPr(el, ctx) { if (confirm('protokoll löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    togglePr(el, ctx) { ui.open = ui.open === el.dataset.id ? null : el.dataset.id; ctx.render(); },
    prSrc(el, ctx) { ui.src = el.dataset.s; ctx.render(); },
    prTag(el, ctx) { ui.tag = ui.tag === el.dataset.t ? null : el.dataset.t; ctx.render(); },
    tagToggle(el, ctx) { const p = db.get(el.dataset.id), t = new Set(p.tags || []); el.checked ? t.add(el.value) : t.delete(el.value); db.put('protokoll', { ...p, tags: [...t] }); },
  },
  forms: {
    savePr(form, ctx) { const p = readEditor(form, ui.edit); if (!p.name) return; db.put('protokoll', { ...p, source: 'eigen' }); ui.edit = null; toast('gespeichert'); ctx.render(); },
  },
  inputs: { prSearch(el, ctx) { ui.q = el.value; ctx.render(); const s = $('[data-input=prSearch]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); } },
  files: {
    async prPdf(_f, ctx, files) {
      let n = 0;
      for (const file of files) {
        try {
          const text = await readPdfText(file), h = parseKollege(text);
          db.put('protokoll', { source: 'kollege', ...h, name: h.name || file.name.replace(/\.pdf$/i, ''), text, tags: autoTags(text), file: file.name }); n++;
        } catch (e) { toast(file.name + ' : nicht lesbar'); }
      }
      if (n) toast(`${n} protokoll(e) importiert — tags bitte prüfen`); ctx.render();
    },
  },
};
