// espace académique (français) : mémoire nid-du-crô. aperçu, dernière version (analyse du .docx),
// fil rouge (corrections), frise & to-do, références (import zotero + contrôle des citations).
import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, fmt, daysTo, todayIso, iso, addDays, parseIso, toast, pad } from '../util.js';

/* ---------- réglages ---------- */
const DEF = { soutenance: '', depot: '', objectif: '', rdv: [], link: '', maxPages: 70, cible: '', signs: 2000, chap: {} };
export const acad = () => ({ ...DEF, ...(M.settings().acad || {}) });
const saveAcad = patch => M.saveSettings({ acad: { ...acad(), ...patch } });
const depot = a => a.depot || (a.soutenance ? iso(addDays(parseIso(a.soutenance), -21)) : '');
const objectif = a => a.objectif || (depot(a) ? iso(addDays(parseIso(depot(a)), -14)) : '');

const CH_ST = [['ecrire', 'à écrire', 0], ['brouillon', 'brouillon', .4], ['redige', 'rédigé', .7], ['relu', 'relu', .9], ['final', 'final ✓', 1]];
const K_ST = [['offen', 'à faire'], ['arbeit', 'en cours'], ['fait', 'fait ✓']];
const R_ST = [['', '—'], ['lu', 'lu en original'], ['second', 'seconde main'], ['alire', 'à lire'], ['verifie', 'vérifié ✓']];
const NOT_BODY = /avant le 1er titre|annexe|bibliograph|référence|table des mati|liste des|lexique|résumé|abstract|remerciement|déclaration|sommaire/i;

const versions = () => db.all('version').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const lastV = () => versions()[0] || null;
const korr = () => db.all('korrektur');
const todos = () => db.all('atodo');
const refs = () => db.all('ref');

/* ---------- avancement ---------- */
const pc = x => x === null ? '—' : Math.round(x * 100) + ' %';
// avancement : texte écrit 50 % (pages du corps / longueur visée) · statuts des chapitres 30 % (pondérés par leur longueur)
// · corrections 15 % · to-do 5 %. les parties sans données sont ignorées.
export function progress() {
  const v = lastV(), a = acad();
  const chs = v ? v.chapters.filter(c => !NOT_BODY.test(c.title)) : [];
  const chars = chs.reduce((s, c) => s + c.chars, 0), target = (+a.cible || Math.max(1, a.maxPages - 10)) * a.signs;
  const wP = chs.length ? Math.min(1, chars / target) : null;
  const chP = chs.length ? chs.reduce((s, c) => s + c.chars * (CH_ST.find(x => x[0] === (a.chap[c.title] || 'brouillon'))?.[2] ?? .4), 0) / (chars || 1) : null;
  const K = korr(), kP = K.length ? K.filter(k => k.status === 'fait').length / K.length : null;
  const T = todos(), tP = T.length ? T.filter(t => t.done).length / T.length : null;
  const parts = [[wP, .5], [chP, .3], [kP, .15], [tP, .05]].filter(([p]) => p !== null);
  const w = parts.reduce((s, [, x]) => s + x, 0);
  return { total: w ? parts.reduce((s, [p, x]) => s + p * x, 0) / w : 0, wP, chP, kP, tP };
}

/* ---------- ligne d'eau à flotteurs ---------- */
// ligne d'eau : 20 flotteurs, un flotteur coloré = 5 % (violet, un sur trois rose comme une vraie ligne)
function pool(p) {
  const n = 20, on = Math.round(Math.min(1, p) * n);
  const f = [...Array(n)].map((_, i) => i < on
    ? `<circle cx="${20 + i * 24}" cy="40" r="9" fill="${i % 3 === 2 ? '#D98DAE' : '#9A86C9'}"/>`
    : `<circle cx="${20 + i * 24}" cy="40" r="9" fill="#fff" stroke="#D6CEE8" stroke-width="2"/>`).join('');
  return `<svg class="pool" viewBox="0 0 496 80" role="img" aria-label="${on} flotteurs sur ${n}">
    <rect x="2" y="18" width="492" height="44" rx="10" fill="#EEF3FB"/><line x1="8" x2="488" y1="40" y2="40" stroke="#C9C0DE" stroke-width="3"/>${f}
    ${p >= 1 ? '<text x="248" y="76" text-anchor="middle" font-size="11" fill="#7A66AC">ligne terminée ✿</text>' : ''}</svg>`;
}

