// wiki (workspace) : catalogue de fonctions tiré des release notes et des mails de thomas.
// kinds : `wseite`   (= fiche) { title, domain, status neu|einsetzbar|workaround|geplant|info, typ funktion|tipp|intern, links:[{t,url}], body (ma note), updated, unread }
//         `wnews`    (= entrée du verlauf) { seite, date, subject (source), release?, from?, text | msgs:[{date, from, text}] }
//         `wrelease` { date, title, fixes:[{t, seite?}] }
//         `wglossar` { term, fr, wo, hinweis, domain }
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, todayIso, toast, local } from '../util.js';
import ssm from './ssm.js';
import * as A from '../arbeit.js';
const DOMAINS = ['onreg', 'emm', 'gruppen', 'startplatzbörse', 'zahlung', 'benachrichtigungen', 'myds', 'website', 'rr14', 'racemap', 'rapidmail', 'rankinghub', 'printcenter', 'odoo', 'intern'];
const STATUS = ['neu', 'einsetzbar', 'workaround', 'geplant', 'info'];
const TYPES = { funktion: 'funktionen', tipp: 'tipps', intern: 'intern' };
const KW = { gruppen: /gruppe|prepaid|slots/i, 'startplatzbörse': /startplatzbörse|marketplace|marktplatz/i, zahlung: /zahlung|checkout|sepa|twint|paypal|gebühr|rechnung/i,
  benachrichtigungen: /e-mail|benachrichtigung|notification|sovy/i, myds: /\bmyds\b|mydatasport/i, website: /website|editionsseite|eventkalender/i,
  emm: /\bemm\b|custom attribute|attribut|voucher|gutschein|discount|rabatt|kunden|customer/i, onreg: /onreg|anmeld|limit|registr|nachmeld|einstiegsseite|entry page/i,
  rr14: /race ?result|\brr ?14\b|rangliste|zeitmess|timing/i, racemap: /racemap|tracking/i, rapidmail: /rapidmail|newsletter|mailing/i, rankinghub: /rankinghub/i, printcenter: /printcenter|druck/i, odoo: /odoo|zeiterfass/i };
const SECT = [[/^(emm)$/i, 'emm'], [/^(online[- ]anmeldung|onreg( v2)?|einstiegsseite online[- ]anmeldung|anmeldung)$/i, 'onreg'], [/^(weiterentwicklung )?startplatzbörse$/i, 'startplatzbörse'],
  [/^gruppen(anmeldung)?$/i, 'gruppen'], [/^benachrichtigungen$/i, 'benachrichtigungen'], [/^website$/i, 'website'], [/^myds$/i, 'myds'], [/^(checkout|zahlung(en)?|zahlungsarten)$/i, 'zahlung'],
  [/^fehlerbehebungen/i, 'fix']];
const ui = { tab: local.get('wikiTab', 'neu'), open: null, edit: null, q: '', dom: '', draft: null, tr: {}, rel: null };
const fiches = () => db.all('wseite').sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
const typOf = p => p.typ || 'funktion';
const entriesOf = id => db.all('wnews').filter(n => n.seite === id).sort((a, b) => b.date.localeCompare(a.date));
const releases = () => db.all('wrelease').sort((a, b) => b.date.localeCompare(a.date));
const gloss = () => db.all('wglossar').sort((a, b) => a.term.localeCompare(b.term));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

