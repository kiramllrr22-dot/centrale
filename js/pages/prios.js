// prios & updates : coller les mails (ssm-prios, release notes) → fiche par thème avec statut et historique
import * as db from '../db.js';
import { $, esc, fmt, todayIso, toast } from '../util.js';

const STATUS = [['neu', 'neu'], ['umsetzung', 'in umsetzung'], ['umgesetzt', 'umgesetzt'], ['info', 'info']];
const SOFT = [['emm', /\bemm\b/i], ['online-anmeldung', /online.?anmeldung|einstiegsseite|checkout/i], ['website', /website|editionsseite/i], ['mydatasport', /mydatasport|myds\b/i],
  ['noc', /\bnoc\b|bestellkonzept/i], ['race result', /race ?result|\brr1?4?\b/i], ['racemap', /racemap|tracking/i], ['rms', /\brms\b/i], ['startplatzbörse', /startplatzb/i], ['odoo', /odoo/i]];
const ui = { q: '', soft: null, st: 'offen', open: null, adding: false };
const topics = () => db.all('prio').sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));

function guess(text) {
  const release = /release notes|release,? welcher|wird .* durchgeführt/i.test(text);
  const first = text.split('\n').map(l => l.trim()).find(Boolean) || '';
  const when = (text.match(/(\d{1,2}\.\s*(januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember))/i) || [])[1];
  const title = first.replace(/\s*(hallo|hoi|liebe|guten tag|grüezi)\b.*$/i, '').slice(0, 90) || (release ? 'release' + (when ? ' ' + when : '') : 'ohne titel');
  const status = release ? 'info' : /bereits umgesetzt|ist umgesetzt|neu die möglichkeit|ab sofort|neu können|ist live/i.test(text) ? 'umgesetzt' : /werden wir (noch )?umsetzen|in arbeit|geplant|folgt/i.test(text) ? 'umsetzung' : 'neu';
  const soft = SOFT.filter(([, re]) => re.test(text)).map(([s]) => s);
  // release notes : titres courts sans point = rubriques
  const items = release ? text.split('\n').map(l => l.trim()).filter(l => l && l.length < 80 && !/[.:!?]$/.test(l) && !/^(hallo|sportliche|image|\d|[-*•])/i.test(l) && /^[A-ZÄÖÜa-zäöü]/.test(l)).slice(0, 40) : [];
  return { title, kind: release ? 'release' : 'prio', status, soft, items };
}

