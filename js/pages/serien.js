// serien : une fiche par série (zlc, tpv …) avec un modèle de tâches et de dates clés,
// qui génère les tâches de chaque course. les courses de collègues restent visibles, sans compter pour moi.
import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, daysTo, iso, addDays, parseIso, shortOdoo, EVENT_COLORS, ROLES, toast, rolleTxt } from '../util.js';

const ui = { open: null, edit: null, addRace: false };
const blank = () => ({ name: '', color: EVENT_COLORS[(M.series().length + 2) % EVENT_COLORS.length], odoo: '', notes: '', tasks: [{ title: 'onreg konfigurieren', offset: -28, vorOrt: false }, { title: 'stnr-datei prüfen', offset: -10, vorOrt: false }, { title: 'startlisten prüfen', offset: -2, vorOrt: false }, { title: 'zeitmessung aufbauen', offset: 0, vorOrt: true }, { title: 'ranglisten kontrollieren', offset: 1, vorOrt: false }], ms: [{ label: 'onreg schluss', offset: -5 }, { label: 'stnr-prod', offset: -10 }, { label: 'vor ort', offset: 0 }] });
const rel = n => +n === 0 ? 'renntag' : +n < 0 ? `${-n} t. vorher` : `${n} t. danach`;

// crée les tâches / dates clés du modèle pour une course (sans doublon de titre)
export function applyTemplate(serie, ev) {
  const have = new Set(M.tasks().filter(t => t.event === ev.id).map(t => t.title.toLowerCase()));
  let nr = M.nextNr(), n = 0;
  (serie.tasks || []).forEach(t => {
    if (!t.title || have.has(t.title.toLowerCase())) return;
    db.put('task', { title: t.title, event: ev.id, project: ev.odoo || '', due: iso(addDays(parseIso(ev.date), +t.offset || 0)), prio: 'normal', rec: null, vorOrt: !!t.vorOrt, done: false, nr: nr++ }); n++;
  });
  const msHave = new Set((ev.ms || []).map(m => m.label));
  const ms = [...(ev.ms || []), ...(serie.ms || []).filter(m => m.label && !msHave.has(m.label)).map(m => ({ label: m.label, date: iso(addDays(parseIso(ev.date), +m.offset || 0)) }))];
  db.put('event', { ...db.get(ev.id), ms });
  return n;
}

function collect(form) {
  const d = ui.edit;
  ['name', 'odoo', 'notes'].forEach(k => d[k] = form[k].value.trim());
  d.color = form.color?.value || d.color;
  d.tasks = [...form.querySelectorAll('.tpl-task')].map(r => ({ title: r.querySelector('[name=tt]').value.trim(), offset: +r.querySelector('[name=to]').value || 0, vorOrt: r.querySelector('[name=tv]').checked }));
  d.ms = [...form.querySelectorAll('.tpl-ms')].map(r => ({ label: r.querySelector('[name=ml]').value.trim(), offset: +r.querySelector('[name=mo]').value || 0 }));
}

function editor() {
  const d = ui.edit, projects = M.odooProjects();
  return `<form class="card editor" data-form="saveSerie">
    <h2 class="sec" style="margin-top:0">${d.id ? 'serie bearbeiten' : 'neue serie'}</h2>
    <div class="fgrid">
      <label>name<input type="text" name="name" value="${esc(d.name)}" required placeholder="zkb zürilaufcup"></label>
      <label class="wide">odoo-projekt für allgemeines (gesamtwertung …)<input type="text" name="odoo" list="odooList2" value="${esc(d.odoo)}" placeholder="optional">
        <datalist id="odooList2">${projects.map(p => `<option value="${esc(p)}">${esc(shortOdoo(p))}</option>`).join('')}</datalist></label>
    </div>
    <div class="swatches" role="radiogroup" aria-label="farbe">${EVENT_COLORS.map(c => `<label style="--c:${c}"><input type="radio" name="color" value="${c}" ${d.color === c ? 'checked' : ''}><span></span></label>`).join('')}</div>
    <h3 class="sub">gemeinsame infos <small class="muted">kontakte, cup-wertung, config, worauf achten …</small></h3>
    <textarea name="notes" rows="4">${esc(d.notes)}</textarea>
    <h3 class="sub">vorlage : aufgaben pro rennen <small class="muted">tag relativ zum renntag (−14 = 2 wochen vorher, 1 = tag danach)</small></h3>
    ${d.tasks.map((t, i) => `<div class="ms-row tpl-task"><input type="text" name="tt" value="${esc(t.title)}" aria-label="aufgabe"><input type="number" name="to" value="${t.offset}" aria-label="tag relativ" style="max-width:90px"><label class="chk"><input type="checkbox" name="tv" ${t.vorOrt ? 'checked' : ''}> vor ort</label><button type="button" class="ico" data-act="tplDel" data-k="tasks" data-i="${i}" aria-label="entfernen">✕</button></div>`).join('')}
    <button type="button" class="btn small" data-act="tplAdd" data-k="tasks">+ aufgabe</button>
    <h3 class="sub">vorlage : termine pro rennen</h3>
    ${d.ms.map((m, i) => `<div class="ms-row tpl-ms"><input type="text" name="ml" list="msList2" value="${esc(m.label)}" aria-label="termin"><input type="number" name="mo" value="${m.offset}" aria-label="tag relativ" style="max-width:90px"><button type="button" class="ico" data-act="tplDel" data-k="ms" data-i="${i}" aria-label="entfernen">✕</button></div>`).join('')}
    <datalist id="msList2">${['anmeldung offen', 'onreg schluss', 'stnr-prod', 'startlisten', 'vor ort'].map(m => `<option value="${m}">`).join('')}</datalist>
    <button type="button" class="btn small" data-act="tplAdd" data-k="ms">+ termin</button>
    <div class="dlg-actions"><button type="button" class="btn" data-act="cancelSerie">abbrechen</button><button class="btn primary">speichern</button></div>
  </form>`;
}