/* ---------- lecture du .docx ---------- */
async function analyse(file) {
  const { CFB } = await import('../lib/xlsx.mjs');
  const z = CFB.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
  const get = p => { const f = CFB.find(z, p); return f ? new TextDecoder().decode(new Uint8Array(f.content)) : ''; };
  const doc = get('/word/document.xml'), sty = get('/word/styles.xml');
  if (!doc) throw new Error('pas un fichier word (.docx)');
  const styles = {};
  (sty.match(/<w:style\b[\s\S]*?<\/w:style>/g) || []).forEach(s => {
    const id = (s.match(/w:styleId="([^"]+)"/) || [])[1], name = (s.match(/<w:name w:val="([^"]+)"/) || [])[1] || '', ol = (s.match(/<w:outlineLvl w:val="(\d)"/) || [])[1];
    if (id) styles[id] = { name, ol: ol === undefined ? null : +ol };
  });
  const isH1 = p => {
    const ol = (p.match(/<w:outlineLvl w:val="(\d)"/) || [])[1]; if (ol !== undefined) return +ol === 0;
    const id = (p.match(/<w:pStyle w:val="([^"]+)"/) || [])[1]; if (!id) return false;
    const s = styles[id] || { name: id, ol: null };
    return s.ol === 0 || /(heading|titre|title)\D*1$/i.test(s.name) || /^(heading|titre)1$/i.test(id);
  };
  const chapters = []; let cur = { title: '(avant le 1er titre)', words: 0, chars: 0 }; chapters.push(cur);
  let body = '';
  (doc.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []).forEach(p => {
    const t = (p.match(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g) || []).map(x => x.replace(/<[^>]+>/g, '')).join('')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
    if (!t) return;
    if (isH1(p)) { cur = { title: t.slice(0, 90), words: 0, chars: 0 }; chapters.push(cur); return; }
    cur.words += t.split(/\s+/).length; cur.chars += t.length;
    if (!NOT_BODY.test(cur.title)) body += t + '\n';
  });
  const chs = chapters.filter(c => c.words || c.title !== '(avant le 1er titre)');
  return { date: todayIso(), file: file.name, chapters: chs, citations: citations(body) };
}
// citations auteur–année dans le texte : « Herzberg (1959) », « (Yin, 2018 ; Braun & Clarke, 2006) »
function citations(text) {
  const out = new Set(), A = "[A-ZÉÈÀ][A-Za-zÀ-ÿ'’\\-]+";
  const STOP = /^(enfin|ainsi|selon|pour|dans|comme|chez|par|si|en|le|la|les|de|des|cette|ce|cet|ces|or|mais|donc|aussi|alors|toutefois|cependant|également|puis|d'après|d’après)$/i;
  const add = (a, y) => { const first = a.split(/\s+(?:et|&|and)\s+|,/).map(x => x.replace(/ et al\.?$/, '').trim()).find(x => x && !STOP.test(x)); if (first) out.add(first.toLowerCase() + ' ' + y); };
  for (const m of text.matchAll(new RegExp(`(${A}(?:,\\s${A})*(?:\\s(?:et|&|and)\\s${A})?(?:\\set al\\.)?)\\s*\\((?:[^()]*?)?(\\d{4})[a-z]?`, 'g'))) add(m[1], m[2]);
  for (const m of text.matchAll(/\(([^()]{3,200}?\d{4}[a-z]?[^()]*)\)/g)) m[1].split(/;/).forEach(part => { const mm = part.match(new RegExp(`(${A}[^,]*?),?\\s*(\\d{4})`)); if (mm) add(mm[1], mm[2]); });
  return [...out].filter(c => !/^(page|figure|tableau|annexe|chapitre|section|loi|art)\b/.test(c)).sort();
}

/* ---------- import zotero (csl json, bibtex, ris) ---------- */
function parseRefs(text, name = '') {
  const out = [];
  const t = text.trim();
  if (t.startsWith('[') || t.startsWith('{')) {
    const arr = JSON.parse(t); (Array.isArray(arr) ? arr : arr.items || []).forEach(it => out.push({
      authors: (it.author || it.editor || []).map(a => a.family || a.literal || '').filter(Boolean).join(', '),
      year: String(it.issued?.['date-parts']?.[0]?.[0] || ''), title: it.title || '', type: it.type || '', doi: it.DOI || '' }));
  } else if (/^@\w+\s*\{/m.test(t)) {
    t.split(/\n(?=@)/).forEach(e => {
      const f = k => (e.match(new RegExp(`\\b${k}\\s*=\\s*[{"]([\\s\\S]*?)[}"]\\s*,?\\s*\\n`, 'i')) || [])[1]?.replace(/[{}]/g, '').trim() || '';
      if (!/^@/.test(e.trim())) return;
      out.push({ authors: f('author').split(/\s+and\s+/).map(a => a.split(',')[0].trim()).join(', '), year: (f('year') || f('date')).slice(0, 4), title: f('title'), type: (e.match(/^@(\w+)/) || [])[1] || '', doi: f('doi') });
    });
  } else if (/^TY\s+-/m.test(t)) {
    t.split(/^ER\s+-.*$/m).forEach(e => {
      const all = k => [...e.matchAll(new RegExp(`^${k}\\s+-\\s+(.*)$`, 'gm'))].map(m => m[1].trim());
      if (!all('TY').length) return;
      out.push({ authors: [...all('AU'), ...all('A1')].map(a => a.split(',')[0]).join(', '), year: (all('PY')[0] || all('Y1')[0] || all('DA')[0] || '').slice(0, 4), title: all('TI')[0] || all('T1')[0] || '', type: all('TY')[0], doi: all('DO')[0] || '' });
    });
  } else throw new Error('format non reconnu (export zotero en csl json, bibtex ou ris)');
  return out.filter(r => r.authors || r.title).map(r => ({ ...r, key: keyOf(r) }));
}
const keyOf = r => (String(r.authors).split(',')[0].trim().toLowerCase() || '?') + ' ' + (r.year || '?');

/* ---------- import du fil rouge (pdf ou texte collé) ---------- */
async function pdfText(file) {
  const pdfjs = await import('../lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;
  const d = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise; let out = '';
  for (let p = 1; p <= d.numPages; p++) { const c = await (await d.getPage(p)).getTextContent(); let y0 = null; c.items.forEach(it => { const y = Math.round(it.transform[5]); out += (y0 !== null && Math.abs(y - y0) > 2 ? '\n' : '') + it.str; y0 = y; }); out += '\n'; }
  return out;
}
function splitItems(text) {
  const lines = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && !/^page \d+ of \d+$/i.test(l));
  const items = []; let group = 'divers', cur = null;
  lines.forEach((l, i) => {
    const next = lines[i + 1] || '';
    const isHead = l.length < 60 && !/[.:;,)»]$/.test(l) && /^[A-ZÉÀ]/.test(l) && next.length > 40 && (!cur || /[.:)»?!]$/.test(cur.text));
    if (isHead) { group = l; cur = null; return; }
    const startsNew = !cur || /[.:)»?!]$/.test(cur.text) || /^\d+(\.\d+)+\s/.test(l);
    if (startsNew) { cur = { group, text: l }; items.push(cur); } else cur.text += ' ' + l;
  });
  return items.filter(it => it.text.length >= 30 && it.group !== 'divers').map(it => ({ ...it, chapter: (it.text.match(/\b(\d)\.\d/) || [])[1] || '' }));
}