function card(t) {
  const open = ui.open === t.id, last = t.updates[t.updates.length - 1];
  return `<article class="card prio ${t.unread ? 'unread' : ''}">
    <div class="row"><div><b>${esc(t.title)}</b> <span class="tag ${t.status === 'umgesetzt' ? 'vert' : t.status === 'umsetzung' ? 'jaune' : t.status === 'neu' ? 'rouge' : ''}">${STATUS.find(s => s[0] === t.status)?.[1] || t.status}</span>
      ${t.kind === 'release' ? '<span class="tag">release</span>' : ''} <span class="muted num">${fmt(t.updated)}</span>${t.updates.length > 1 ? ` <span class="muted">· ${t.updates.length} mails</span>` : ''}</div>
      <div><select data-prst="${t.id}" aria-label="status">${STATUS.map(([k, l]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="ico" data-act="prioOpen" data-id="${t.id}" aria-label="details">${open ? '▴' : '▾'}</button><button class="ico" data-act="prioDel" data-id="${t.id}" aria-label="löschen">✕</button></div></div>
    <div class="chips">${(t.soft || []).map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
    ${!open ? `<p class="muted prio-peek">${esc((last?.text || '').replace(/\s+/g, ' ').slice(0, 180))}…</p>` : `
      ${t.items?.length ? `<ul class="prio-items">${t.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
      ${[...t.updates].reverse().map(u => `<div class="prio-mail"><div class="muted num">${fmt(u.date)}</div><pre class="texte">${esc(u.text)}</pre></div>`).join('')}
      <form class="add" data-form="prioUpdate" data-id="${t.id}"><textarea name="text" rows="3" placeholder="neues mail zu diesem thema einfügen …"></textarea><div class="add-row"><input type="date" name="date" value="${todayIso()}"><button class="btn small">update hinzufügen</button></div></form>`}
  </article>`;
}

export default {
  render() {
    const q = ui.q.toLowerCase();
    const list = topics().filter(t => (ui.st === 'alle' || (ui.st === 'offen' ? ['neu', 'umsetzung'].includes(t.status) : t.status === ui.st))
      && (!ui.soft || (t.soft || []).includes(ui.soft)) && (!q || (t.title + ' ' + t.updates.map(u => u.text).join(' ')).toLowerCase().includes(q)));
    const unread = topics().filter(t => t.unread).length, softs = [...new Set(topics().flatMap(t => t.soft || []))];
    return `<h1 class="title">prios & updates</h1><p class="subtitle">ssm-prios und software-updates auf einen blick${unread ? ` · <b>${unread} neu</b>` : ''}</p>
    <form class="card add" data-form="prioAdd"><textarea name="text" rows="${ui.adding ? 8 : 2}" placeholder="mail hier einfügen (betreff + text) …" data-input="prioGrow" required></textarea>
      <div class="add-row"><input type="date" name="date" value="${todayIso()}" aria-label="datum"><select name="topic" aria-label="thema"><option value="">neues thema</option>${topics().map(t => `<option value="${t.id}">update zu : ${esc(t.title.slice(0, 50))}</option>`).join('')}</select><button class="btn primary">hinzufügen</button></div></form>
    <div class="toolbar" style="margin-top:12px"><input type="search" data-input="prioSearch" value="${esc(ui.q)}" placeholder="suchen …" aria-label="suchen"></div>
    <div class="filters">${[['offen', 'offen'], ['umgesetzt', 'umgesetzt'], ['info', 'info / releases'], ['alle', 'alle']].map(([k, l]) => `<button class="${ui.st === k ? 'on' : ''}" data-act="prioSt" data-s="${k}">${l}</button>`).join('')}
      <span class="sep"></span>${softs.map(s => `<button class="${ui.soft === s ? 'on' : ''}" data-act="prioSoft" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    ${list.map(card).join('') || '<p class="muted empty">nichts in diesem filter.</p>'}`;
  },
  actions: {
    prioOpen(el, ctx) { const t = db.get(el.dataset.id); ui.open = ui.open === t.id ? null : t.id; if (t.unread) db.put('prio', { ...t, unread: false }); ctx.render(); },
    prioDel(el, ctx) { if (confirm('thema löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    prioSt(el, ctx) { ui.st = el.dataset.s; ctx.render(); },
    prioSoft(el, ctx) { ui.soft = ui.soft === el.dataset.s ? null : el.dataset.s; ctx.render(); },
  },
  forms: {
    prioAdd(form, ctx) {
      const text = form.text.value.trim(), date = form.date.value || todayIso(); if (!text) return;
      const g = guess(text);
      if (form.topic.value) {
        const t = db.get(form.topic.value);
        db.put('prio', { ...t, status: g.status === 'neu' ? t.status : g.status, soft: [...new Set([...(t.soft || []), ...g.soft])], updates: [...t.updates, { date, text }], updated: date, unread: true });
      } else db.put('prio', { ...g, updates: [{ date, text }], updated: date, unread: true });
      ui.adding = false; toast(`gespeichert · status « ${STATUS.find(s => s[0] === g.status)[1]} » erkannt — bei bedarf ändern`); ctx.render();
    },
    prioUpdate(form, ctx) {
      const t = db.get(form.dataset.id), text = form.text.value.trim(), date = form.date.value || todayIso(); if (!text) return;
      const g = guess(text);
      db.put('prio', { ...t, status: g.status === 'neu' ? t.status : g.status, updates: [...t.updates, { date, text }], updated: date }); ctx.render();
    },
  },
  inputs: {
    prioSearch(el, ctx) { ui.q = el.value; ctx.render(); const s = $('[data-input=prioSearch]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); },
    prioGrow(el) { if (!ui.adding && el.value.length > 20) { ui.adding = true; el.rows = 8; } },
  },
};

document.addEventListener('change', e => {
  const s = e.target.dataset?.prst; if (!s) return;
  const t = db.get(s); db.put('prio', { ...t, status: e.target.value });
});
