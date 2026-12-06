// durchführung : une fiche par course. checklists (vorlage privée dans la base), points « vor ort »
// de l'event, de la série et des aufgaben, mails, protokoll, notizen. outils terrain : tools/werkzeuge.html
import * as db from '../db.js';
import { idCard } from '../arbeit.js';
import * as M from '../model.js';
import { $, esc, fmt, daysTo, todayIso, toast, uuid } from '../util.js';
import { editor as prEditor, readEditor as prRead, copyActions, forEvent } from './protokolle.js';

const TABS = [['vorbereitung', 'vorbereitung'], ['vorort', 'vor ort'], ['mails', 'mails'], ['protokoll', 'protokoll'], ['notizen', 'notizen']];
const ui = { ev: null, tab: 'vorbereitung', editTpl: false };
const tpl = () => ({ vorbereitung: [], vorort: [], mailItems: [], hinweise: {}, ...db.single('dfvorlage') });
const sheetOf = evId => db.all('df').find(s => s.event === evId) || { event: evId, checked: {}, hidden: {}, custom: {}, mails: [{ id: 'welcome', name: 'welcome mail', date: '', checked: {}, sent: null }], notes: '' };
const saveSheet = s => db.put('df', s);

function pickEvent() {
  const evs = M.myEvents().filter(e => e.date);
  if (ui.ev && M.evById(ui.ev)) return M.evById(ui.ev);
  return evs.filter(e => daysTo(e.date) >= -1).sort((a, b) => a.date.localeCompare(b.date))[0] || evs.sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

function checklist(ev, s, key) {
  const secs = tpl()[key] || [];
  if (!secs.length) return `<p class="hint">noch keine vorlage. unten « vorlage importieren » mit der datei von claude.</p>`;
  let total = 0, done = 0;
  const html = secs.map(sec => {
    const items = sec.items.map((it, i) => ({ id: `${sec.key}::${i}`, ...it })).filter(it => !s.hidden[it.id])
      .concat((s.custom[sec.key] || []).map((t, i) => ({ id: `${sec.key}::c${i}`, t, custom: i })));
    if (!items.length) return '';
    const d = items.filter(it => s.checked[it.id]).length; total += items.length; done += d;
    return `<details class="card df-sec" ${d < items.length ? 'open' : ''}><summary><b>${esc(sec.name)}</b> <span class="muted num">${d}/${items.length}</span></summary>
      ${items.map(it => `<div class="df-item ${s.checked[it.id] ? 'done' : ''}"><label class="chk"><input type="checkbox" data-act="dfCheck" data-id="${esc(it.id)}" ${s.checked[it.id] ? 'checked' : ''}> <span>${esc(it.t)}</span></label>
        ${it.code ? `<button type="button" class="code" data-act="dfCode" data-code="${esc(it.code)}" title="kopieren">${esc(it.code)}</button>` : ''}
        <button class="ico" data-act="dfHide" data-id="${esc(it.id)}" data-custom="${it.custom ?? ''}" data-sec="${esc(sec.key)}" title="für dieses rennen ausblenden" aria-label="ausblenden">✕</button></div>`).join('')}
      <form class="add-row df-add" data-form="dfAdd" data-sec="${esc(sec.key)}"><input type="text" name="t" placeholder="punkt hinzufügen …" aria-label="punkt hinzufügen"><button class="btn small">nur hier</button><button type="button" class="btn small" data-act="dfAddTpl" data-sec="${esc(sec.key)}" data-key="${key}">in vorlage</button></form>
    </details>`;
  }).join('');
  const hidN = Object.keys(s.hidden).filter(k => secs.some(sec => k.startsWith(sec.key + '::'))).length;
  return `<div class="progress"><i style="width:${total ? done / total * 100 : 0}%"></i></div><p class="muted num" style="margin-top:-8px">${done}/${total} erledigt</p>
    ${tpl().hinweise?.[key] ? `<p class="notes">⚑ ${esc(tpl().hinweise[key])}</p>` : ''}${html}
    ${hidN ? `<button class="btn small" data-act="dfUnhide" data-key="${key}">${hidN} ausgeblendete punkte zeigen</button>` : ''}`;
}

function vorOrtBox(ev) {
  const se = ev.serie && db.get(ev.serie);
  const tasks = M.tasks().filter(t => t.event === ev.id && t.vorOrt);
  return `<div class="card df-vo"><h2 class="sec" style="margin-top:0">vor ort beachten</h2>${idCard(ev)}
    ${ev.notes ? `<p class="notes">⚑ ${esc(ev.notes)}</p>` : ''}${se?.notes ? `<p class="notes">⚑ serie ${esc(se.name)} : ${esc(se.notes)}</p>` : ''}
    ${tasks.map(t => `<div class="df-item ${M.isDone(t) ? 'done' : ''}"><label class="chk"><input type="checkbox" data-act="dfTask" data-id="${t.id}" ${M.isDone(t) ? 'checked' : ''}> <span>${esc(t.title)}</span></label></div>`).join('')}
    ${!ev.notes && !se?.notes && !tasks.length ? '<p class="muted">nichts besonderes. tipp : in den aufgaben « vor ort » ankreuzen oder im event « vor ort beachten » ausfüllen.</p>' : ''}
  </div>`;
}

function mails(s) {
  const items = tpl().mailItems || [];
  return s.mails.map(m => {
    const d = items.filter((_, i) => m.checked[i]).length;
    return `<div class="card df-mail ${m.sent ? 'sent' : ''}"><div class="row"><input type="text" value="${esc(m.name)}" data-mailname="${m.id}" aria-label="name" class="df-mailname">
      <span class="muted num">${d}/${items.length}</span>
      <input type="date" value="${esc(m.date || '')}" data-maildate="${m.id}" aria-label="versand am">
      <button class="btn small ${m.sent ? 'primary' : ''}" data-act="mailSent" data-id="${m.id}">${m.sent ? '✓ versendet ' + new Date(m.sent).toLocaleDateString('de-CH') : 'als versendet markieren'}</button>
      ${m.id !== 'welcome' ? `<button class="ico" data-act="mailDel" data-id="${m.id}" aria-label="löschen">✕</button>` : ''}</div>
      ${items.map((t, i) => `<div class="df-item ${m.checked[i] ? 'done' : ''}"><label class="chk"><input type="checkbox" data-act="mailCheck" data-id="${m.id}" data-i="${i}" ${m.checked[i] ? 'checked' : ''}> <span>${esc(t)}</span></label></div>`).join('')}</div>`;
  }).join('') + `<button class="btn" data-act="mailAdd">+ neues mail</button>`;
}

export default {
  render() {
    const ev = pickEvent(), hasTpl = (tpl().vorbereitung || []).length;
    const evs = M.myEvents().filter(e => e.date).sort((a, b) => b.date.localeCompare(a.date));
    if (!ev) return `<h1 class="title">durchführung</h1><p class="muted empty">zuerst ein event mit datum anlegen.</p>`;
    ui.ev = ev.id;
    const s = sheetOf(ev.id), pr = forEvent(ev.id) || { event: ev.id, name: ev.name, date: ev.date, tags: [] };
    const body = ui.tab === 'vorbereitung' ? checklist(ev, s, 'vorbereitung')
      : ui.tab === 'vorort' ? vorOrtBox(ev) + checklist(ev, s, 'vorort')
      : ui.tab === 'mails' ? mails(s)
      : ui.tab === 'protokoll' ? `<p class="muted" style="font-size:.9rem">füllt sich während oder nach dem rennen. erscheint automatisch in « protokolle » (suche).</p>${prEditor(pr, { form: 'dfPr', noName: true })}`
      : `<textarea class="df-notes" data-input="dfNotes" placeholder="freie notizen für dieses rennen …">${esc(s.notes || '')}</textarea>`;
    return `<div class="no-print"><h1 class="title">durchführung</h1><p class="subtitle">ein blatt pro rennen</p>
      <div class="toolbar"><select data-change-ev aria-label="event">${evs.map(e => `<option value="${e.id}" ${e.id === ev.id ? 'selected' : ''}>${esc(e.name)} · ${fmt(e.date)}</option>`).join('')}</select>
        <a class="btn" href="tools/werkzeuge.html?ev=${ev.id}&name=${encodeURIComponent(ev.name + ' ' + fmt(ev.date))}" target="_blank" rel="noopener">🧰 werkzeuge vor ort</a><button class="btn" data-act="dfPrint">pdf / drucken</button></div></div>
    <div class="card df-head" style="--gc:${ev.color}"><div class="bar"></div><div><h2 style="margin:0">${esc(ev.name)}${ev.ort ? ' · ' + esc(ev.ort) : ''}</h2>
      <div class="muted">${fmt(ev.date)} · ${daysTo(ev.date) >= 0 ? 'in ' + daysTo(ev.date) + ' tagen' : 'vorbei'} · ${esc(ev.rolle === 'SSM' ? 'nicht vor ort' + (ev.vorOrtWer ? ' · vor ort : ' + ev.vorOrtWer : '') : 'vor ort als ' + (ev.rolle || '—'))}${ev.serie && db.get(ev.serie) ? ' · serie ' + esc(db.get(ev.serie).name) : ''}</div>
      <div class="milestones">${(ev.ms || []).filter(m => m.date).sort((a, b) => a.date.localeCompare(b.date)).map(m => `<span class="ms ${daysTo(m.date) < 0 ? 'past' : ''}">${esc(m.label)} · ${fmt(m.date)}</span>`).join('')}</div></div></div>
    <div class="filters no-print">${TABS.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="dfTab" data-t="${k}">${l}</button>`).join('')}</div>
    ${body}
    <details class="card no-print" style="margin-top:18px"><summary>vorlage ${hasTpl ? '' : '(noch leer)'}</summary>
      <p class="muted" style="font-size:.9rem">die checklisten sind privat in deiner datenbank gespeichert (nicht im code). « in vorlage » übernimmt einen punkt für alle künftigen rennen.</p>
      <div class="add-row"><label class="btn small file">vorlage importieren (.json)<input type="file" accept=".json,application/json" data-change="dfTpl" hidden></label>
      <button class="btn small" data-act="dfTplExport">vorlage herunterladen</button></div></details>`;
  },
  actions: {
    ...copyActions,
    dfTab(el, ctx) { ui.tab = el.dataset.t; ctx.render(); },
    dfCheck(el) { const s = sheetOf(ui.ev); s.checked[el.dataset.id] = el.checked; saveSheet(s); el.closest('.df-item').classList.toggle('done', el.checked); },
    dfHide(el, ctx) {
      const s = sheetOf(ui.ev);
      if (el.dataset.custom !== '') { s.custom[el.dataset.sec].splice(+el.dataset.custom, 1); Object.keys(s.checked).filter(k => k.startsWith(el.dataset.sec + '::c')).forEach(k => delete s.checked[k]); }
      else s.hidden[el.dataset.id] = true;
      saveSheet(s); ctx.render();
    },
    dfUnhide(el, ctx) { const s = sheetOf(ui.ev), secs = tpl()[el.dataset.key].map(x => x.key); Object.keys(s.hidden).forEach(k => { if (secs.some(x => k.startsWith(x + '::'))) delete s.hidden[k]; }); saveSheet(s); ctx.render(); },
    dfAddTpl(el, ctx) {
      const inp = el.form.t, t = inp.value.trim(); if (!t) return;
      const T = tpl(), sec = T[el.dataset.key].find(x => x.key === el.dataset.sec); sec.items.push({ t });
      db.putSingle('dfvorlage', T); toast('in die vorlage übernommen'); ctx.render();
    },
    async dfCode(el) { try { await navigator.clipboard.writeText(el.dataset.code); toast('kopiert'); } catch { toast('kopieren nicht möglich'); } },
    dfTask(el) { M.toggleTask(db.get(el.dataset.id)); },
    dfPrint() { window.print(); },
    dfTplExport() { const a = document.createElement('a'); const { id, ...T } = tpl(); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'centrale-durchfuehrung-vorlage', version: 1, ...T }, null, 1)], { type: 'application/json' })); a.download = 'durchfuehrung-vorlage.json'; a.click(); },
    mailSent(el, ctx) { const s = sheetOf(ui.ev), m = s.mails.find(x => x.id === el.dataset.id); m.sent = m.sent ? null : Date.now(); saveSheet(s); ctx.render(); },
    mailCheck(el) { const s = sheetOf(ui.ev), m = s.mails.find(x => x.id === el.dataset.id); m.checked[el.dataset.i] = el.checked; saveSheet(s); el.closest('.df-item').classList.toggle('done', el.checked); },
    mailAdd(el, ctx) { const s = sheetOf(ui.ev); s.mails.push({ id: uuid(), name: 'mail ' + (s.mails.length + 1), date: '', checked: {}, sent: null }); saveSheet(s); ctx.render(); },
    mailDel(el, ctx) { if (!confirm('mail löschen ?')) return; const s = sheetOf(ui.ev); s.mails = s.mails.filter(m => m.id !== el.dataset.id); saveSheet(s); ctx.render(); },
  },
  forms: {
    dfAdd(form, ctx) { const t = form.t.value.trim(); if (!t) return; const s = sheetOf(ui.ev); (s.custom[form.dataset.sec] ||= []).push(t); saveSheet(s); ctx.render(); },
    dfPr(form, ctx) {
      const ev = M.evById(ui.ev), base = forEvent(ui.ev) || { event: ev.id, source: 'eigen' };
      db.put('protokoll', { ...prRead(form, base), event: ev.id, name: ev.name, date: ev.date, source: 'eigen' });
      toast('protokoll gespeichert ✿'); ctx.render();
    },
  },
  inputs: { dfNotes(el) { const s = sheetOf(ui.ev); s.notes = el.value; saveSheet(s); } },
  changes: {},
  files: {
    async dfTpl(file, ctx) {
      try {
        const d = JSON.parse(await file.text());
        if (d.app !== 'centrale-durchfuehrung-vorlage') return toast('das ist keine durchführungs-vorlage');
        db.putSingle('dfvorlage', { vorbereitung: d.vorbereitung || [], vorort: d.vorort || [], mailItems: d.mailItems || [], hinweise: d.hinweise || {} });
        toast('vorlage importiert ✿'); ctx.render();
      } catch { toast('datei nicht lesbar'); }
    },
  },
};

// sélecteur d'event et champs mail (hors formulaire)
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches?.('[data-change-ev]')) { ui.ev = t.value; document.dispatchEvent(new CustomEvent('centrale:render')); }
  if (t.dataset?.mailname || t.dataset?.maildate) {
    const s = sheetOf(ui.ev), m = s.mails.find(x => x.id === (t.dataset.mailname || t.dataset.maildate));
    if (t.dataset.mailname) m.name = t.value; else m.date = t.value; saveSheet(s);
  }
});