const guessDomain = t => Object.entries(KW).find(([, r]) => r.test(t))?.[0] || 'intern';
const guessStatus = t => /workaround/i.test(t) ? 'workaround' : /ab sofort verwendet|einsetzbar|kann .* verwendet werden|getestet/i.test(t) ? 'einsetzbar' : /geplant|ende jahr|werden wir (dies )?noch|folgt/i.test(t) ? 'geplant' : 'neu';
const words = t => new Set(norm(t).replace(/^((aw|re|wg|fw)\s*:\s*)+/g, '').replace(/^(doku(mentation)?|anleitung)\s+/, '').split(/[^a-z0-9ß]+/).filter(w => w.length > 3));
function findSeite(title) {
  const w = words(title); let best = null, s0 = 0;
  db.all('wseite').forEach(p => { const pw = words(p.title), c = [...w].filter(x => pw.has(x)).length / Math.max(1, Math.min(w.size, pw.size)); if (c > s0) { s0 = c; best = p; } });
  return s0 >= .5 ? best : null;
}
const linkTitle = u => { try { const m = u.match(/\/pages\/\d+\/([^?#]+)/); return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : 'confluence'; } catch { return 'confluence'; } };
const linksIn = t => [...new Set((String(t).match(/https?:\/\/[^\s<>»"]+/g) || []).map(u => u.replace(/[).,;]+$/, '').replace(/\?xpis=.*$/, '')))].filter(u => /atlassian|confluence/.test(u)).map(url => ({ t: linkTitle(url), url }));

/* ---------- release notes collées : découpe par bereich et par titre ---------- */
export function splitRelease(text) {
  const L = text.replace(/\r/g, '').split('\n').map(l => l.replace(/ /g, ' ').trim()), items = [], fixes = [];
  let dom = null, cur = null, prev = '';
  const nextFilled = i => { for (let j = i + 1; j < L.length; j++) if (L[j]) return L[j]; return ''; };
  for (let i = 0; i < L.length; i++) {
    const l = L[i]; if (!l) continue;
    const sec = SECT.find(([r]) => r.test(l));
    if (sec) { dom = sec[1]; cur = null; prev = l + '.'; continue; }
    if (!dom) { prev = l; continue; }
    if (dom === 'fix') { fixes.push(l.replace(/^[-•·*]\s*/, '')); continue; }
    const nx = nextFilled(i), isTitle = l.length <= 90 && /^[A-ZÄÖÜ0-9«"]/.test(l) && !/[.:;,]$/.test(l) && !/^[-•·*]/.test(l) && (nx.length > 90 || /[.!]$/.test(nx)) && (!prev || /[.!?]$/.test(prev) || SECT.some(([r]) => r.test(prev.replace(/\.$/, ''))));
    if (isTitle) { cur = { title: l.replace(/^(myds|emm|website)\s*:\s*/i, ''), domain: dom, text: '' }; items.push(cur); }
    else if (cur) cur.text += (cur.text ? '\n' : '') + (/^[-•·*]/.test(l) ? l : (l.length < 60 && !/[.!:]$/.test(l) && /:$/.test(prev) || (l.length < 80 && !/[.!:]$/.test(l) && cur.text.split('\n').pop().startsWith('- '))) ? '- ' + l : l);
    prev = l;
  }
  return { items: items.filter(x => x.text), fixes };
}
const isRelease = (subject, text) => /release/i.test(subject) || /release notes/i.test(text.slice(0, 400));

function makeDraft(raw) {
  const r = parseMail(raw), main = [...r.msgs].sort((a, b) => b.text.length - a.text.length)[0] || { text: '', date: todayIso() };
  const dm = (r.subject + ' ' + raw.slice(0, 600)).match(/(\d{1,2})\.(\d{1,2})\.(20\d\d)/), date = dm ? `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}` : main.date || todayIso();
  if (isRelease(r.subject, main.text)) {
    const s = splitRelease(main.text);
    if (s.items.length || s.fixes.length) return { release: true, title: r.subject.replace(/^(betreff|subject)\s*:\s*/i, '').replace(/^((aw|re|wg|fw)\s*:\s*)+/i, '') || 'release notes', date, fixes: s.fixes,
      items: s.items.map(x => ({ ...x, on: true, target: findSeite(x.title)?.id || 'neu', status: 'neu' })) };
  }
  const all = r.msgs.map(m => m.text).join('\n'), title = r.subject.replace(/^(doku(mentation)?|anleitung)\s+(zu[rm]?\s+)?/i, '').trim();
  const links = linksIn(all), t = title.length > 3 ? title : links[0]?.t || 'ohne titel';
  return { release: false, date, msgs: r.msgs, subject: r.subject, links,
    items: [{ title: t, domain: guessDomain(t + ' ' + all), on: true, target: findSeite(t)?.id || 'neu', status: guessStatus(all), typ: /workaround|f12|tipp/i.test(all) ? 'tipp' : 'funktion' }] };
}
function saveDraft(f) {
  const d = ui.draft; let n = 0, relId = null;
  if (d.release) relId = db.put('wrelease', { date: f.rdate.value || d.date, title: f.rtitle.value.trim() || d.title, fixes: f.fixes.value.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t })) });
  d.items.forEach((it, i) => {
    if (!f['on' + i]?.checked) return;
    const title = f['t' + i].value.trim() || it.title, domain = f['d' + i].value.trim().toLowerCase() || 'intern', target = f['s' + i].value, status = f['st' + i]?.value || it.status;
    let id = target;
    if (target === 'neu') id = db.put('wseite', { title, domain, status, typ: f['ty' + i]?.value || it.typ || (domain === 'intern' ? 'intern' : 'funktion'), body: '', links: d.links || [], updated: d.date, unread: true });
    else { const p = db.get(id); const links = [...(p.links || [])]; (d.links || []).forEach(l => links.some(x => x.url === l.url) || links.push(l)); db.put('wseite', { ...p, status: d.release ? p.status : status, links, updated: d.date > (p.updated || '') ? d.date : p.updated, unread: true }); }
    db.put('wnews', d.release ? { seite: id, date: d.date, subject: f.rtitle.value.trim() || d.title, release: relId, text: it.text, created: new Date().toISOString() }
      : { seite: id, date: d.date, subject: d.subject, msgs: d.msgs, created: new Date().toISOString() });
    n++;
  });
  return n;
}

/* ---------- import du fichier préparé (wiki-import.json) ---------- */
function importWiki(J) {
  if (J?.type !== 'wiki-import') throw new Error('format');
  const ids = {}, c = { f: 0, r: 0, e: 0 };
  (J.fiches || []).forEach(x => {
    const old = db.all('wseite').find(p => norm(p.title) === norm(x.title));
    if (old) { const links = [...(old.links || [])]; (x.links || []).forEach(l => links.some(y => y.url === l.url) || links.push(l)); db.put('wseite', { ...old, links }); ids[x.k] = old.id; }
    else { ids[x.k] = db.put('wseite', { title: x.title, domain: x.domain, status: x.status, typ: x.typ || 'funktion', body: x.body || '', links: x.links || [], updated: x.updated, unread: false }); c.f++; }
  });
  const rid = {};
  (J.releases || []).forEach(r => {
    const old = db.all('wrelease').find(y => norm(y.title) === norm(r.title)); if (old) { rid[r.k] = old.id; return; }
    rid[r.k] = db.put('wrelease', { date: r.date, title: r.title, intro: r.intro || '', fixes: (r.fixes || []).map(x => ({ t: x.t, seite: x.fiche ? ids[x.fiche] : undefined })) }); c.r++;
  });
  (J.eintraege || []).forEach(e => {
    const seite = ids[e.fiche]; if (!seite) return;
    if (db.all('wnews').some(n => n.seite === seite && n.date === e.date && (n.text || '').slice(0, 60) === e.text.slice(0, 60))) return;
    db.put('wnews', { seite, date: e.date, subject: e.quelle, release: e.release ? rid[e.release] : undefined, from: e.from || '', text: e.text, created: new Date().toISOString() }); c.e++;
  });
  fiches().forEach(p => { const d = entriesOf(p.id)[0]?.date; if (d && d > (p.updated || '')) db.put('wseite', { ...p, updated: d }); });
  return c;
}

/* ---------- nettoyage d'un mail collé ---------- */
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

/* ---------- vues ---------- */
const chip = (d, s) => `<span class="chip">${esc(d || 'intern')}</span>${s ? ` <span class="chip st-${s}">${s}</span>` : ''}`;
function bubbles(msgs, key) {
  return msgs.map((m, i) => `<div class="wk-msg"><div class="meta"><b>${esc(m.from)}</b> · ${fmt(m.date)}</div>${rich(m.text)}${key ? trBox(key + '-' + i, m.text) : ''}</div>`).join('');
}
const entryBody = n => n.msgs ? bubbles(n.msgs, n.id) : `<div class="wk-msg">${rich(n.text)}${trBox(n.id, n.text)}</div>`;
const relOf = n => n.release && db.get(n.release);

function draftView(d) {
  const opts = sel => `<option value="neu">+ neue fiche</option>${fiches().map(p => `<option value="${p.id}" ${sel === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}`;
  return `<form class="card wk-draft" data-form="wSaveDraft"><h2 class="sec" style="margin-top:0">vorschau <small>${d.release ? `release · ${d.items.length} funktionen · ${d.fixes.length} korrekturen` : 'mail'}</small></h2>
    ${d.release ? `<div class="fgrid"><label>release<input type="text" name="rtitle" value="${esc(d.title)}"></label><label>datum<input type="date" name="rdate" value="${d.date}"></label></div>` : `${bubbles(d.msgs)}`}
    ${d.items.map((it, i) => `<div class="wk-ditem"><label class="chk"><input type="checkbox" name="on${i}" checked> übernehmen</label>
      <div class="fgrid"><label>titel<input type="text" name="t${i}" value="${esc(it.title)}"></label><label>bereich<input type="text" name="d${i}" list="wDoms" value="${esc(it.domain)}"></label>
      <label>wohin<select name="s${i}">${opts(it.target)}</select></label>
      ${d.release ? '' : `<label>status<select name="st${i}">${STATUS.map(s => `<option ${it.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>art<select name="ty${i}">${Object.keys(TYPES).map(t => `<option ${it.typ === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`}</div>
      ${d.release ? `<details><summary class="meta">text ansehen</summary><div class="wk-body">${rich(it.text)}</div></details>` : ''}</div>`).join('')}
    ${d.release ? `<label style="display:block;margin-top:10px">fehlerbehebungen <small class="muted">(eine pro zeile)</small><textarea name="fixes" rows="${Math.min(10, d.fixes.length + 2)}" style="width:100%">${esc(d.fixes.join('\n'))}</textarea></label>` : ''}
    ${d.links?.length ? `<p class="meta">links : ${d.links.map(l => esc(l.t)).join(' · ')}</p>` : ''}
    <div class="dlg-actions"><button type="button" class="btn" data-act="wDraftX">verwerfen</button><button class="btn primary">speichern</button></div></form>`;
}
function neuTab() {
  const R = releases(), others = db.all('wnews').filter(n => !n.release && db.get(n.seite)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15);
  return `<form class="card add" data-form="wPaste"><textarea name="raw" rows="4" placeholder="mail hier einfügen — release notes werden nach bereich und funktion aufgeteilt, andere mails landen auf einer fiche" style="width:100%"></textarea>
      <div class="dlg-actions"><label class="btn file">import (.json)<input type="file" accept=".json,application/json" data-change="wImport" hidden></label><button class="btn primary">aufbereiten</button></div></form>
    ${ui.draft ? draftView(ui.draft) : ''}
    <div class="wk-cols"><div><h2 class="sec">releases <small>${R.length}</small></h2>
    ${R.map(r => { const E = db.all('wnews').filter(n => n.release === r.id && db.get(n.seite)), open = ui.rel === r.id;
      return `<div class="card wk-rel"><div class="wk-news-h"><b data-act="wRel" data-id="${r.id}">${esc(r.title)}</b><span class="meta num">${fmt(r.date)}</span></div>
        <div class="wk-chips">${E.map(n => { const p = db.get(n.seite); return `<button class="chip-btn ${p.unread ? 'unread' : ''}" data-act="wOpen" data-id="${p.id}">${esc(p.title)}</button>`; }).join('')}</div>
        ${r.fixes?.length ? (open ? `<h3 class="sub">fehlerbehebungen</h3><ul class="wk-fix">${r.fixes.map(x => `<li>${glossify(esc(x.t))}${x.seite && db.get(x.seite) ? ` <button class="linkish" data-act="wOpen" data-id="${x.seite}">→ ${esc(db.get(x.seite).title)}</button>` : ''}</li>`).join('')}</ul><button class="btn small" data-act="wRel" data-id="${r.id}">zuklappen</button>`
          : `<button class="btn small" data-act="wRel" data-id="${r.id}">${r.fixes.length} fehlerbehebungen</button>`) : ''}</div>`; }).join('') || '<p class="muted">noch keine releases.</p>'}</div>
    <div><h2 class="sec">sonst neu</h2>${others.map(n => { const p = db.get(n.seite); return `<button class="wk-item ${p.unread ? 'unread' : ''}" data-act="wOpen" data-id="${p.id}"><b>${esc(p.title)}</b><span class="meta">${fmt(n.date)} · ${esc(typOf(p))}</span></button>`; }).join('') || '<p class="muted">—</p>'}</div></div>`;
}
function ficheView(p) {
  if (ui.edit === p.id) return `<form class="card" data-form="wSaveSeite" data-id="${p.id}"><div class="fgrid">
      <label>titel<input type="text" name="title" value="${esc(p.title)}" required></label><label>bereich<input type="text" name="domain" list="wDoms" value="${esc(p.domain)}"></label>
      <label>status<select name="status">${STATUS.map(s => `<option ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label>art<select name="typ">${Object.keys(TYPES).map(t => `<option ${typOf(p) === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <label style="display:block;margin-top:10px">links <small class="muted">(eine pro zeile : titel | url, oder nur url)</small><textarea name="links" rows="3" style="width:100%">${esc((p.links || []).map(l => `${l.t} | ${l.url}`).join('\n'))}</textarea></label>
      <label style="display:block;margin-top:10px">meine notiz<textarea name="body" rows="8" style="width:100%" placeholder="eigene erklärung, wo es im emm ist, bei welchem event getestet … (- liste, \`\`\` formel \`\`\`)">${esc(p.body)}</textarea></label>
      <div class="dlg-actions"><button type="button" class="btn" data-act="wDel" data-id="${p.id}">löschen</button><button type="button" class="btn" data-act="wEditX">abbrechen</button><button class="btn primary">speichern</button></div></form>`;
  const E = entriesOf(p.id);
  return `<article class="card wk-page"><p><button class="btn small" data-act="wBack">← zurück</button></p>
    <h2 class="sec" style="margin-top:0">${esc(p.title)} <small>${chip(p.domain, p.status)} <button class="btn small" data-act="wEdit" data-id="${p.id}">bearbeiten</button></small></h2>
    ${p.links?.length ? `<p class="wk-links">${p.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">📘 ${esc(l.t)}</a>`).join('')}</p>` : ''}
    ${p.body ? `<div class="wk-note"><div class="meta">meine notiz</div>${rich(p.body)}</div>` : ''}
    ${(() => { const X = releases().flatMap(r => (r.fixes || []).filter(x => x.seite === p.id).map(x => ({ r, t: x.t }))); return X.length ? `<h3 class="sub">fehlerbehebungen <small class="muted">${X.length}</small></h3><ul class="wk-fix">${X.map(x => `<li><b class="num">${fmt(x.r.date)}</b> ${glossify(esc(x.t))}</li>`).join('')}</ul>` : ''; })()}
    <h3 class="sub">verlauf <small class="muted">${E.length}</small></h3>
    ${E.map(n => { const r = relOf(n); return `<div class="wk-thread"><div class="meta"><b class="num">${fmt(n.date)}</b> · ${r ? `<button class="linkish" data-act="wGoRel" data-id="${r.id}">${esc(r.title)}</button>` : esc(n.subject || '')}${n.from ? ' · ' + esc(n.from) : ''} <button class="ico" data-act="wNewsDel" data-id="${n.id}" aria-label="löschen">×</button></div>${entryBody(n)}</div>`; }).join('') || '<p class="muted">noch nichts.</p>'}</article>`;
}
function listTab(typ) {
  const p = ui.open && db.get(ui.open); if (p) return ficheView(p);
  const L = fiches().filter(s => typOf(s) === typ && (!ui.dom || s.domain === ui.dom)), doms = [...new Set(L.map(s => s.domain || 'intern'))].sort((a, b) => DOMAINS.indexOf(a) - DOMAINS.indexOf(b));
  return `<form class="card add" data-form="wNewSeite" data-typ="${typ}"><div class="add-row"><input type="text" name="title" placeholder="${typ === 'tipp' ? 'neuer tipp' : typ === 'intern' ? 'neue info' : 'neue fiche : funktion, anleitung …'}" required><input type="text" name="domain" list="wDoms" placeholder="bereich" style="flex:0 1 160px"><button class="btn primary">+</button></div></form>
    ${doms.map(d => `<h2 class="sec">${esc(d)} <small>${L.filter(s => (s.domain || 'intern') === d).length}</small></h2><div class="wk-list">${L.filter(s => (s.domain || 'intern') === d).map(s => `<button class="wk-item ${s.unread ? 'unread' : ''}" data-act="wOpen" data-id="${s.id}"><b>${esc(s.title)}</b>${s.status ? `<span class="chip st-${s.status}">${s.status}</span>` : ''}<span class="meta">${fmt(s.updated || todayIso())} · ${entriesOf(s.id).length}</span></button>`).join('')}</div>`).join('') || '<p class="muted">noch nichts.</p>'}`;
}
function glossarTab() {
  const e = ui.edit && db.get(ui.edit)?.term !== undefined ? db.get(ui.edit) : null, G = gloss().filter(g => !ui.dom || g.domain === ui.dom);
  return `<form class="card add" data-form="wGloss"><div class="fgrid">
      <label>begriff<input type="text" name="term" value="${esc(e?.term)}" required></label><label>erklärung (fr)<input type="text" name="fr" value="${esc(e?.fr)}"></label>
      <label>wo (rr14 benutzerfelder, emm …)<input type="text" name="wo" value="${esc(e?.wo)}"></label><label>so sagen wir<input type="text" name="hinweis" value="${esc(e?.hinweis)}" placeholder="« wettbewerb », nicht « kategorie »"></label>
      <label>bereich<input type="text" name="domain" list="wDoms" value="${esc(e?.domain)}"></label></div>
      <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="wEditX">abbrechen</button>' : ''}<button class="btn primary">${e ? 'speichern' : 'hinzufügen'}</button></div></form>
    <p class="muted" style="font-size:.85rem">jeder begriff wird überall automatisch unterstrichen — maus darüber = erklärung.</p>
    ${G.map(g => `<div class="task wk-gl" style="--gc:#7E9FD6"><span class="ttl"><b>${esc(g.term)}</b>${g.domain ? ` <span class="chip">${esc(g.domain)}</span>` : ''}<br><span>${g.fr ? esc(g.fr) : '<i class="muted">à compléter</i>'}</span>${g.wo || g.hinweis ? `<br><span class="meta">${esc([g.wo, g.hinweis].filter(Boolean).join(' · '))}</span>` : ''}</span>
      <button class="ico" data-act="wGlEdit" data-id="${g.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="wGlDel" data-id="${g.id}" aria-label="löschen">×</button></div>`).join('')}`;
}
function searchResults(q) {
  const n = norm(q), hit = t => norm(t).includes(n), out = [], seen = new Set();
  const add = (id, html) => { if (!seen.has(id)) { seen.add(id); out.push(html); } };
  fiches().forEach(p => (hit(p.title) || hit(p.body)) && add(p.id, `<button class="wk-item" data-act="wOpen" data-id="${p.id}"><b>${esc(p.title)}</b><span class="meta">${esc(typOf(p))} · ${esc(p.domain || '')}</span></button>`));
  db.all('wnews').forEach(x => db.get(x.seite) && (hit(x.text) || (x.msgs || []).some(m => hit(m.text))) && add(x.seite, `<button class="wk-item" data-act="wOpen" data-id="${x.seite}"><b>${esc(db.get(x.seite).title)}</b><span class="meta">${fmt(x.date)}</span></button>`));
  releases().forEach(r => (r.fixes || []).filter(f => hit(f.t)).forEach((f, i) => add(r.id + i, `<button class="wk-item" data-act="wGoRel" data-id="${r.id}"><b>${esc(f.t.slice(0, 110))}</b><span class="meta">fehlerbehebung · ${fmt(r.date)}</span></button>`)));
  gloss().forEach(g => (hit(g.term) || hit(g.fr)) && add(g.id, `<div class="wk-item"><b>${esc(g.term)}</b><span class="meta">glossar · ${esc(g.fr || '')}</span></div>`));
  db.all('meeting').forEach(m => (hit(m.protokoll) || (m.notizen || []).some(x => hit(x.t))) && add(m.id, `<button class="wk-item" data-act="wMeeting" data-id="${m.id}"><b>ssm-meeting ${fmt(m.date)}</b><span class="meta">meeting</span></button>`));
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
  if (!['neu', 'funktion', 'tipp', 'intern', 'glossar', 'mails', 'meetings'].includes(ui.tab)) ui.tab = 'neu';
  const TABS = [['neu', 'was ist neu'], ['funktion', 'funktionen'], ['tipp', 'tipps'], ['intern', 'intern'], ['glossar', 'glossar'], ['mails', 'mailvorlagen'], ['meetings', 'ssm-meetings']];
  const doms = [...new Set([...DOMAINS, ...fiches().map(p => p.domain).filter(Boolean), ...gloss().map(g => g.domain).filter(Boolean)])];
  const unread = t => fiches().filter(p => p.unread && typOf(p) === t).length;
  const showDom = ['funktion', 'tipp', 'intern', 'glossar'].includes(ui.tab) && !ui.q && !ui.open;
  return `<h1 class="title">wiki</h1><p class="subtitle">${fiches().filter(p => typOf(p) === 'funktion').length} funktionen · ${releases().length} releases · ${gloss().length} begriffe</p>
    <div class="toolbar"><input type="search" data-input="wSearch" value="${esc(ui.q)}" placeholder="alles durchsuchen …" aria-label="suchen" style="flex:1"></div>
    <div class="filters">${TABS.map(([k, l]) => `<button class="${ui.tab === k && !ui.q ? 'on' : ''}" data-act="wTab" data-v="${k}">${l}${TYPES[k] && unread(k) ? ` <b class="dot-n">${unread(k)}</b>` : ''}</button>`).join('')}</div>
    ${showDom ? `<div class="filters"><button class="${!ui.dom ? 'on' : ''}" data-act="wDom" data-v="">alle bereiche</button>${doms.filter(d => (ui.tab === 'glossar' ? gloss() : fiches().filter(p => typOf(p) === ui.tab)).some(x => x.domain === d)).map(d => `<button class="${ui.dom === d ? 'on' : ''}" data-act="wDom" data-v="${esc(d)}">${esc(d)}</button>`).join('')}</div>` : ''}
    <datalist id="wDoms">${doms.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    ${ui.q.length > 1 ? searchResults(ui.q) : ui.tab === 'neu' ? (ui.open && db.get(ui.open) ? ficheView(db.get(ui.open)) : neuTab()) : TYPES[ui.tab] ? listTab(ui.tab) : ui.tab === 'glossar' ? glossarTab() : ui.tab === 'mails' ? A.mailTab() : `<div class="wk-meet">${ssm.render()}</div>`}`;
}

const go = (tab, ctx) => { ui.tab = tab; local.set('wikiTab', tab); ctx.render(); };
const parseLinks = t => t.split('\n').map(s => s.trim()).filter(Boolean).map(s => { const m = s.match(/^(.*?)\s*\|\s*(https?:\/\/\S+)$/); return m ? { t: m[1] || linkTitle(m[2]), url: m[2] } : /^https?:/.test(s) ? { t: linkTitle(s), url: s } : null; }).filter(Boolean);
export default {
  render,
  actions: {
    ...ssm.actions,
    ...A.actions,
    wTab(el, ctx) { ui.q = ''; ui.open = null; ui.edit = null; ui.dom = ''; go(el.dataset.v, ctx); },
    wDom(el, ctx) { ui.dom = el.dataset.v; ctx.render(); },
    wOpen(el, ctx) { const p = db.get(el.dataset.id); if (!p) return; if (p.unread) db.put('wseite', { ...p, unread: false }); ui.open = p.id; ui.edit = null; if (ui.q) { ui.q = ''; } ctx.render(); window.scrollTo(0, 0); },
    wBack(el, ctx) { ui.open = null; ctx.render(); },
    wRel(el, ctx) { ui.rel = ui.rel === el.dataset.id ? null : el.dataset.id; ctx.render(); },
    wGoRel(el, ctx) { ui.q = ''; ui.open = null; ui.rel = el.dataset.id; go('neu', ctx); },
    wEdit(el, ctx) { ui.edit = el.dataset.id; ctx.render(); },
    wEditX(el, ctx) { ui.edit = null; ctx.render(); },
    wDel(el, ctx) { if (!confirm('fiche und ihren verlauf löschen ?')) return; entriesOf(el.dataset.id).forEach(n => db.del(n.id)); db.del(el.dataset.id); ui.open = null; ui.edit = null; ctx.render(); },
    wNewsDel(el, ctx) { if (confirm('diesen eintrag löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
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
    ...A.forms,
    wPaste(f, ctx) { const raw = f.raw.value.trim(); if (!raw) return; ui.draft = makeDraft(raw); ctx.render(); },
    wSaveDraft(f, ctx) { const n = saveDraft(f); ui.draft = null; toast(`${n} fiche(s) aktualisiert`); ctx.render(); },
    wNewSeite(f, ctx) { const id = db.put('wseite', { title: f.title.value.trim(), domain: f.domain.value.trim().toLowerCase() || 'intern', status: f.dataset.typ === 'funktion' ? 'neu' : 'info', typ: f.dataset.typ, body: '', links: [], updated: todayIso() }); ui.open = id; ui.edit = id; ctx.render(); },
    wSaveSeite(f, ctx) { const p = db.get(f.dataset.id); db.put('wseite', { ...p, title: f.title.value.trim(), domain: f.domain.value.trim().toLowerCase() || 'intern', status: f.status.value, typ: f.typ.value, links: parseLinks(f.links.value), body: f.body.value }); ui.edit = null; ctx.render(); },
    wGloss(f, ctx) {
      const v = { term: f.term.value.trim().toLowerCase(), fr: f.fr.value.trim(), wo: f.wo.value.trim(), hinweis: f.hinweis.value.trim(), domain: f.domain.value.trim().toLowerCase() };
      const old = ui.edit && db.get(ui.edit); db.put('wglossar', old?.term !== undefined ? { ...old, ...v } : v); ui.edit = null; ctx.render();
    },
  },
  files: {
    async wImport(file, ctx) {
      try { const c = importWiki(JSON.parse(await file.text())); toast(`importiert : ${c.f} fiches · ${c.r} releases · ${c.e} einträge`, 5000); ctx.render(); }
      catch (e) { toast('datei nicht erkannt (wiki-import.json erwartet)'); }
    },
  },
  inputs: { ...(ssm.inputs || {}), wSearch(el, ctx) { ui.q = el.value; ctx.render(); const s = document.querySelector('[data-input=wSearch]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); } },
  edits: ssm.edits,
  reset() { ui.open = null; ui.edit = null; ui.q = ''; ssm.reset?.(); },
};