function detail(s) {
  const races = M.events().filter(e => e.serie === s.id).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const tasks = M.tasks(), mine = races.filter(M.isMine);
  const hours = M.entries().filter(e => (e.event && races.some(r => r.id === e.event)) || (s.odoo && e.project === s.odoo)).reduce((a, e) => a + e.h, 0);
  return `<div class="card serie-head" style="--gc:${s.color}"><div class="bar"></div><div style="flex:1">
      <h2 style="margin:0">${esc(s.name)}</h2>
      <div class="odoo">${s.odoo ? 'allgemein : ' + esc(shortOdoo(s.odoo)) + ' · ' : ''}${pad(races.length)} rennen · ${pad(mine.length)} meine · ${Math.round(hours)}h erfasst</div>
      ${s.notes ? `<div class="notes">${esc(s.notes)}</div>` : ''}</div>
    <div class="ev-btns"><button class="ico" data-act="editSerie" data-id="${s.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="closeSerie" aria-label="schliessen">✕</button></div></div>
    <h2 class="sec">rennen <small>${races.length ? fmt(races[0].date) + ' – ' + fmt(races[races.length - 1].date) : ''}</small></h2>
    <div class="race-line">${races.map(r => {
      const open = tasks.filter(t => t.event === r.id && !M.isDone(t)).length, done = tasks.filter(t => t.event === r.id && M.isDone(t)).length;
      const past = r.date && daysTo(r.date) < 0;
      return `<div class="race ${M.isMine(r) ? '' : 'other'} ${past ? 'past' : ''}" style="--gc:${s.color}">
        <div class="race-date num">${r.date ? fmt(r.date) : '—'}</div><div class="race-name">${esc(r.name)}${r.ort ? ' · ' + esc(r.ort) : ''}</div>
        <div class="race-meta">${M.isMine(r) ? `${esc(rolleTxt(r))} · ${pad(done)}/${pad(open + done)} aufgaben` : `<span class="tag">${esc(r.kollege || 'kolleg·in')}</span>`}</div>
        ${M.isMine(r) ? `<button class="btn small" data-act="applyTpl" data-id="${r.id}" title="fehlende aufgaben aus der vorlage ergänzen">vorlage ↻</button>` : ''}</div>`;
    }).join('') || '<p class="muted">noch keine rennen.</p>'}</div>
    ${ui.addRace ? `<form class="card add" data-form="addRace">
      <div class="fgrid"><label>name<input type="text" name="name" value="${esc(s.name)} ${pad(races.length + 1)}" required></label><label>ort<input type="text" name="ort"></label>
        <label>datum<input type="date" name="date" required></label><label>meine rolle<select name="rolle">${ROLES.map(r => `<option>${r}</option>`).join('')}</select></label><label>vor ort (wer, bei ssm)<input type="text" name="vorOrtWer" placeholder="name"></label>
        <label class="wide">odoo-projekt<input type="text" name="odoo" list="odooList3"><datalist id="odooList3">${M.odooProjects().map(p => `<option value="${esc(p)}">${esc(shortOdoo(p))}</option>`).join('')}</datalist></label></div>
      <div class="add-row" style="margin-top:8px"><label class="chk"><input type="radio" name="who" value="me" checked> ich bin zuständig</label><label class="chk"><input type="radio" name="who" value="other"> kolleg·in : <input type="text" name="kollege" placeholder="name" style="max-width:140px"></label></div>
      <div class="dlg-actions"><button type="button" class="btn" data-act="cancelRace">abbrechen</button><button class="btn primary">rennen anlegen</button></div></form>`
      : `<button class="btn primary" data-act="newRace" style="margin-top:10px">+ rennen</button>`}`;
}

