// wiki (workspace) : mon confluence à moi — news (mails nettoyés), seiten (pages par sujet), glossar (souligné partout), meetings (ssm).
// kinds : `wseite` { title, domain, status neu|umsetzung|umgesetzt|info|'', body, event?, updated, unread }
//         `wnews`  { seite, date, subject, msgs:[{ date, from, text }] }
//         `wglossar` { term, fr, wo, hinweis, domain }
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, todayIso, toast, local } from '../util.js';
import ssm from './ssm.js';

const DOMAINS = ['onreg', 'rr14', 'emm', 'marketplace', 'printcenter', 'odoo', 'racemap', 'rapidmail', 'rankinghub', 'intern'];
const STATUS = ['neu', 'umsetzung', 'umgesetzt', 'info'];
const KW = { onreg: /onreg|anmeld|limit|registr|nachmeld/i, rr14: /race ?result|\brr ?14\b|\brr\b|wertung|rangliste|zeitmess|timing/i, emm: /\bemm\b|custom attribute|attribut/i,
  marketplace: /marketplace|shop|artikel/i, printcenter: /printcenter|druck|startnummer|stnr/i, odoo: /odoo|zeiterfass/i, racemap: /racemap|tracking/i,
  rapidmail: /rapidmail|newsletter|mailing/i, rankinghub: /rankinghub|ranking ?hub/i };
const ui = { tab: local.get('wikiTab', 'news'), open: null, edit: null, q: '', dom: '', draft: null, tr: {} };
const seiten = () => db.all('wseite').sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
const newsOf = id => db.all('wnews').filter(n => n.seite === id).sort((a, b) => a.date.localeCompare(b.date));
const gloss = () => db.all('wglossar').sort((a, b) => a.term.localeCompare(b.term));