/* ---------- vues ---------- */
const ui = { kFilter: 'ouvertes', rFilter: 'tout', rq: '' };
const days = d => d ? (daysTo(d) >= 0 ? `dans ${daysTo(d)} j.` : `il y a ${-daysTo(d)} j.`) : '';

function apercu() {
  const a = acad(), v = lastV(), p = progress();
  const body = v ? v.chapters.filter(c => !NOT_BODY.test(c.title)) : [];
  const pages = body.reduce((s, c) => s + c.chars, 0) / a.signs;
  const nextRdv = (a.rdv || []).filter(r => r.date && daysTo(r.date) >= 0).sort((x, y) => x.date.localeCompare(y.date))[0];
  const K = korr(), open = K.filter(k => k.status !== 'fait');
  const dates = [['objectif perso', objectif(a)], ['dépôt', depot(a)], ['soutenance', a.soutenance], nextRdv ? ['rdv · ' + nextRdv.label, nextRdv.date] : null].filter(Boolean);
  return `<h1 class="title">mémoire</h1><p class="subtitle">« analyse des dynamiques organisationnelles et de la qualité de service »</p>
    <div class="card" style="text-align:center">${pool(p.total)}<div class="stat">${Math.round(p.total * 100)} %</div>
      <div class="stat-label">texte écrit ${pc(p.wP)} · statut des chapitres ${pc(p.chP)} · corrections ${pc(p.kP)} · to-do ${pc(p.tP)}<br><small class="muted">poids : texte 50 · statuts 30 · corrections 15 · to-do 5</small></div></div>
    <div class="grid" style="margin-top:14px">${dates.map(([l, d]) => `<div class="card"><div class="stat num">${d ? fmt(d) : '—'}</div><div class="stat-label">${esc(l)} ${d ? '· ' + days(d) : ''}${d && daysTo(d) < 0 && l === 'objectif perso' ? ' <span class="warn">dépassé</span>' : ''}</div></div>`).join('')}</div>
    ${v ? `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">longueur <small>version du ${fmt(v.date)} · texte sans annexes ni bibliographie</small></h2>
      <div class="budget"><i style="width:${Math.min(100, pages / a.maxPages * 100)}%" class="${pages > a.maxPages ? 'over' : ''}"></i></div>
      <p><b class="num">${pages.toFixed(1)}</b> pages de ${a.signs} signes (espaces compris) · maximum ${a.maxPages} ${pages > a.maxPages ? `· <span class="warn">${(pages - a.maxPages).toFixed(1)} pages à couper</span>` : '· ✓ dans la limite'}</p>
      <table class="entries"><tr><th>chapitre</th><th>pages</th><th>mots</th><th>statut</th></tr>
      ${body.map(c => `<tr><td>${esc(c.title)}</td><td class="num">${(c.chars / a.signs).toFixed(1)}</td><td class="num">${c.words}</td>
        <td><select data-chst="${esc(c.title)}" aria-label="statut">${CH_ST.map(([k, l]) => `<option value="${k}" ${(a.chap[c.title] || 'brouillon') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('')}</table></div>`
      : `<p class="hint" style="margin-top:14px">dépose ton .docx dans « dernière version » pour voir les chapitres, la longueur et les citations.</p>`}
    <div class="grid-2" style="margin-top:14px"><div class="card"><h2 class="sec" style="margin-top:0">corrections ouvertes <small>${open.length}</small></h2>
      ${open.slice(0, 6).map(k => `<p class="hit">${esc(k.text.slice(0, 140))}</p>`).join('') || '<p class="muted">rien d\'ouvert ✿</p>'}</div>
      <div class="card"><h2 class="sec" style="margin-top:0">prochaines tâches</h2>${todos().filter(t => !t.done).sort((x, y) => (x.due || '9').localeCompare(y.due || '9')).slice(0, 6).map(t => `<p>${t.due ? `<span class="num muted">${fmt(t.due)}</span> ` : ''}${esc(t.title)}</p>`).join('') || '<p class="muted">aucune</p>'}</div></div>`;
}

function version() {
  const a = acad(), vs = versions();
  return `<h1 class="title">dernière version</h1><p class="subtitle">ton word reste la version maîtresse ; ici on garde l'analyse de chaque version</p>
    <div class="card"><div class="fgrid"><label class="wide">lien ou chemin vers ton fichier word<input type="text" value="${esc(a.link)}" data-acadlink placeholder="ex. onedrive, ou ~/documents/memoire_officiel.docx"></label></div>
      ${/^https?:/.test(a.link) ? `<p><a href="${esc(a.link)}" target="_blank" rel="noopener">ouvrir le fichier ↗</a></p>` : ''}
      <label class="btn primary file big" style="margin-top:10px">📄 déposer la nouvelle version (.docx)<input type="file" accept=".docx" data-change="docx" hidden></label>
      <p class="muted" style="font-size:.85rem">le texte n'est pas enregistré : seulement les titres, le nombre de mots / signes et la liste des citations.</p></div>
    ${vs.length ? `<h2 class="sec">historique</h2><div class="card" style="padding:6px 10px;overflow-x:auto"><table class="entries"><tr><th>date</th><th>fichier</th><th>pages (texte)</th><th>mots (total)</th><th>citations</th><th></th></tr>
      ${vs.map(v => { const b = v.chapters.filter(c => !NOT_BODY.test(c.title)); return `<tr><td class="num">${fmt(v.date)}</td><td>${esc(v.file)}</td><td class="num">${(b.reduce((s, c) => s + c.chars, 0) / a.signs).toFixed(1)}</td><td class="num">${v.chapters.reduce((s, c) => s + c.words, 0)}</td><td class="num">${v.citations.length}</td><td><button class="ico" data-act="delVersion" data-id="${v.id}" aria-label="supprimer">✕</button></td></tr>`; }).join('')}</table></div>` : ''}`;
}

function filrouge() {
  const K = korr(), f = ui.kFilter;
  const list = K.filter(k => f === 'toutes' || (f === 'faites' ? k.status === 'fait' : k.status !== 'fait'));
  const groups = [...new Set(list.map(k => k.group || 'divers'))];
  return `<h1 class="title">fil rouge</h1><p class="subtitle">${K.filter(k => k.status === 'fait').length}/${K.length} corrections faites</p>
    <div class="progress"><i style="width:${K.length ? K.filter(k => k.status === 'fait').length / K.length * 100 : 0}%"></i></div>
    <form class="card add" data-form="addKorr"><textarea name="text" rows="2" placeholder="nouvelle correction (ou colle plusieurs lignes : une correction par ligne) …" required></textarea>
      <div class="add-row"><input type="text" name="group" placeholder="groupe (ex. retours moulard)" list="kgroups"><datalist id="kgroups">${[...new Set(K.map(k => k.group))].map(g => `<option value="${esc(g)}">`).join('')}</datalist>
      <button class="btn primary">ajouter</button><label class="btn small file">importer le fil rouge (pdf / texte)<input type="file" accept=".pdf,.txt,.md" data-change="filrouge" hidden></label></div></form>
    <div class="filters">${['ouvertes', 'faites', 'toutes'].map(x => `<button class="${f === x ? 'on' : ''}" data-act="kFilter" data-f="${x}">${x}</button>`).join('')}</div>
    ${groups.map(g => `<div class="group"><div class="group-head"><span class="name">${esc(g)}</span><span class="muted num">${pad(list.filter(k => (k.group || 'divers') === g).length)}</span></div>
      ${list.filter(k => (k.group || 'divers') === g).map(k => `<div class="task ${k.status === 'fait' ? 'done' : ''}"><select data-kst="${k.id}" aria-label="statut">${K_ST.map(([s, l]) => `<option value="${s}" ${k.status === s ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${k.chapter ? `<span class="tag">ch. ${esc(k.chapter)}</span>` : ''}<span class="ttl">${esc(k.text)}</span><button class="ico" data-act="delKorr" data-id="${k.id}" aria-label="supprimer">✕</button></div>`).join('')}</div>`).join('') || '<p class="muted empty">aucune correction ici.</p>'}`;
}

function frise() {
  const a = acad(), start = todayIso(), end = a.soutenance || iso(addDays(new Date(), 45));
  const span = Math.max(1, (parseIso(end) - parseIso(start)) / 864e5);
  const pts = [['objectif perso', objectif(a), '#9A86C9'], ['dépôt', depot(a), '#D98DAE'], ['soutenance', a.soutenance, '#7A66AC'],
    ...(a.rdv || []).map(r => ['rdv · ' + r.label, r.date, '#9FD8D8']), ...todos().filter(t => t.due && !t.done).map(t => [t.title, t.due, '#E6C36A'])]
    .filter(p => p[1] && p[1] >= start && p[1] <= end).sort((x, y) => x[1].localeCompare(y[1]));
  const T = todos().sort((x, y) => x.done - y.done || (x.due || '9').localeCompare(y.due || '9'));
  return `<h1 class="title">frise & to-do</h1><p class="subtitle">d'aujourd'hui à la soutenance</p>
    <div class="card"><div class="frise">${pts.map((p, i) => { const x = Math.min(100, Math.max(0, (parseIso(p[1]) - parseIso(start)) / 864e5 / span * 100)); return `<div class="fr-pt${x > 55 ? ' r' : ''}" style="left:${x}%;--c:${p[2]};top:${(i % 4) * 30}px"><i></i><span>${fmt(p[1])} · ${esc(p[0])}</span></div>`; }).join('')}</div>
      <div class="fr-ends num"><span>aujourd'hui</span><span>${fmt(end)}</span></div></div>
    <form class="card" data-form="acadDates" style="margin-top:14px"><h2 class="sec" style="margin-top:0">dates</h2><div class="fgrid">
      <label>soutenance<input type="date" name="soutenance" value="${esc(a.soutenance)}"></label>
      <label>dépôt (vide = 21 j. avant)<input type="date" name="depot" value="${esc(a.depot)}" placeholder="${esc(depot(a))}"></label>
      <label>objectif perso (vide = 14 j. avant le dépôt)<input type="date" name="objectif" value="${esc(a.objectif)}"></label>
      <label>pages max<input type="number" name="maxPages" value="${a.maxPages}"></label>
      <label>longueur visée (pages)<input type="number" name="cible" value="${esc(a.cible)}" placeholder="${a.maxPages - 10}"></label></div>
      <h3 class="sub">rendez-vous</h3>${(a.rdv || []).map((r, i) => `<div class="ms-row"><input type="date" name="rd${i}" value="${esc(r.date)}"><input type="text" name="rl${i}" value="${esc(r.label)}"><button type="button" class="ico" data-act="rdvDel" data-i="${i}" aria-label="supprimer">✕</button></div>`).join('')}
      <button type="button" class="btn small" data-act="rdvAdd">+ rendez-vous</button>
      <div class="dlg-actions"><button class="btn primary">enregistrer</button></div></form>
    <h2 class="sec">to-do</h2>
    <form class="card add" data-form="addTodo"><div class="add-row"><input type="text" name="title" placeholder="nouvelle tâche …" required><input type="date" name="due"><button class="btn primary">ajouter</button></div></form>
    ${T.map(t => `<div class="task ${t.done ? 'done' : ''}" style="--gc:#9A86C9"><button class="check" data-act="todoCheck" data-id="${t.id}" aria-label="faite"></button><span class="ttl">${esc(t.title)}</span><span class="meta">${t.due ? fmt(t.due) : ''}</span><button class="ico" data-act="todoDel" data-id="${t.id}" aria-label="supprimer">✕</button></div>`).join('') || '<p class="muted">aucune tâche.</p>'}`;
}

function references() {
  const R = refs(), v = lastV(), cites = new Set(v?.citations || []), keys = new Set(R.map(r => r.key));
  const missing = [...cites].filter(c => !keys.has(c) && ![...keys].some(k => k.split(' ')[1] === c.split(' ')[1] && (k.startsWith(c.split(' ')[0]) || c.startsWith(k.split(' ')[0]))));
  const unused = R.filter(r => v && !cites.has(r.key));
  const q = ui.rq.toLowerCase();
  const list = R.filter(r => (ui.rFilter === 'tout' || (ui.rFilter === 'noncites' ? unused.includes(r) : (r.status || '') === ui.rFilter)) && (!q || (r.authors + ' ' + r.title + ' ' + r.year).toLowerCase().includes(q)))
    .sort((x, y) => x.key.localeCompare(y.key));
  return `<h1 class="title">références</h1><p class="subtitle">${R.length} références · style apa 7</p>
    <div class="card"><label class="btn primary file">importer un export zotero (csl json, bibtex, ris)<input type="file" accept=".json,.bib,.ris,.txt" data-change="zotero" hidden></label>
      <p class="muted" style="font-size:.85rem">zotero : clic droit sur la collection « bibliographie mémoire » → exporter la collection → format csl json (ou bibtex / ris). les doublons sont ignorés.</p></div>
    ${v ? `<div class="grid-2" style="margin-top:14px"><div class="card"><h2 class="sec" style="margin-top:0">cité dans le texte, absent de la liste <small>${missing.length}</small></h2>
        ${missing.map(c => `<span class="chip warn-chip">${esc(c)}</span>`).join(' ') || '<p class="muted">tout est couvert ✿</p>'}</div>
      <div class="card"><h2 class="sec" style="margin-top:0">dans la liste, pas trouvé dans le texte <small>${unused.length}</small></h2>${unused.slice(0, 40).map(r => `<span class="chip">${esc(r.key)}</span>`).join(' ') || '<p class="muted">—</p>'}</div></div>
      <p class="muted" style="font-size:.8rem">comparaison avec la version du ${fmt(v.date)}. la détection des citations est automatique : vérifie avant de supprimer quoi que ce soit.</p>` : '<p class="hint" style="margin-top:14px">dépose ton .docx dans « dernière version » pour comparer avec les citations du texte.</p>'}
    <div class="toolbar" style="margin-top:12px"><input type="search" data-input="refSearch" value="${esc(ui.rq)}" placeholder="chercher un auteur, un titre …" aria-label="chercher"></div>
    <div class="filters">${[['tout', 'tout'], ['alire', 'à lire'], ['lu', 'lu'], ['second', 'seconde main'], ['verifie', 'vérifié'], ['noncites', 'non cités']].map(([k, l]) => `<button class="${ui.rFilter === k ? 'on' : ''}" data-act="rFilter" data-f="${k}">${l}</button>`).join('')}</div>
    <div class="card" style="padding:6px 10px;overflow-x:auto"><table class="entries"><tr><th>auteur·s</th><th>année</th><th>titre</th><th>statut</th><th></th></tr>
      ${list.map(r => `<tr><td>${esc(r.authors)}</td><td class="num">${esc(r.year)}</td><td class="ref-title">${esc(r.title)}${r.doi ? ` <a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">doi</a>` : ''}</td>
        <td><select data-rst="${r.id}" aria-label="statut">${R_ST.map(([k, l]) => `<option value="${k}" ${(r.status || '') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td><button class="ico" data-act="refDel" data-id="${r.id}" aria-label="supprimer">✕</button></td></tr>`).join('')}</table></div>`;
}

const page = render => ({ render, actions, forms, inputs, files });
/* ---------- sessions de travail avec claude : prompt → bloc json → import ---------- */
const nrm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function sessionPrompt() {
  const v = lastV(), a = acad(), chs = v ? v.chapters.filter(c => !NOT_BODY.test(c.title)).map(c => `- ${c.title} (${a.chap[c.title] || 'brouillon'})`) : [];
  const K = korr().filter(k => k.status !== 'fait').slice(0, 60).map(k => '- ' + k.text.slice(0, 90).replace(/\s+/g, ' '));
  const T = todos().filter(t => !t.done).map(t => '- ' + t.title);
  return `fin de session mémoire. pour mettre à jour mon outil, réponds uniquement par un bloc json (rien d'autre), avec seulement ce qui a changé pendant cette conversation :
{"centrale":"session-memoire","date":"AAAA-MM-JJ","resume":"2 à 4 phrases","chapitres":[{"titre":"titre exact de ma liste","statut":"ecrire|brouillon|redige|relu|final"}],"corrections_faites":["début exact de la correction"],"corrections_ajout":["nouvelle correction à faire"],"todo_ajout":[{"titre":"…","echeance":"AAAA-MM-JJ ou null"}],"todo_fait":["titre exact"],"prochaines_etapes":["…"]}
mes chapitres :
${chs.join('\n') || '- (aucun)'}
corrections ouvertes :
${K.join('\n') || '- (aucune)'}
to-do ouvertes :
${T.join('\n') || '- (aucune)'}`;
}
function applySession(raw) {
  const m = raw.match(/\{[\s\S]*\}/); if (!m) throw new Error('aucun bloc json trouvé');
  const j = JSON.parse(m[0]); if (j.centrale !== 'session-memoire') throw new Error('ce n’est pas un bloc « session-memoire »');
  const a = acad(), v = lastV(), titles = v ? v.chapters.map(c => c.title) : Object.keys(a.chap), chap = { ...a.chap }, log = [];
  (j.chapitres || []).forEach(c => { const t = titles.find(x => nrm(x) === nrm(c.titre)) || titles.find(x => nrm(x).includes(nrm(c.titre)) || nrm(c.titre).includes(nrm(x)));
    if (t && CH_ST.some(s => s[0] === c.statut)) { chap[t] = c.statut; log.push(`chapitre « ${t} » → ${c.statut}`); } });
  saveAcad({ chap });
  const K = korr(); let kf = 0;
  (j.corrections_faites || []).forEach(c => { const n = nrm(c).slice(0, 60); const k = n && K.find(x => x.status !== 'fait' && (nrm(x.text).startsWith(n) || nrm(x.text).includes(n) || n.includes(nrm(x.text).slice(0, 40))));
    if (k) { db.put('korrektur', { ...k, status: 'fait' }); k.status = 'fait'; kf++; } });
  (j.corrections_ajout || []).forEach(t => t && db.put('korrektur', { text: t, group: 'sessions', chapter: '', status: 'offen', created: todayIso() }));
  (j.todo_ajout || []).forEach(t => t?.titre && db.put('atodo', { title: t.titre, due: /^\d{4}-\d\d-\d\d$/.test(t.echeance || '') ? t.echeance : null, done: false }));
  let tf = 0; (j.todo_fait || []).forEach(t => { const x = todos().find(y => !y.done && nrm(y.title) === nrm(t)) || todos().find(y => !y.done && nrm(y.title).includes(nrm(t))); if (x) { db.put('atodo', { ...x, done: true }); tf++; } });
  db.put('asession', { date: /^\d{4}-\d\d-\d\d$/.test(j.date || '') ? j.date : todayIso(), resume: j.resume || '', next: j.prochaines_etapes || [],
    changes: [...log, kf && `${kf} correction(s) faite(s)`, (j.corrections_ajout || []).length && `${j.corrections_ajout.length} correction(s) ajoutée(s)`, (j.todo_ajout || []).length && `${j.todo_ajout.length} to-do ajoutée(s)`, tf && `${tf} to-do faite(s)`].filter(Boolean) });
  return log.length + kf + tf + (j.todo_ajout || []).length + (j.corrections_ajout || []).length;
}
function sessionCard() {
  const S = db.all('asession').sort((x, y) => y.date.localeCompare(x.date));
  return `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">sessions avec claude <small>${S.length}</small></h2>
    <p class="muted" style="font-size:.85rem">1. à la fin d'une session, copie le prompt et colle-le à claude · 2. colle sa réponse ici · 3. tout se met à jour.</p>
    <div class="add-row"><button class="btn" data-act="copyPrompt">copier le prompt</button></div>
    <form data-form="session" style="margin-top:8px"><textarea name="raw" rows="3" placeholder="colle ici la réponse de claude (le bloc json)" aria-label="réponse de claude" style="width:100%"></textarea>
      <div class="dlg-actions"><button class="btn primary">mettre à jour</button></div></form>
    ${S.slice(0, 4).map(x => `<div class="sess"><b class="num">${fmt(x.date)}</b> ${esc(x.resume)}${x.changes?.length ? `<br><small class="muted">${esc(x.changes.join(' · '))}</small>` : ''}${x.next?.length ? `<br><small>prochaines étapes : ${esc(x.next.join(' · '))}</small>` : ''}</div>`).join('')}</div>`;
}

const actions = {
  async copyPrompt() { const t = sessionPrompt(); try { await navigator.clipboard.writeText(t); toast('prompt copié ✿'); } catch (e) { prompt('copie ce texte :', t); } },
  kFilter(el, ctx) { ui.kFilter = el.dataset.f; ctx.render(); },
  delKorr(el, ctx) { db.del(el.dataset.id); ctx.render(); },
  delVersion(el, ctx) { if (confirm('supprimer cette analyse ?')) { db.del(el.dataset.id); ctx.render(); } },
  todoCheck(el, ctx) { const t = db.get(el.dataset.id); db.put('atodo', { ...t, done: !t.done }); ctx.render(); },
  todoDel(el, ctx) { db.del(el.dataset.id); ctx.render(); },
  rdvAdd(el, ctx) { saveDates(el.form); saveAcad({ rdv: [...acad().rdv, { date: '', label: 'jérémy moulard' }] }); ctx.render(); },
  rdvDel(el, ctx) { saveDates(el.form); const r = [...acad().rdv]; r.splice(+el.dataset.i, 1); saveAcad({ rdv: r }); ctx.render(); },
  rFilter(el, ctx) { ui.rFilter = el.dataset.f; ctx.render(); },
  refDel(el, ctx) { db.del(el.dataset.id); ctx.render(); },
};
function saveDates(form) {
  const v = Object.fromEntries(new FormData(form));
  const rdv = acad().rdv.map((r, i) => ({ date: v['rd' + i] || '', label: (v['rl' + i] || '').trim() }));
  saveAcad({ soutenance: v.soutenance, depot: v.depot, objectif: v.objectif, maxPages: +v.maxPages || 70, cible: v.cible || '', rdv });
}
const forms = {
  session(form, ctx) { try { const n = applySession(form.raw.value); toast(`${n} changement(s) appliqué(s)`); ctx.render(); } catch (e) { toast('import impossible : ' + e.message); } },
  acadDates(form, ctx) { saveDates(form); toast('enregistré'); ctx.render(); },
  addKorr(form, ctx) {
    const g = form.group.value.trim() || 'divers';
    form.text.value.split('\n').map(l => l.trim()).filter(Boolean).forEach(text => db.put('korrektur', { text, group: g, chapter: (text.match(/\b(\d)\.\d/) || [])[1] || '', status: 'offen', created: todayIso() }));
    ctx.render();
  },
  addTodo(form, ctx) { const t = form.title.value.trim(); if (!t) return; db.put('atodo', { title: t, due: form.due.value || null, done: false }); ctx.render(); },
};
const inputs = { refSearch(el, ctx) { ui.rq = el.value; ctx.render(); const s = $('[data-input=refSearch]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); } };
const files = {
  async docx(file, ctx) {
    try { toast('lecture du word …'); const r = await analyse(file); db.put('version', r); toast(`${r.chapters.length} chapitres · ${r.citations.length} citations trouvées`); ctx.render(); }
    catch (e) { toast('lecture impossible : ' + e.message); }
  },
  async filrouge(file, ctx) {
    try {
      const text = /\.pdf$/i.test(file.name) ? await pdfText(file) : await file.text();
      const items = splitItems(text), have = new Set(korr().map(k => k.text.slice(0, 80)));
      let n = 0; items.forEach(it => { if (!have.has(it.text.slice(0, 80))) { db.put('korrektur', { ...it, status: 'offen', created: todayIso() }); n++; } });
      toast(`${n} corrections importées — supprime celles qui ne servent plus`); ctx.render();
    } catch (e) { toast('import impossible : ' + e.message); }
  },
  async zotero(file, ctx) {
    try {
      const items = parseRefs(await file.text(), file.name), have = new Set(refs().map(r => r.key + '|' + r.title.slice(0, 40).toLowerCase()));
      let n = 0; items.forEach(r => { const k = r.key + '|' + r.title.slice(0, 40).toLowerCase(); if (!have.has(k)) { db.put('ref', { ...r, status: '' }); have.add(k); n++; } });
      toast(`${n} références importées`); ctx.render();
    } catch (e) { toast(e.message); }
  },
};

export const apercuPage = page(() => apercu() + sessionCard());
export const versionPage = page(version);
export const filrougePage = page(filrouge);
export const frisePage = page(frise);
export const refsPage = page(references);

document.addEventListener('change', e => {
  const t = e.target, d = t.dataset || {};
  if (d.chst !== undefined) { const a = acad(); saveAcad({ chap: { ...a.chap, [d.chst]: t.value } }); document.dispatchEvent(new CustomEvent('centrale:render')); }
  if (d.kst) { const k = db.get(d.kst); db.put('korrektur', { ...k, status: t.value }); }
  if (d.rst) { const r = db.get(d.rst); db.put('ref', { ...r, status: t.value }); }
  if (t.matches?.('[data-acadlink]')) saveAcad({ link: t.value.trim() });
});