export default {
  reset() { ui.open = null; ui.edit = null; ui.addRace = false; },
  render() {
    if (ui.edit) return `<button class="btn small" data-act="cancelSerie" style="margin-bottom:10px">← alle serien</button><h1 class="title">serien</h1><p class="subtitle">rennserien mit gemeinsamer vorlage</p>${editor()}`;
    const open = ui.open && db.get(ui.open);
    if (open) return `<button class="btn small" data-act="closeSerie" style="margin-bottom:10px">← alle serien</button><h1 class="title">serien</h1><p class="subtitle">rennserien mit gemeinsamer vorlage</p>${detail(open)}`;
    const ss = M.series();
    return `<h1 class="title">serien</h1><p class="subtitle">rennserien mit gemeinsamer vorlage</p>
      <div class="toolbar"><button class="btn primary" data-act="newSerie">+ neue serie</button></div>
      <div class="grid">${ss.map(s => {
        const races = M.events().filter(e => e.serie === s.id), next = races.filter(r => r.date && daysTo(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
        return `<button class="card serie-card" data-act="openSerie" data-id="${s.id}" style="--gc:${s.color}"><span class="serie-dot"></span><b>${esc(s.name)}</b>
          <span class="muted">${pad(races.length)} rennen · ${pad(races.filter(M.isMine).length)} meine</span>
          <span class="muted">${next ? 'nächstes : ' + esc(next.name) + ' · ' + fmt(next.date) : 'kein kommendes rennen'}</span></button>`;
      }).join('') || '<p class="muted">noch keine serie. leg zum beispiel den zlc oder die tpv an ✿</p>'}</div>`;
  },
  actions: {
    newSerie(el, ctx) { ui.edit = blank(); ctx.render(); },
    editSerie(el, ctx) { const s = db.get(el.dataset.id); ui.edit = { ...blank(), ...s, tasks: [...(s.tasks || [])], ms: [...(s.ms || [])] }; ctx.render(); },
    cancelSerie(el, ctx) { ui.edit = null; ui.open = null; ctx.render(); },
    openSerie(el, ctx) { ui.open = el.dataset.id; ui.addRace = false; ctx.render(); },
    closeSerie(el, ctx) { ui.open = null; ctx.render(); },
    tplAdd(el, ctx) { collect(el.form); ui.edit[el.dataset.k].push(el.dataset.k === 'tasks' ? { title: '', offset: 0, vorOrt: false } : { label: '', offset: 0 }); ctx.render(); },
    tplDel(el, ctx) { collect(el.form); ui.edit[el.dataset.k].splice(+el.dataset.i, 1); ctx.render(); },
    newRace(el, ctx) { ui.addRace = true; ctx.render(); },
    cancelRace(el, ctx) { ui.addRace = false; ctx.render(); },
    applyTpl(el, ctx) { const n = applyTemplate(db.get(ui.open), db.get(el.dataset.id)); toast(n ? `${n} aufgaben ergänzt` : 'alles schon da ✿'); ctx.render(); },
  },
  forms: {
    saveSerie(form, ctx) {
      collect(form); const d = ui.edit; if (!d.name) return;
      d.tasks = d.tasks.filter(t => t.title); d.ms = d.ms.filter(m => m.label);
      const id = db.put('serie', d);
      M.events().filter(e => e.serie === id).forEach(e => db.put('event', { ...e, color: d.color }));
      ui.edit = null; ui.open = id; ctx.render();
    },
    addRace(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), s = db.get(ui.open), mine = v.who !== 'other';
      const id = db.put('event', { name: v.name.trim(), ort: v.ort.trim(), date: v.date, rolle: mine ? v.rolle : '', vorOrtWer: mine && v.rolle === 'SSM' ? (v.vorOrtWer || '').trim() : '', color: s.color, odoo: v.odoo.trim(), serie: s.id, mine, kollege: mine ? '' : v.kollege.trim(), ms: [], notes: '' });
      const n = mine ? applyTemplate(s, db.get(id)) : 0;
      ui.addRace = false; toast(mine ? `rennen angelegt · ${n} aufgaben erstellt` : 'rennen angelegt (kolleg·in)'); ctx.render();
    },
  },
};