/* ---------- nettoyage d'un mail collé ---------- */
const HEAD = /^\s*(von|from|de)\s*:\s*(.+)$/i, DATE = /^\s*(gesendet|sent|envoyé|date|datum)\s*:\s*(.+)$/i, SUBJ = /^\s*(betreff|subject|objet)\s*:\s*(.+)$/i;
const GREET = /^\s*(hallo|hoi|hi|hey|liebe[rs]?|guten (morgen|tag)|bonjour|salut|ciao|sal[iü]|grüezi|grüess?ech|merci|danke|vielen dank)\b[^.!?]{0,40}[,!.]?\s*$/i;
const CLOSE = /^\s*(sportliche|freundliche|liebe|beste|herzliche|viele)?\s*(grüsse|grüße|gruss|gruß)\b|^\s*(lg|mfg|bg|best regards|kind regards|cordialement|meilleures salutations|bonne journée)\b/i;
const MON = { januar: 1, februar: 2, märz: 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12, janvier: 1, février: 2, mars: 3, avril: 4, juin: 6, juillet: 7, août: 8, septembre: 9, octobre: 10, novembre: 11, décembre: 12, january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, october: 10, december: 12 };
function parseDate(s) {
  let m = s.match(/(\d{1,2})\.\s*([a-zäéû]+)\s+(\d{4})/i); if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
const cleanName = s => s.replace(/<[^>]*>|\[[^\]]*\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
function cleanBody(lines) {
  let out = [], sig = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/\[([^\]]+)\]\(mailto:[^)]+\)/g, '$1').replace(/ /g, ' ');
    if (CLOSE.test(l)) { sig = lines.slice(i + 1).map(x => x.trim()).find(x => /^[A-ZÄÖÜ][\wäöüéè-]+(\s+[A-ZÄÖÜ][\wäöüéè-]+){1,2}$/.test(x)) || null; break; }
    if (GREET.test(l) && out.join('').trim() === '') continue;
    out.push(l.trimEnd());
  }
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), sig };
}
export function parseMail(raw) {
  const lines = raw.replace(/\r/g, '').split('\n'), parts = [{ head: null, lines: [] }];
  for (let i = 0; i < lines.length; i++) {
    if (HEAD.test(lines[i]) && lines.slice(i + 1, i + 6).some(l => DATE.test(l))) {
      const h = { from: cleanName(lines[i].match(HEAD)[2]), date: null, subject: '' }; let j = i + 1;
      for (; j < Math.min(lines.length, i + 12); j++) { if (DATE.test(lines[j])) h.date = parseDate(lines[j].match(DATE)[2]); if (SUBJ.test(lines[j])) { h.subject = lines[j].match(SUBJ)[2].trim(); j++; break; } }
      parts.push({ head: h, lines: [] }); i = j - 1; continue;
    }
    parts[parts.length - 1].lines.push(lines[i]);
  }
  const msgs = parts.map((p, k) => { const b = cleanBody(p.lines); return { from: p.head ? p.head.from.split(/\s*[<(]/)[0] : (b.sig || 'ich'), date: p.head?.date || parts[1]?.head?.date || todayIso(), text: b.text }; }).filter(m => m.text);
  const subject = (parts.find(p => p.head?.subject)?.head.subject || msgs[msgs.length - 1]?.text.split('\n')[0] || 'ohne titel').replace(/^((aw|re|wg|fw|fwd|tr)\s*:\s*)+/i, '').trim();
  return { subject, msgs: msgs.reverse() };   // du plus ancien au plus récent
}
const guessDomain = t => Object.entries(KW).find(([, r]) => r.test(t))?.[0] || 'intern';
const guessStatus = t => /umgesetzt|ist (jetzt )?live|bereits umgesetzt|erledigt|fertig/i.test(t) ? 'umgesetzt' : /in arbeit|wird umgesetzt|werden .* umsetzen|geplant|noch umsetzen/i.test(t) ? 'umsetzung' : 'info';
const words = t => new Set(t.toLowerCase().replace(/^((aw|re|wg|fw)\s*:\s*)+/g, '').split(/[^a-zäöüéèà0-9]+/).filter(w => w.length > 3));
function findSeite(subject) {
  const w = words(subject); let best = null, s0 = 0;
  db.all('wseite').forEach(p => { const pw = words(p.title), c = [...w].filter(x => pw.has(x)).length / Math.max(1, Math.min(w.size, pw.size)); if (c > s0) { s0 = c; best = p; } });
  return s0 >= .6 ? best : null;
}

/* ---------- texte : liens, listes, blocs à copier, glossaire souligné ---------- */
function glossify(html) {
  const G = gloss().filter(g => g.term.length > 1).sort((a, b) => b.term.length - a.term.length); if (!G.length) return html;
  const re = new RegExp(`(^|[^\\wäöü])(${G.map(g => g.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\wäöü])`, 'gi');
  return html.split(/(<[^>]+>)/).map(part => part.startsWith('<') ? part : part.replace(re, (m, pre, t) => { const g = G.find(x => x.term.toLowerCase() === t.toLowerCase()); return `${pre}<abbr class="gl" title="${esc(g.fr || 'pas encore défini')}${g.wo ? ' · ' + esc(g.wo) : ''}">${t}</abbr>`; })).join('');
}
function rich(text) {
  const blocks = String(text || '').split(/```/);
  return blocks.map((b, i) => i % 2 ? `<div class="wk-code"><pre>${esc(b.trim())}</pre><button class="btn small" data-act="wCopy">kopieren</button></div>`
    : glossify(esc(b).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
      .split('\n').map(l => /^\s*[-•]\s+/.test(l) ? `<li>${l.replace(/^\s*[-•]\s+/, '')}</li>` : l === '' ? '<br>' : `<p>${l}</p>`).join('').replace(/(<li>.*?<\/li>)+/g, m => `<ul>${m}</ul>`))).join('');
}
function trBox(key, text) {
  const t = ui.tr[key];
  return `<div class="wk-tr"><button class="btn small" data-act="wTr" data-k="${key}">auf französisch</button>${t ? `<div class="wk-tr-out">${esc(t).replace(/\n/g, '<br>')}</div>` : ''}<textarea hidden data-trsrc="${key}">${esc(text)}</textarea></div>`;
}

/* ---------- onglets ---------- */
const chip = (d, s) => `<span class="chip">${esc(d || 'intern')}</span>${s ? ` <span class="chip st-${s}">${s}</span>` : ''}`;
function bubbles(msgs, key) {
  return msgs.map((m, i) => `<div class="wk-msg"><div class="meta"><b>${esc(m.from)}</b> · ${fmt(m.date)}</div>${rich(m.text)}${key ? trBox(key + '-' + i, m.text) : ''}</div>`).join('');
}
function newsTab() {
  const d = ui.draft, all = db.all('wnews').sort((a, b) => b.date.localeCompare(a.date) || (b.created || '').localeCompare(a.created || ''));
  const L = all.filter(n => { const p = db.get(n.seite); return p && (!ui.dom || p.domain === ui.dom); }).slice(0, 40);
  return `<form class="card add" data-form="wPaste"><textarea name="raw" rows="4" placeholder="mail hier einfügen (ganzer verlauf) — grüsse, signaturen und empfängerlisten werden entfernt" style="width:100%"></textarea>
      <div class="dlg-actions"><button class="btn primary">aufbereiten</button></div></form>
    ${d ? `<div class="card wk-draft"><h2 class="sec" style="margin-top:0">vorschau <small>${d.msgs.length} nachricht(en)</small></h2>${bubbles(d.msgs)}
      <form data-form="wSaveNews" class="fgrid" style="margin-top:10px">
        <label>thema<select name="seite"><option value="neu">neu : ${esc(d.subject)}</option>${seiten().map(p => `<option value="${p.id}" ${d.match === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select></label>
        <label>bereich<input type="text" name="domain" list="wDoms" value="${esc(d.domain)}"></label>
        <label>status<select name="status">${STATUS.map(s => `<option ${d.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <div class="dlg-actions" style="grid-column:1/-1"><button type="button" class="btn" data-act="wDraftX">verwerfen</button><button class="btn primary">speichern</button></div></form></div>` : ''}
    ${L.map(n => { const p = db.get(n.seite); return `<div class="card wk-news ${p.unread ? 'unread' : ''}"><div class="wk-news-h"><b data-act="wOpen" data-id="${p.id}">${esc(p.title)}</b>${chip(p.domain, p.status)}<span class="meta num">${fmt(n.date)}</span></div>${bubbles(n.msgs.slice(-2), n.id)}${n.msgs.length > 2 ? `<button class="btn small" data-act="wOpen" data-id="${p.id}">ganzer verlauf (${n.msgs.length})</button>` : ''}</div>`; }).join('') || '<p class="muted">noch keine news.</p>'}`;
}
function seiteView(p) {
  const N = newsOf(p.id);
  if (ui.edit === p.id) return `<form class="card" data-form="wSaveSeite" data-id="${p.id}"><div class="fgrid">
      <label>titel<input type="text" name="title" value="${esc(p.title)}" required></label><label>bereich<input type="text" name="domain" list="wDoms" value="${esc(p.domain)}"></label>
      <label>status<select name="status"><option value="">—</option>${STATUS.map(s => `<option ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>
      <textarea name="body" rows="14" style="width:100%;margin-top:10px" placeholder="text, links, listen (- punkt), formeln zwischen \`\`\` … \`\`\`">${esc(p.body)}</textarea>
      <div class="dlg-actions"><button type="button" class="btn" data-act="wDel" data-id="${p.id}">löschen</button><button type="button" class="btn" data-act="wEditX">abbrechen</button><button class="btn primary">speichern</button></div></form>`;
  return `<article class="card wk-page"><p><button class="btn small" data-act="wBack">← alle seiten</button></p>
    <h2 class="sec" style="margin-top:0">${esc(p.title)} <small>${chip(p.domain, p.status)} <button class="btn small" data-act="wEdit" data-id="${p.id}">bearbeiten</button></small></h2>
    ${p.body ? `<div class="wk-body">${rich(p.body)}</div>${trBox('p-' + p.id, p.body)}` : '<p class="muted">noch kein text — « bearbeiten » für notizen, links, anleitungen.</p>'}
    ${N.length ? `<h3 class="sub">verlauf</h3>${N.map(n => `<div class="wk-thread"><div class="meta">${fmt(n.date)} · ${esc(n.subject)} <button class="ico" data-act="wNewsDel" data-id="${n.id}" aria-label="löschen">×</button></div>${bubbles(n.msgs, n.id)}</div>`).join('')}` : ''}</article>`;
}
function seitenTab() {
  const p = ui.open && db.get(ui.open); if (p) return seiteView(p);
  const L = seiten().filter(s => !ui.dom || s.domain === ui.dom), doms = [...new Set(L.map(s => s.domain || 'intern'))].sort();
  return `<form class="card add" data-form="wNewSeite"><div class="add-row"><input type="text" name="title" placeholder="neue seite : anleitung, thema, link-sammlung …" required><input type="text" name="domain" list="wDoms" placeholder="bereich" style="flex:0 1 160px"><button class="btn primary">+</button></div></form>
    ${doms.map(d => `<h2 class="sec">${esc(d)} <small>${L.filter(s => (s.domain || 'intern') === d).length}</small></h2><div class="wk-list">${L.filter(s => (s.domain || 'intern') === d).map(s => `<button class="wk-item ${s.unread ? 'unread' : ''}" data-act="wOpen" data-id="${s.id}"><b>${esc(s.title)}</b>${s.status ? `<span class="chip st-${s.status}">${s.status}</span>` : ''}<span class="meta">${fmt(s.updated || todayIso())} · ${newsOf(s.id).length} news</span></button>`).join('')}</div>`).join('') || '<p class="muted">noch keine seiten.</p>'}`;
}
function glossarTab() {
  const e = ui.edit && db.get(ui.edit)?.term !== undefined ? db.get(ui.edit) : null, G = gloss().filter(g => !ui.dom || g.domain === ui.dom);
  return `<form class="card add" data-form="wGloss"><div class="fgrid">
      <label>begriff<input type="text" name="term" value="${esc(e?.term)}" required></label><label>erklärung (fr)<input type="text" name="fr" value="${esc(e?.fr)}"></label>
      <label>wo (rr14 benutzerfelder, emm …)<input type="text" name="wo" value="${esc(e?.wo)}"></label><label>so sagen wir<input type="text" name="hinweis" value="${esc(e?.hinweis)}" placeholder="« wettbewerb », nicht « kategorie »"></label>
      <label>bereich<input type="text" name="domain" list="wDoms" value="${esc(e?.domain)}"></label></div>
      <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="wEditX">abbrechen</button>' : ''}<button class="btn primary">${e ? 'speichern' : 'hinzufügen'}</button></div></form>
    <p class="muted" style="font-size:.85rem">jeder begriff wird in news und seiten automatisch unterstrichen — maus darüber = erklärung.</p>
    ${G.map(g => `<div class="task wk-gl" style="--gc:#7E9FD6"><span class="ttl"><b>${esc(g.term)}</b>${g.domain ? ` <span class="chip">${esc(g.domain)}</span>` : ''}<br><span>${g.fr ? esc(g.fr) : '<i class="muted">à compléter</i>'}</span>${g.wo || g.hinweis ? `<br><span class="meta">${esc([g.wo, g.hinweis].filter(Boolean).join(' · '))}</span>` : ''}</span>
      <button class="ico" data-act="wGlEdit" data-id="${g.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="wGlDel" data-id="${g.id}" aria-label="löschen">×</button></div>`).join('')}`;
}
function searchResults(q) {
  const n = q.toLowerCase(), hit = t => String(t || '').toLowerCase().includes(n), out = [];
  seiten().forEach(p => (hit(p.title) || hit(p.body)) && out.push(`<button class="wk-item" data-act="wOpen" data-id="${p.id}"><b>${esc(p.title)}</b><span class="meta">seite · ${esc(p.domain || '')}</span></button>`));
  db.all('wnews').forEach(x => x.msgs.some(m => hit(m.text)) && db.get(x.seite) && out.push(`<button class="wk-item" data-act="wOpen" data-id="${x.seite}"><b>${esc(db.get(x.seite).title)}</b><span class="meta">news ${fmt(x.date)}</span></button>`));
  gloss().forEach(g => (hit(g.term) || hit(g.fr)) && out.push(`<div class="wk-item"><b>${esc(g.term)}</b><span class="meta">glossar · ${esc(g.fr || '')}</span></div>`));
  db.all('meeting').forEach(m => (hit(m.protokoll) || (m.notizen || []).some(x => hit(x.t))) && out.push(`<button class="wk-item" data-act="wMeeting" data-id="${m.id}"><b>ssm-meeting ${fmt(m.date)}</b><span class="meta">meeting</span></button>`));
  return `<h2 class="sec">suche « ${esc(q)} » <small>${out.length}</small></h2><div class="wk-list">${out.join('') || '<p class="muted">nichts gefunden</p>'}</div>`;
}

function seed() {
  const s = M.settings(); if (s.wikiSeeded) return;
  if (!gloss().length) [['brutto zeit', 'temps depuis le départ officiel (coup de pistolet) jusqu’à l’arrivée — « gun time ».', 'rr14', 'rr14'],
    ['netto zeit', 'temps de la puce : du passage de la ligne de départ jusqu’à l’arrivée — « chip time ».', 'rr14', 'rr14'],
    ['custom attribute', 'champ supplémentaire défini pour une course (à vérifier / compléter).', 'emm', 'emm'], ['noc', 'new order concept — le nouveau concept de commande (à compléter).', '', 'onreg'],
    ['startsafe', '', '', ''], ['rms', '', '', '']].forEach(([term, fr, wo, domain]) => db.put('wglossar', { term, fr, wo, hinweis: '', domain }));
  M.saveSettings({ wikiSeeded: true });
}

function render() {
  seed();
  const TABS = [['news', 'news'], ['seiten', 'seiten'], ['glossar', 'glossar'], ['meetings', 'ssm-meetings']];
  const doms = [...new Set([...DOMAINS, ...seiten().map(p => p.domain).filter(Boolean), ...gloss().map(g => g.domain).filter(Boolean)])];
  return `<h1 class="title">wiki</h1><p class="subtitle">${seiten().length} seiten · ${db.all('wnews').length} news · ${gloss().length} begriffe</p>
    <div class="toolbar"><input type="search" data-input="wSearch" value="${esc(ui.q)}" placeholder="alles durchsuchen …" aria-label="suchen" style="flex:1"></div>
    <div class="filters">${TABS.map(([k, l]) => `<button class="${ui.tab === k && !ui.q ? 'on' : ''}" data-act="wTab" data-v="${k}">${l}</button>`).join('')}</div>
    ${ui.tab !== 'meetings' && !ui.q ? `<div class="filters"><button class="${!ui.dom ? 'on' : ''}" data-act="wDom" data-v="">alle bereiche</button>${doms.map(d => `<button class="${ui.dom === d ? 'on' : ''}" data-act="wDom" data-v="${esc(d)}">${esc(d)}</button>`).join('')}</div>` : ''}
    <datalist id="wDoms">${doms.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    ${ui.q.length > 1 ? searchResults(ui.q) : ui.tab === 'news' ? newsTab() : ui.tab === 'seiten' ? seitenTab() : ui.tab === 'glossar' ? glossarTab() : `<div class="wk-meet">${ssm.render()}</div>`}`;
}

const go = (tab, ctx) => { ui.tab = tab; local.set('wikiTab', tab); ctx.render(); };
export default {
  render,
  actions: {
    ...ssm.actions,
    wTab(el, ctx) { ui.q = ''; ui.open = null; ui.edit = null; go(el.dataset.v, ctx); },
    wDom(el, ctx) { ui.dom = el.dataset.v; ctx.render(); },
    wOpen(el, ctx) { const p = db.get(el.dataset.id); if (p?.unread) db.put('wseite', { ...p, unread: false }); ui.open = el.dataset.id; ui.q = ''; ui.edit = null; go('seiten', ctx); window.scrollTo(0, 0); },
    wBack(el, ctx) { ui.open = null; ctx.render(); },
    wEdit(el, ctx) { ui.edit = el.dataset.id; ctx.render(); },
    wEditX(el, ctx) { ui.edit = null; ctx.render(); },
    wDel(el, ctx) { if (!confirm('seite und ihre news löschen ?')) return; newsOf(el.dataset.id).forEach(n => db.del(n.id)); db.del(el.dataset.id); ui.open = null; ui.edit = null; ctx.render(); },
    wNewsDel(el, ctx) { if (confirm('diese news löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    wDraftX(el, ctx) { ui.draft = null; ctx.render(); },
    wGlEdit(el, ctx) { ui.edit = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
    wGlDel(el, ctx) { if (confirm('begriff löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    wMeeting(el, ctx) { ui.q = ''; go('meetings', ctx); ssm.actions.openM(el, ctx); },
    async wCopy(el) { try { await navigator.clipboard.writeText(el.previousElementSibling.textContent); toast('kopiert'); } catch (e) {} },
    async wTr(el, ctx) {
      const k = el.dataset.k, src = document.querySelector(`[data-trsrc="${k}"]`)?.value || '';
      if (ui.tr[k]) { delete ui.tr[k]; return ctx.render(); }
      try {
        if ('Translator' in self) { el.textContent = 'übersetze …'; const t = await self.Translator.create({ sourceLanguage: 'de', targetLanguage: 'fr' }); ui.tr[k] = await t.translate(src); return ctx.render(); }
      } catch (e) {}
      window.open('https://www.deepl.com/translator#de/fr/' + encodeURIComponent(src.slice(0, 4500)), '_blank');
    },
  },
  forms: {
    ...ssm.forms,
    wPaste(f, ctx) {
      const raw = f.raw.value.trim(); if (!raw) return;
      const r = parseMail(raw), all = r.msgs.map(m => m.text).join('\n');
      ui.draft = { ...r, domain: guessDomain(r.subject + ' ' + all), status: guessStatus(all), match: findSeite(r.subject)?.id || null }; ctx.render();
    },
    wSaveNews(f, ctx) {
      const d = ui.draft; if (!d) return; const last = d.msgs[d.msgs.length - 1]?.date || todayIso();
      let id = f.seite.value;
      if (id === 'neu') id = db.put('wseite', { title: d.subject, domain: f.domain.value.trim().toLowerCase() || 'intern', status: f.status.value, body: '', updated: last, unread: true });
      else { const p = db.get(id); db.put('wseite', { ...p, status: f.status.value || p.status, domain: f.domain.value.trim().toLowerCase() || p.domain, updated: last > (p.updated || '') ? last : p.updated, unread: true }); }
      db.put('wnews', { seite: id, date: last, subject: d.subject, msgs: d.msgs, created: new Date().toISOString() });
      ui.draft = null; toast('gespeichert'); ctx.render();
    },
    wNewSeite(f, ctx) { const id = db.put('wseite', { title: f.title.value.trim(), domain: f.domain.value.trim().toLowerCase() || 'intern', status: '', body: '', updated: todayIso() }); ui.open = id; ui.edit = id; ctx.render(); },
    wSaveSeite(f, ctx) { const p = db.get(f.dataset.id); db.put('wseite', { ...p, title: f.title.value.trim(), domain: f.domain.value.trim().toLowerCase() || 'intern', status: f.status.value, body: f.body.value, updated: todayIso() }); ui.edit = null; ctx.render(); },
    wGloss(f, ctx) {
      const v = { term: f.term.value.trim().toLowerCase(), fr: f.fr.value.trim(), wo: f.wo.value.trim(), hinweis: f.hinweis.value.trim(), domain: f.domain.value.trim().toLowerCase() };
      const old = ui.edit && db.get(ui.edit); db.put('wglossar', old?.term !== undefined ? { ...old, ...v } : v); ui.edit = null; ctx.render();
    },
  },
  inputs: { ...(ssm.inputs || {}), wSearch(el, ctx) { ui.q = el.value; ctx.render(); const s = document.querySelector('[data-input=wSearch]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); } },
  edits: ssm.edits,
  reset() { ui.open = null; ui.edit = null; ui.q = ''; ssm.reset?.(); },
};
