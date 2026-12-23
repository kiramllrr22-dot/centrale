// outils de travail partagés : carte d'identité d'une course (liens + contacts), mails types, « wartet auf », 3 prioritäten de la semaine.
// kinds : `warten` { was, wer, event, task (aufgabe bloquée), next (nächster schritt), seit, relance, done, doneAt } · `mailvorlage` { title, lang de|fr|it|en, betreff, text }
// event : links:[{t, url}], kontakte:[{name, rolle, tel, mail}] · settings.wprio { week (lundi iso), items:[{t, event, done}] }
import * as db from './db.js';
import * as M from './model.js';
import { esc, fmt, iso, todayIso, addDays, mondayOf, today, toast } from './util.js';

export const LINK_PRESETS = ['emm', 'onreg', 'rr14', 'racemap', 'ordner', 'website', 'rankinghub'];
const ui = { mailFor: null, tpl: null, waitFor: null, prioEdit: false, mvEdit: null, waitPre: null };
const isoDE = s => s ? s.split('-').reverse().join('.') : '';

/* ---------- carte d'identité ---------- */
export function idCard(e) {
  const L = (e.links || []).filter(l => l.url), K = (e.kontakte || []).filter(k => k.name || k.tel || k.mail);
  if (!L.length && !K.length) return '';
  return `<div class="idc">${L.length ? `<div class="idc-links">${L.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.t || 'link')} ↗</a>`).join('')}</div>` : ''}
    ${K.map(k => `<div class="idc-k"><b>${esc(k.name)}</b>${k.rolle ? ` <span class="muted">${esc(k.rolle)}</span>` : ''}${k.tel ? ` · <a href="tel:${esc(k.tel.replace(/\s/g, ''))}">☎ ${esc(k.tel)}</a>` : ''}${k.mail ? ` · <a href="mailto:${esc(k.mail)}">✉ ${esc(k.mail)}</a>` : ''}</div>`).join('')}</div>`;
}
export function idEditor(d) {
  return `<h3 class="sub">links</h3><datalist id="lnList">${LINK_PRESETS.map(p => `<option value="${p}">`).join('')}</datalist>
    ${(d.links || []).map((l, i) => `<div class="ln-row"><input type="text" name="lnt" list="lnList" value="${esc(l.t)}" placeholder="emm" aria-label="name"><input type="url" name="lnu" value="${esc(l.url)}" placeholder="https://…" aria-label="adresse"><button type="button" class="ico" data-act="lnDel" data-i="${i}" aria-label="entfernen">✕</button></div>`).join('')}
    <button type="button" class="btn small" data-act="lnAdd">+ link</button>
    <h3 class="sub">kontakte veranstalter</h3>
    ${(d.kontakte || []).map((k, i) => `<div class="kt-row"><input type="text" name="ktn" value="${esc(k.name)}" placeholder="name"><input type="text" name="ktr" value="${esc(k.rolle)}" placeholder="rolle (ok-präsident …)"><input type="tel" name="ktt" value="${esc(k.tel)}" placeholder="telefon"><input type="email" name="ktm" value="${esc(k.mail)}" placeholder="mail"><button type="button" class="ico" data-act="ktDel" data-i="${i}" aria-label="entfernen">✕</button></div>`).join('')}
    <button type="button" class="btn small" data-act="ktAdd">+ kontakt</button>`;
}
export function collectId(form, d) {
  d.links = [...form.querySelectorAll('.ln-row')].map(r => ({ t: r.querySelector('[name=lnt]').value.trim(), url: r.querySelector('[name=lnu]').value.trim() }));
  d.kontakte = [...form.querySelectorAll('.kt-row')].map(r => ({ name: r.querySelector('[name=ktn]').value.trim(), rolle: r.querySelector('[name=ktr]').value.trim(), tel: r.querySelector('[name=ktt]').value.trim(), mail: r.querySelector('[name=ktm]').value.trim() }));
}

/* ---------- mails types ---------- */
const vorlagen = () => db.all('mailvorlage').sort((a, b) => (a.lang || '').localeCompare(b.lang || '') || a.title.localeCompare(b.title));
export function fill(txt, e) {
  if (!e) return txt;
  const k0 = (e.kontakte || []).find(k => k.name), V = { rennen: e.name, datum: isoDE(e.date), ort: e.ort, anrede: k0 ? k0.name.split(' ')[0] : '' };
  (e.links || []).forEach(l => { if (l.t) V[l.t.toLowerCase()] = l.url; });
  (e.ms || []).forEach(m => { if (m.label && m.date) V[m.label.toLowerCase().replace(/\s+/g, '-')] = isoDE(m.date); });
  return String(txt || '').replace(/\{([\wäöü-]+)\}/gi, (m, k) => V[k.toLowerCase()] || m);
}
export function mailPanel(e) {
  if (ui.mailFor !== e.id) return '';
  const V = vorlagen(), t = db.get(ui.tpl) || V[0];
  if (!V.length) return `<div class="mailp"><p class="muted">noch keine mailvorlagen — im wiki unter « mailvorlagen » anlegen.</p></div>`;
  const to = (e.kontakte || []).find(k => k.mail)?.mail || '', b = fill(t.betreff, e), x = fill(t.text, e);
  return `<div class="mailp"><div class="add-row"><select data-change="mailPick" aria-label="vorlage">${V.map(v => `<option value="${v.id}" ${v.id === t.id ? 'selected' : ''}>${esc(v.lang || '')} · ${esc(v.title)}</option>`).join('')}</select>
      <button class="btn small" data-act="mailCopy" data-w="b">betreff kopieren</button><button class="btn small primary" data-act="mailCopy" data-w="t">text kopieren</button>
      <a class="btn small" href="mailto:${esc(to)}?subject=${encodeURIComponent(b)}&body=${encodeURIComponent(x)}">in outlook öffnen</a><button class="ico" data-act="mailOpen" data-id="${e.id}" aria-label="schliessen">✕</button></div>
    <div class="mailp-prev"><b>${esc(b)}</b><pre>${esc(x)}</pre></div>${/\{[\wäöü-]+\}/i.test(b + x) ? '<p class="meta">{…} = noch nicht ausgefüllt (fehlt im event : kontakt, link oder termin).</p>' : ''}</div>`;
}
const MV_SEED = [
  ['de', 'startliste zur kontrolle', 'Startliste {rennen} – bitte kontrollieren', 'Hallo {anrede}\n\nIm Anhang findest du die aktuelle Startliste für den {rennen} vom {datum}. Bitte kontrolliere die Kategorien und Namen und gib mir bis in einer Woche Bescheid, falls etwas angepasst werden muss.\n\nVielen Dank und sportliche Grüsse\nKira'],
  ['de', 'erinnerung anmeldeschluss', '{rennen}: Anmeldeschluss bald', 'Hallo {anrede}\n\nKurze Erinnerung: der Online-Anmeldeschluss für den {rennen} ist am {onreg-schluss}. Möchtet ihr bis dahin noch etwas kommunizieren oder anpassen?\n\nSportliche Grüsse\nKira'],
  ['de', 'danke nach dem rennen', 'Merci für den {rennen}', 'Hallo {anrede}\n\nVielen Dank für die gute Zusammenarbeit am {rennen}! Die Ranglisten sind online. Falls euch noch etwas aufgefallen ist, melde dich gerne – wir nehmen es fürs nächste Jahr auf.\n\nSportliche Grüsse\nKira'],
  ['fr', 'liste de départ à contrôler', 'Liste de départ {rennen} – à contrôler', 'Bonjour {anrede}\n\nVous trouverez en annexe la liste de départ actuelle de la {rennen} du {datum}. Pourriez-vous contrôler les catégories et les noms et me dire d’ici une semaine si quelque chose doit être adapté ?\n\nMerci beaucoup et sportives salutations\nKira'],
  ['fr', 'rappel fin des inscriptions', '{rennen} : fin des inscriptions bientôt', 'Bonjour {anrede}\n\nPetit rappel : la fin des inscriptions en ligne pour la {rennen} est le {onreg-schluss}. Souhaitez-vous communiquer ou adapter quelque chose d’ici là ?\n\nSportives salutations\nKira'],
  ['fr', 'merci après la course', 'Merci pour la {rennen}', 'Bonjour {anrede}\n\nUn grand merci pour la belle collaboration lors de la {rennen} ! Les classements sont en ligne. Si quelque chose vous a frappé, n’hésitez pas à me le dire, nous le noterons pour l’année prochaine.\n\nSportives salutations\nKira'],
];
export function mailTab() {
  const s = M.settings(); if (!s.mailSeeded) { if (!db.all('mailvorlage').length) MV_SEED.forEach(([lang, title, betreff, text]) => db.put('mailvorlage', { lang, title, betreff, text })); M.saveSettings({ mailSeeded: true }); }
  const e = ui.mvEdit && db.get(ui.mvEdit);
  return `<form class="card add" data-form="mvSave"><div class="fgrid"><label>titel<input type="text" name="title" value="${esc(e?.title)}" required placeholder="startliste zur kontrolle"></label>
      <label>sprache<select name="lang">${['de', 'fr', 'it', 'en'].map(l => `<option ${(e?.lang || 'de') === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <label style="display:block;margin-top:8px">betreff<input type="text" name="betreff" value="${esc(e?.betreff)}" style="width:100%"></label>
      <textarea name="text" rows="7" style="width:100%;margin-top:8px;text-transform:none" placeholder="Hallo {anrede} …">${esc(e?.text)}</textarea>
      <p class="meta">platzhalter : {rennen} {datum} {ort} {anrede} (vorname 1. kontakt) · links : {onreg} {emm} … · termine : {stnr-prod} {onreg-schluss} … — werden im event automatisch ausgefüllt.</p>
      <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="mvX">abbrechen</button>' : ''}<button class="btn primary">${e ? 'speichern' : '+ vorlage'}</button></div></form>
    ${vorlagen().map(v => `<div class="card mv"><div class="wk-news-h"><b>${esc(v.title)}</b><span class="chip">${esc(v.lang || '')}</span>
      <button class="btn small" data-act="mvCopy" data-id="${v.id}">kopieren</button><button class="ico" data-act="mvEdit" data-id="${v.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="mvDel" data-id="${v.id}" aria-label="löschen">✕</button></div>
      <div class="mailp-prev"><b>${esc(v.betreff)}</b><pre>${esc(v.text)}</pre></div></div>`).join('')}
    <p class="muted" style="font-size:.85rem">im event : ✉-knopf → vorlage wählen → ausgefüllt kopieren oder in outlook öffnen.</p>`;
}

/* ---------- wartet auf ---------- */
export const addWork = (d0, n) => { let d = new Date(d0 + 'T12:00'); while (n > 0) { d = addDays(d, 1); if (d.getDay() % 6) n--; } return iso(d); };
export const waits = () => db.all('warten').filter(w => !w.done).sort((a, b) => (a.relance || '').localeCompare(b.relance || ''));
export const dueWaits = () => waits().filter(w => w.relance && w.relance <= todayIso());
// réponse reçue : la tâche revient dans « heute », avec le nächster schritt comme titre (`prev` garde l'ancien titre et une échéance encore à venir).
// sans tâche liée (ou tâche récurrente / supprimée), le nächster schritt devient une nouvelle tâche. renvoie le titre à faire, sinon null.
function resume(w) {
  const t = w.task && db.get(w.task), next = (w.next || '').trim(), td = todayIso();
  if (t && !t.rec && (next || !t.done)) {
    const due = [t.due, t.prev?.due].filter(d => d && d > td).sort()[0] || null;
    const prev = { title: next && next !== t.title ? t.title : t.prev?.title || null, due };
    const title = next || t.title;
    db.put('task', { ...t, title, due: td, done: false, doneAt: null, prev: prev.title || prev.due ? prev : null });
    return title;
  }
  if (next) { db.put('task', { title: next, event: w.event || null, project: t?.project || M.evById(w.event)?.odoo || '', due: td, prio: 'normal', rec: null, vorOrt: false, done: false, nr: M.nextNr(), created: td, prev: { title: t?.title || w.was, due: null } }); return next; }
  return t && !M.isDone(t) ? t.title : null;
}
export function waitRow(w, showEv = true) {
  const tk = w.task && db.get(w.task);
  const ev = w.event && db.get(w.event), late = w.relance && w.relance <= todayIso();
  return `<div class="wt-row ${late ? 'due' : ''}" ${ev ? `style="--gc:${ev.color}"` : ''}><span class="wt-txt">⏳ <b>${esc(w.was)}</b>${w.wer ? ` · von ${esc(w.wer)}` : ''}${showEv && ev ? ` · <span class="tag">${esc(ev.name)}</span>` : ''}<br><span class="meta">seit ${fmt(w.seit)}${w.n ? ` · ${w.n}× nachgefragt` : ''} · nachfassen ${late ? '<b>heute</b>' : 'am ' + fmt(w.relance)}</span>${tk && tk.title !== w.was ? `<br><span class="meta">aufgabe : ${esc(tk.title)}</span>` : ''}${w.next ? `<br><span class="meta">danach → <b>${esc(w.next)}</b></span>` : ''}</span>
    <button class="btn small" data-act="wtNudge" data-id="${w.id}">nachgefragt</button><button class="btn small primary" data-act="wtGot" data-id="${w.id}">erhalten</button><button class="ico" data-act="wtDel" data-id="${w.id}" aria-label="löschen">✕</button></div>`;
}
export function waitForm(evId) {
  const pre = !evId && ui.waitPre || {}; // pré-rempli depuis ⏳ d'une aufgabe
  // toutes les courses à venir, aussi celles des collègues (on attend parfois leurs retours)
  const evs = M.events().filter(e => !e.date || e.date >= todayIso()).sort((a, b) => (M.isMine(b) - M.isMine(a)) || (a.date || '').localeCompare(b.date || ''));
  return `<form class="add-row wt-form" data-form="wtAdd">${pre.task ? `<input type="hidden" name="task" value="${esc(pre.task)}"><p class="wt-for">⏳ für : <b>${esc(pre.was)}</b> <button type="button" class="linkish" data-act="waitPreX">abbrechen</button></p>` : ''}<input type="text" name="was" placeholder="was ich erwarte (kategorienliste, logo …)" required style="flex:2 1 220px" value="${esc(pre.was || '')}"><input type="text" name="wer" placeholder="von wem" style="flex:1 1 120px" ${pre.was ? 'autofocus' : ''}>
    ${evId ? `<input type="hidden" name="event" value="${evId}">` : `<select name="event" aria-label="event"><option value="">— ohne event —</option>${evs.map(e => `<option value="${e.id}" ${pre.event === e.id ? 'selected' : ''}>${esc(e.name)}${M.isMine(e) ? '' : ' (' + esc(e.kollege || 'kolleg·in') + ')'}</option>`).join('')}</select>`}
    <input type="text" name="next" placeholder="nächster schritt danach (optional)" aria-label="nächster schritt" style="flex:2 1 220px">
    <label class="meta">nachfassen <input type="date" name="relance" value="${addWork(todayIso(), 3)}"></label><button class="btn primary">+ wartet</button></form>`;
}
export function waitPanel(e) {
  const W = waits().filter(w => w.event === e.id);
  return `${W.map(w => waitRow(w, false)).join('')}${ui.waitFor === e.id ? waitForm(e.id) : ''}`;
}

/* ---------- 3 prioritäten ---------- */
const week0 = () => iso(mondayOf(today()));
export const prioThisWeek = () => { const p = M.settings().wprio; return p && p.week === week0() ? p : null; };
export function prioCard() {
  const p = prioThisWeek(), old = M.settings().wprio;
  if (!p || ui.prioEdit) {
    const items = p ? p.items : (old?.items || []).filter(x => !x.done && x.t);
    const evs = M.myEvents().filter(e => !e.date || e.date >= todayIso());
    return `<form class="card prio-card" data-form="prioSave"><h2 class="sec" style="margin-top:0">3 prioritäten für diese woche${!p && items.length ? ' <small>(offene von letzter woche übernommen)</small>' : ''}</h2>
      ${[0, 1, 2].map(i => `<div class="add-row"><span class="num muted">0${i + 1}</span><input type="text" name="t${i}" value="${esc(items[i]?.t)}" placeholder="${['das wichtigste …', 'dann …', 'und …'][i]}" style="flex:1"><select name="e${i}" aria-label="event"><option value="">—</option>${evs.map(e => `<option value="${e.id}" ${items[i]?.event === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>`).join('')}
      <div class="dlg-actions">${p ? '<button type="button" class="btn" data-act="prioEdit">abbrechen</button>' : ''}<button class="btn primary">festlegen</button></div></form>`;
  }
  return `<div class="card prio-card"><h2 class="sec" style="margin-top:0">prioritäten der woche <small>${p.items.filter(x => x.done).length}/${p.items.length} <button class="ico" data-act="prioEdit" aria-label="bearbeiten">✎</button></small></h2>
    ${p.items.map((x, i) => { const ev = x.event && db.get(x.event); return `<div class="task ${x.done ? 'done' : ''}" style="--gc:${ev?.color || '#7E9FD6'}"><button class="check" data-act="prioCheck" data-i="${i}" aria-label="erledigt">${x.done ? '✓' : ''}</button><span class="ttl"><span class="num muted">0${i + 1}</span> ${esc(x.t)}${ev ? ` <span class="tag">${esc(ev.name)}</span>` : ''}</span></div>`; }).join('')}</div>`;
}

const copy = async t => { try { await navigator.clipboard.writeText(t); toast('kopiert'); } catch { toast('kopieren nicht möglich'); } };
export const actions = {
  taskWait(el, ctx) { const t = db.get(el.dataset.id); ui.waitPre = t ? { task: t.id, was: t.title, event: t.event || null } : null; if (!document.querySelector('.wt-box')) ctx.go('work', 'aufgaben'); else ctx.render(); setTimeout(() => { const f = document.querySelector('.wt-box'); if (f) { f.open = true; f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.querySelector('input[name=wer]')?.focus(); } }, 50); },
  mailOpen(el, ctx) { ui.mailFor = ui.mailFor === el.dataset.id ? null : el.dataset.id; ctx.render(); },
  mailCopy(el) { const e = db.get(ui.mailFor), t = db.get(ui.tpl) || vorlagen()[0]; if (e && t) copy(fill(el.dataset.w === 'b' ? t.betreff : t.text, e)); },
  waitOpen(el, ctx) { ui.waitFor = ui.waitFor === el.dataset.id ? null : el.dataset.id; ctx.render(); },
  wtNudge(el, ctx) { const w = db.get(el.dataset.id); db.put('warten', { ...w, n: (w.n || 0) + 1, relance: addWork(todayIso(), 3) }); toast('nächstes nachfassen in 3 arbeitstagen'); ctx.render(); },
  wtGot(el, ctx) { const w = db.get(el.dataset.id); if (!w) return; db.put('warten', { ...w, done: true, doneAt: todayIso() }); const t = resume(w); toast(t ? `erhalten ✓ · in « heute » : ${t}` : 'erhalten ✓'); ctx.render(); },
  waitPreX(el, ctx) { ui.waitPre = null; ctx.render(); },
  wtDel(el, ctx) { const w = db.get(el.dataset.id); if (confirm(w?.task && db.get(w.task) ? 'löschen ? die aufgabe kommt zurück in deine liste.' : 'löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
  prioEdit(el, ctx) { ui.prioEdit = !ui.prioEdit; ctx.render(); },
  prioCheck(el, ctx) { const p = prioThisWeek(); p.items[+el.dataset.i].done = !p.items[+el.dataset.i].done; M.saveSettings({ wprio: p }); ctx.render(); },
  mvEdit(el, ctx) { ui.mvEdit = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
  mvX(el, ctx) { ui.mvEdit = null; ctx.render(); },
  mvDel(el, ctx) { if (confirm('vorlage löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
  mvCopy(el) { copy(db.get(el.dataset.id)?.text || ''); },
};
export const changes = { mailPick(el, ctx) { ui.tpl = el.value; ctx.render(); } };
export const forms = {
  wtAdd(f, ctx) { db.put('warten', { was: f.was.value.trim(), wer: f.wer.value.trim(), event: f.event.value || null, task: f.task?.value || null, next: f.next.value.trim(), seit: todayIso(), relance: f.relance.value || addWork(todayIso(), 3), done: false }); ui.waitFor = null; ui.waitPre = null; ctx.render(); },
  prioSave(f, ctx) {
    const old = prioThisWeek();
    const items = [0, 1, 2].map(i => ({ t: f['t' + i].value.trim(), event: f['e' + i].value || null, done: !!old?.items.find(x => x.t === f['t' + i].value.trim())?.done })).filter(x => x.t);
    M.saveSettings({ wprio: { week: week0(), items } }); ui.prioEdit = false; ctx.render();
  },
  mvSave(f, ctx) { const v = { title: f.title.value.trim(), lang: f.lang.value, betreff: f.betreff.value, text: f.text.value }; const old = ui.mvEdit && db.get(ui.mvEdit); db.put('mailvorlage', old ? { ...old, ...v } : v); ui.mvEdit = null; toast('gespeichert'); ctx.render(); },
};
