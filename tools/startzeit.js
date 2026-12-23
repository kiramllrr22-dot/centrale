// heures de départ : compare le site de l'organisateur, emm et la colonne « Startzeit » du fichier des dossards.
// 1re partie : lecture et comparaison (fonctions seules) · 2e partie : l'onglet de tools/stnr.html.
// règle : une heure pas lue avec certitude reste vide et marquée ⚠ ; ✓ seulement après le contrôle de kira.

// ---------- LECTURE ----------
const hdNorm = t => String(t || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const hdKey = t => hdNorm(t).replace(/[^a-z0-9]/g, '');
const hdLetters = t => (String(t).match(/[a-zà-ü]/gi) || []).length;
const p2 = n => String(n).padStart(2, '0');

// toutes les heures d'un texte : « 10:00:00 », « 10.00 Uhr », « 10h30 », « 9 Uhr » ; pas les dates, prix, distances
function hdTimes(s) {
  const out = [], re = /(\d{1,2})\s?([:.h])\s?(\d{2})(?:[:.](\d{2}))?(?!\d)(\s*(?:uhr|h)\b)?/gi;
  let m;
  while ((m = re.exec(s))) {
    const before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
    if (/[\d][.:,\-/]?$|[.,:]$/.test(before.slice(-2)) || /^[.:]\d/.test(after)) continue;
    if (+m[1] > 23 || +m[3] > 59 || +(m[4] || 0) > 59) continue;
    if (m[2] === '.' && !m[5] && (/^\s*(km|m\b|chf|fr\b|eur|€|\.-|\.(?!\s*$))/i.test(after) || /(fr\.?|chf|eur|€)\s*$/i.test(before))) continue;
    out.push({ t: `${p2(m[1])}:${m[3]}:${m[4] || '00'}`, i: m.index, len: m[0].length, w: m[5] ? 3 : m[2] === '.' ? 1 : 2 });
  }
  for (const m of s.matchAll(/(?<![\d.:,])(\d{1,2})\s*uhr\b/gi)) if (+m[1] < 24 && !out.some(o => m.index >= o.i && m.index < o.i + o.len)) out.push({ t: `${p2(m[1])}:00:00`, i: m.index, len: m[0].length, w: 3 });
  return out.sort((a, b) => a.i - b.i);
}
// une heure tapée ou venant d'excel (« 10:00 », « 10.00 », « 1000 », fraction de jour) → « 10:00:00 » ou ''
function hdParse(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^0[.,]\d{3,}$/.test(s)) { const n = Math.round(parseFloat(s.replace(',', '.')) * 86400); return `${p2(Math.floor(n / 3600))}:${p2(Math.floor(n / 60) % 60)}:${p2(n % 60)}`; }
  const pm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (pm) return `${p2(+pm[1] % 12 + (/pm/i.test(pm[4]) ? 12 : 0))}:${pm[2]}:${pm[3] || '00'}`;
  const c = s.match(/^(\d{1,2})(\d{2})$/);
  if (c && +c[1] < 24 && +c[2] < 60) return `${p2(c[1])}:${c[2]}:00`;
  const l = hdTimes(s);
  return l.length === 1 ? l[0].t : '';
}
const hdShow = t => t ? t.replace(/:00$/, '') : '';

// lignes : [{ cells: [{ t, x0, x1 }], y0, y1 }] (positions entre 0 et 1 ; absentes pour un texte collé)
function hdTextLines(text) {
  return text.split(/\r?\n/).filter(l => l.trim()).map(l => ({ cols: l.split('\t').length, cells: l.split(/\t+| {2,}/).map(t => ({ t: t.trim() })).filter(c => c.t) })).filter(l => l.cells.length);
}
function hdOcrLines(lines, w, h) {
  return lines.map(l => {
    const ws = l.words.filter(x => x.text.trim()), cells = [];
    if (!ws.length) return null;
    const hs = ws.map(x => x.bbox.y1 - x.bbox.y0).sort((a, b) => a - b), gap = hs[hs.length >> 1] * 1.3;
    ws.forEach((x, i) => {
      const c = cells[cells.length - 1];
      if (c && x.bbox.x0 - ws[i - 1].bbox.x1 < gap) { c.t += ' ' + x.text; c.x1 = x.bbox.x1 / w; c.conf = Math.min(c.conf, /\d/.test(x.text) ? x.confidence : 100); }
      else cells.push({ t: x.text, x0: x.bbox.x0 / w, x1: x.bbox.x1 / w, conf: /\d/.test(x.text) ? x.confidence : 100 });
    });
    return { cells, y0: l.bbox.y0 / h, y1: l.bbox.y1 / h };
  }).filter(Boolean).sort((a, b) => a.y0 - b.y0);
}
const hdLineText = l => l.cells.map(c => c.t).join('  ');
const HD_TIMECOL = /^(startzeit(en)?|start|starts|uhrzeit|zeit|heures? (de |du )?d[ée]part|d[ée]part|heure|horaire|start ?time|partenza|ora)\b\*?:?$/i;
const HD_HEAD = /^(#|date|datum|heure de d[ée]part|startzeit|startdatum|crit[èeé]res?|kriterien|participants|teilnehmer\w*|anzahl)\W*$/i;
const HD_EXT = /(configurations?\s+[ée]tendues?|erweiterte\s+konfiguration\w*)/i;
const HD_DATE = /(\d{1,2})[.,]?\s?(\d{2})[.,]?\s?(20\d{2})/;
const hdPos = (l, a, b) => ({ y0: a ? Math.min(a.y0, l.y0) : l.y0, y1: l.y1, x1: b });

// site de l'organisateur : une ligne de tableau = une catégorie
function hdReadOrg(lines) {
  const rows = []; let col = null, inTable = false, prev = null;
  const timed = lines.map(l => hdTimes(hdLineText(l)).length > 0), many = timed.filter(Boolean).length >= 3, last = timed.lastIndexOf(true), first = timed.indexOf(true);
  lines.forEach((l, n) => {
    const head = l.cells.find(c => HD_TIMECOL.test(c.t));
    if (head && !timed[n]) { col = head; inTable = true; prev = null; return; }
    let found = l.cells.flatMap((c, ci) => hdTimes(c.t).map(t => ({ ...t, c, ci })));
    const all = found;
    if (found.length > 1 && col && col.x0 !== undefined) {
      const near = found.filter(f => f.c.x0 < col.x1 + .03 && f.c.x1 > col.x0 - .03);
      if (near.length) found = near;
    }
    if (found.length > 1) { const best = Math.max(...found.map(f => f.w)); found = found.filter(f => f.w === best); }
    // nom : première case avec du texte, sans l'heure ; sinon la ligne d'avant
    const names = l.cells.map((c, ci) => {
      let t = c.t; hdTimes(t).reverse().forEach(x => { t = t.slice(0, x.i) + '  ' + t.slice(x.i + x.len); });
      if (l.cells.length === 1) t = t.replace(/\b(19|20)\d\d\b.*$/, '').replace(/\b(fr|chf)\b.*$/i, '');
      return t.replace(/\b(startzeit|start|uhr|ab|um|d[ée]part)\b:?/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s|:–—-]+|[\s|:–—-]+$/g, '');
    }).filter(t => hdLetters(t) >= 2 || /^[a-z]{0,2}\d{1,2}\s?[a-z]?$/i.test(t) && hdLetters(t));
    const name = names[0] || '';
    if (!found.length) {
      const lost = (l.cells.length > 1 || l.cols > 2) && name && (inTable && (l.cells.length > 2 || l.cols > 2) || many && n > first && n < last);
      if (lost) rows.push({ name, time: '', hint: [], why: 'heure pas reconnue', ...hdPos(l, null, 1) });
      prev = name ? { name, l } : prev; return;
    }
    const uniq = [...new Set(found.map(f => f.t))], one = uniq.length === 1, f = found[0], sure = f.c.conf === undefined || f.c.conf >= 60;
    const nm = name || (prev ? prev.name : '');
    rows.push({ name: nm, time: one && sure ? uniq[0] : '', hint: one && sure ? [] : uniq, why: !one ? 'plusieurs heures sur la ligne' : !sure ? 'lecture pas sûre' : !nm ? 'nom pas lu' : '', ...hdPos(l, name ? null : prev && prev.l, Math.max(...all.map(x => x.c.x1 || 1))) });
  });
  return rows;
}

// emm (heures de départ) : un titre par épreuve, puis une ligne par départ (critères si configuration étendue)
function hdReadEmm(lines) {
  // texte copié avec une case par ligne : on recolle les cases d'un même départ
  const L = []; lines.forEach(l => {
    const t = hdLineText(l), p = L[L.length - 1];
    if (p && p.open && l.y0 === undefined && (/^(-\/-|\d+)$/.test(t) || /=/.test(t) || hdTimes(t).length && t.length < 10)) { p.cells.push(...l.cells); return; }
    L.push({ ...l, cells: [...l.cells], open: l.y0 === undefined && HD_DATE.test(t) && t.length < 12 });
  });
  const rows = []; let sec = null, cand = null, ext = false, count = 0;
  const open = () => { sec = cand; cand = null; ext = false; count = 0; };
  L.forEach(l => {
    const text = hdLineText(l), dm = text.match(HD_DATE), rest = dm ? text.slice(0, dm.index) + ' ' + text.slice(dm.index + dm[0].length) : text;
    const times = hdTimes(rest).filter(t => t.w > 1), crit = l.cells.find(c => /=|["“”„]/.test(c.t));
    if (!dm && !times.length) {
      const heads = l.cells.filter(c => HD_HEAD.test(c.t));
      if (heads.length) { if (/^(#|date|datum)/i.test(heads[0].t)) open(); if (heads.some(c => /crit|krit/i.test(c.t))) ext = true; return; }
      const t = l.cells[0].t.replace(HD_EXT, '').trim();
      if (hdLetters(t) >= 3) cand = { t, l };
      return;
    }
    if (cand) open(); // en-tête du tableau pas lu
    if (!times.length && !crit && count && /-\s?\/\s?-/.test(rest)) return; // dernière ligne vide d'une configuration étendue
    let code = '';
    if (crit) {
      const q = [...crit.t.matchAll(/=\s*["“”„'‘’*]*\s*([^"“”„'‘’*®=]+)/g)].map(m => m[1].replace(/\s+(and|or|und|oder|et|ou)\s.*$/i, '').trim()).filter(Boolean);
      code = q.join(' + ') || crit.t;
    }
    count++;
    const base = sec ? sec.t : '', uniq = [...new Set(times.map(t => t.t))], cell = times.length && l.cells.find(c => hdTimes(c.t).some(t => t.t === uniq[0]));
    const sure = !cell || cell.conf === undefined || cell.conf >= 60, one = uniq.length === 1;
    const near = sec && sec.l.y0 !== undefined && l.y0 - sec.l.y1 < .2 && count === 1 ? sec.l : null;
    rows.push({ sec: base, code, name: [base, code || (ext && count > 1 ? 'départ ' + count : '')].filter(Boolean).join(' · '), date: dm ? `${dm[1].padStart(2, '0')}.${dm[2]}.${dm[3]}` : '',
      time: one && sure ? uniq[0] : '', hint: one && sure ? [] : uniq,
      why: !uniq.length ? 'pas d\'heure lue' : !one ? 'plusieurs heures sur la ligne' : !sure ? 'lecture pas sûre' : !base && !code ? 'nom pas lu' : ext && !crit ? 'critère pas lu' : '',
      ...hdPos(l, near, Math.max(...l.cells.filter(c => c === cell || c === crit).map(c => c.x1 || 1), .3)) });
  });
  return rows;
}

// deux lectures de la même capture (deux tailles) : une heure est gardée seulement si les deux sont d'accord
function hdAgree(a, b) {
  const used = new Set(), near = r => b.find(x => !used.has(x) && Math.abs((x.y0 + x.y1) / 2 - (r.y0 + r.y1) / 2) < Math.max(.006, (Math.min(r.y1 - r.y0, x.y1 - x.y0)) * .6));
  const out = a.map(r => {
    const o = near(r); if (o) used.add(o);
    if (o && o.time && o.time === r.time) return { ...r, name: r.name || o.name };
    const hint = [...new Set([r.time, ...r.hint, ...(o ? [o.time, ...o.hint] : [])].filter(Boolean))];
    return { ...r, time: '', hint, why: r.why || (hint.length > 1 ? 'deux lectures différentes' : hint.length ? 'lecture pas sûre' : 'heure pas reconnue') };
  });
  b.filter(x => !used.has(x)).forEach(x => out.push({ ...x, time: '', hint: [x.time, ...x.hint].filter(Boolean), why: x.why || 'lecture pas sûre' }));
  return out.sort((x, y) => x.y0 - y.y0);
}

// ajoute les lignes d'une nouvelle capture ; les lignes déjà vues dans une autre capture ne sont pas doublées
function hdMerge(rows, add) {
  const old = rows.slice();
  add.forEach(r => {
    const same = old.find(o => (o.date || '') === (r.date || '') && hdKey(r.name) && (hdKey(o.name) === hdKey(r.name) || r.code && o.code && hdKey(r.code) === hdKey(o.code) && (!r.sec || !o.sec)));
    if (!same) { rows.push(r); return; }
    if (!r.time) return;
    if (!same.time) { same.time = r.time; same.why = ''; same.hint = []; return; }
    if (same.time !== r.time) { same.why = 'autre heure sur une autre capture'; r.why = same.why; rows.push(r); }
  });
  return rows;
}

// ---------- PAIRES ----------
const HD_F = /^(f|w|damen|frauen|dames|femmes|madchen|filles?|girls|women|ladies|juniorinnen|schulerinnen|weiblich)$/, HD_M = /^(m|h|herren|manner|hommes|messieurs|knaben|jungen|buben|garcons?|boys|men|mannlich)$/;
const HD_ROM = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' }, HD_STOP = /^(und|et|and|der|die|das|de|la|le|les|kat|kategorie|categorie|lauf|km|uhr|start|depart)$/;
function hdTokens(s) {
  const r = { w: [], n: [], d: [], u: [], g: [], x: [] };
  let t = hdNorm(s).replace(/(\d+(?:[.,]\d+)?)\s?km\b/g, (_, k) => { r.d.push(k.replace(',', '.').replace(/\.0+$/, '')); return ' '; }).replace(/\b\d{3,}\s?m\b/g, ' ').replace(/\bu\s?-?(\d{1,2})/g, (_, k) => { r.u.push(k); return ' '; });
  (t.match(/[a-z]+|\d+/g) || []).forEach(x => {
    if (/^\d/.test(x)) r.n.push(String(+x)); else if (HD_ROM[x]) r.n.push(HD_ROM[x]);
    else if (HD_F.test(x)) { r.g.push('F'); if (x === 'schulerinnen') r.w.push('schuler'); } else if (HD_M.test(x)) r.g.push('M');
    else if (!HD_STOP.test(x)) (x.length > 1 ? r.w : r.x).push(x);
  });
  return r;
}
function hdLike(a, b) {
  if (a === b) return true;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  if (s.length >= 3 && l.startsWith(s)) return true;
  if (s.length < 5 || l.length - s.length > 1) return false;
  let i = 0; while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i + (s.length === l.length ? 1 : 0)) === l.slice(i + 1);
}
// ressemblance entre deux noms (0 = rien de sûr) ; ne regarde jamais l'heure, sinon la comparaison se validerait toute seule
function hdScore(a, b) {
  const A = hdTokens(a), B = hdTokens(b), flat = T => JSON.stringify(['w', 'n', 'd', 'u', 'g', 'x'].map(k => [...new Set(T[k])].sort()));
  if (flat(A) === flat(B) && flat(A) !== flat(hdTokens(''))) return 50;
  const words = A.w.filter(x => B.w.some(y => hdLike(x, y))).length;
  let s = words * 3;
  const cmp = (k, plus, minus) => { if (!A[k].length || !B[k].length) return 0; return A[k].some(x => B[k].includes(x)) ? plus : -minus; };
  const u = cmp('u', 4, 8), d = cmp('d', 3, 6);
  s += u + d + cmp('n', 2, 4) + cmp('g', 2, 8) + cmp('x', 1, 1);
  if (B.g.length && !A.g.length) s -= 1;
  return words || u > 0 || d > 0 ? s : 0;
}
function hdBest(name, targets) {
  const l = targets.map(t => ({ t, s: hdScore(name, t.name) })).sort((a, b) => b.s - a.s);
  return l.length && l[0].s >= 3 && (!l[1] || l[1].s < l[0].s) ? l[0].t.id : null;
}
// propose un départ emm pour chaque ligne ; « elim » = seul départ restant (à vérifier de près)
function hdPropose(items, emm, links, via) {
  items.forEach(o => { if (!(links[o.id] && (links[o.id].by === 'toi' || emm.some(e => e.id === links[o.id].to)))) delete links[o.id]; });
  items.forEach(o => { if (links[o.id]) return; const to = hdBest(o.name, emm) || (via && via(o)); if (to) links[o.id] = { to, by: 'nom' }; });
  const free = emm.filter(e => !Object.entries(links).some(([k, v]) => v.to === e.id && items.some(i => i.id === k))), open = items.filter(o => !links[o.id]);
  if (free.length === 1) open.forEach(o => { links[o.id] = { to: free[0].id, by: 'elim' }; });
  return links;
}

// ---------- COMPARAISON ----------
// une ligne par départ emm ; checked = lecture des deux côtés + paires contrôlées par kira
function hdCompare({ org, emm, xl, links, checked, hasXl }) {
  const out = [], to = o => links[o.id] && links[o.id].to;
  emm.forEach(e => {
    const os = org.filter(o => to(o) === e.id), xs = xl.filter(x => to(x) === e.id), bad = [], warn = [];
    if (!e.time) warn.push('heure emm manquante');
    if (!os.length) warn.push('pas sur le site de l\'organisateur');
    os.forEach(o => { if (!o.time) warn.push(`site : heure manquante pour ${o.name}`); else if (e.time && o.time !== e.time) bad.push(`site : ${o.name} à ${hdShow(o.time)}`); });
    xs.forEach(x => { if (!x.time) warn.push(`dossards : ${x.n} × ${x.name} sans heure`); else if (e.time && x.time !== e.time) bad.push(`dossards : ${x.n} × ${x.name} à ${hdShow(x.time)}`); });
    out.push({ e, os, xs, bad, warn, st: bad.length ? 'bad' : warn.length ? 'warn' : checked ? 'ok' : 'wait', noBib: hasXl && !xs.length });
  });
  org.filter(o => !emm.some(e => e.id === to(o))).forEach(o => out.push({ os: [o], xs: [], bad: [], warn: ['sur le site, mais sans départ emm'], st: 'warn' }));
  xl.filter(x => !emm.some(e => e.id === to(x))).forEach(x => out.push({ os: [], xs: [x], bad: [], warn: ['dans le fichier des dossards, mais sans départ emm'], st: 'warn' }));
  const rank = { bad: 0, warn: 1, wait: 2, ok: 3 };
  return out.map((r, i) => [r, i]).sort((a, b) => rank[a[0].st] - rank[b[0].st] || a[1] - b[1]).map(x => x[0]);
}
// fichier des dossards : seulement des totaux par catégorie et heure ; les dossards vides (réserve) sont comptés à part
function hdBibGroups(rows, cat, timeCol) {
  const g = new Map(); let leer = 0;
  rows.forEach(r => {
    const raw = String(r[timeCol] ?? '').trim(), t = hdParse(raw), name = String(r[cat] ?? '').trim();
    const ok = Object.keys(r).find(k => /^data\s*ok$/i.test(k));
    if (!raw && (ok && /leer|empty|vide/i.test(r[ok]) || !name)) { leer++; return; }
    const id = 'x|' + name + '|' + t, o = g.get(id) || { id, name: name || '(sans catégorie)', time: t, n: 0 };
    o.n++; g.set(id, o);
  });
  return { groups: [...g.values()], leer };
}
if (typeof module !== 'undefined') module.exports = { hdTimes, hdParse, hdTextLines, hdOcrLines, hdReadOrg, hdReadEmm, hdAgree, hdMerge, hdScore, hdPropose, hdCompare, hdBibGroups, hdShow };

// ---------- L'ONGLET ----------
const HD = { org: { imgs: [], rows: [], ok: false }, emm: { imgs: [], rows: [], ok: false }, links: {}, pairs: false, cat: '', side: 'org', busy: {}, msg: {} };
const HD_SIDE = { org: 'organisateur', emm: 'emm' };
const hdId = () => 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hdImgs = {}; // images décodées, pour les petits extraits

function hdSnapshot() { const s = k => ({ imgs: HD[k].imgs, rows: HD[k].rows, ok: HD[k].ok }); return JSON.parse(JSON.stringify({ org: s('org'), emm: s('emm'), links: HD.links, pairs: HD.pairs, cat: HD.cat })); }
function hdRestore(s) { if (s) { Object.assign(HD.org, s.org); Object.assign(HD.emm, s.emm); HD.links = s.links || {}; HD.pairs = !!s.pairs; HD.cat = s.cat || ''; hdRender(); } }

async function hdLoadImg(url) { const i = new Image(); i.src = url; await i.decode(); return i; }
// efface les traits des tableaux (le module de lecture ne lit rien entre des traits foncés) : chaque point d'un trait long prend la couleur d'à côté
function hdNoLines(img) {
  const c = document.createElement('canvas'), w = c.width = img.width, h = c.height = img.height, x = c.getContext('2d');
  x.fillStyle = 'white'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h), q = d.data, g = new Float32Array(w * h), kill = [];
  for (let i = 0; i < g.length; i++) g[i] = .3 * q[i * 4] + .59 * q[i * 4 + 1] + .11 * q[i * 4 + 2];
  const scan = (n, m, at, min) => {
    for (let a = 1; a < n - 1; a++) for (let b = 0, run = 0; b <= m; b++) {
      const v = b < m && g[at(a, b)];
      if (b < m && Math.abs(v - g[at(a, Math.max(0, b - 1))]) < 6 && (Math.abs(v - g[at(a - 1, b)]) > 12 || Math.abs(v - g[at(a + 1, b)]) > 12)) { run++; continue; }
      if (run > min) for (let k = Math.max(0, b - run - 1); k < b; k++) kill.push([at(a, k), at(Math.max(0, a - 2), k)]);
      run = 0;
    }
  };
  scan(h, w, (a, b) => a * w + b, 60); scan(w, h, (a, b) => b * w + a, 30);
  kill.forEach(([t, f]) => { for (let i = 0; i < 3; i++) q[t * 4 + i] = q[f * 4 + i]; });
  x.putImageData(d, 0, 0); return c;
}
function hdScaled(img, k) {
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = 'white'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), q = d.data;
  for (let i = 0; i < q.length; i += 4) q[i] = q[i + 1] = q[i + 2] = .3 * q[i] + .59 * q[i + 1] + .11 * q[i + 2];
  x.putImageData(d, 0, 0); return c;
}
function hdAdd(side, rows, img) {
  rows.forEach(r => { r.id = hdId(); if (img) r.img = img; });
  hdMerge(HD[side].rows, rows); HD[side].ok = false; HD.pairs = false;
}
let hdQueue = Promise.resolve();
function hdFiles(side, files) {
  files = [...files].filter(f => /^image\//.test(f.type)); if (!files.length) return;
  hdQueue = hdQueue.then(async () => {
    for (const f of files) {
      HD.busy[side] = 'lecture de la capture… (la 1re fois, le module de lecture se télécharge)'; HD.msg[side] = ''; hdRender();
      const src = URL.createObjectURL(f);
      try {
        const img = await hdLoadImg(src), { ocrLines } = await import('../js/ocr.js'), read = side === 'org' ? hdReadOrg : hdReadEmm, res = [];
        const clean = hdNoLines(img), big = Math.max(img.width, img.height) > 2200;
        for (const k of big ? [1, 1.5] : [2, 3]) { const c = hdScaled(clean, k); res.push(read(hdOcrLines(await ocrLines(c.toDataURL('image/png')), c.width, c.height))); }
        const rows = hdAgree(res[0], res[1]);
        const k = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const x = c.getContext('2d'); x.fillStyle = 'white'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        const im = { id: hdId(), url: c.toDataURL('image/jpeg', .85), box: rows.map(r => [r.y0, r.y1, r.time && !r.why ? 1 : 0]) };
        HD[side].imgs.push(im); hdAdd(side, rows, im.id);
        if (!rows.length) HD.msg[side] = 'aucune heure trouvée sur cette capture : essaie une capture plus grande, ou colle le texte.';
      } catch (e) { HD.msg[side] = 'lecture impossible (' + (e && e.message || 'module de lecture pas chargé') + ') : vérifie la connexion internet, ou colle le texte.'; }
      URL.revokeObjectURL(src); HD.busy[side] = ''; hdRender(); persistSoon();
    }
  });
}
function hdText(side, text) {
  const rows = (side === 'org' ? hdReadOrg : hdReadEmm)(hdTextLines(text));
  HD.msg[side] = rows.length ? '' : 'aucune heure trouvée dans ce texte.';
  if (rows.length) hdAdd(side, rows);
  hdRender(); persistSoon();
}

const hdTimeCol = () => G.cols.find(c => /^start\s*zeit$/i.test(c.trim()));
// colonnes possibles pour la catégorie : peu de valeurs différentes, jamais une colonne personnelle
function hdCatCols() {
  return G.cols.filter(c => !/^(stnr|dataok|color|start\s*zeit|finish|vor|nach|show\s*name|name|plz|ort|adr|mail|tel|jahr|geb|nation|land|team|club|verein)/i.test(c.trim()) && new Set(G.rows.map(r => r[c])).size <= Math.max(5, Math.min(80, G.rows.length / 1.5)) && G.rows.some(r => hdLetters(r[c]) > 0));
}
function hdXl() {
  const t = hdTimeCol(), cols = hdCatCols(); if (!t || !cols.length) return { groups: [], leer: 0, cols, t };
  if (!cols.includes(HD.cat)) HD.cat = cols.find(c => /^kat\s*bez/i.test(c)) || cols.find(c => /^kat/i.test(c)) || cols[0];
  return { ...hdBibGroups(G.rows, HD.cat, t), cols, t };
}

function hdCrop(cv) {
  const s = HD[cv.dataset.side], r = s.rows.find(x => x.id === cv.dataset.crop), im = r && s.imgs.find(i => i.id === r.img); if (!im) return;
  const draw = i => {
    const pad = 6, y = Math.max(0, r.y0 * i.height - pad), h = Math.min(i.height - y, (r.y1 - r.y0) * i.height + pad * 2), w = Math.min(i.width, (r.x1 || 1) * i.width + 14);
    cv.width = w; cv.height = h; cv.getContext('2d').drawImage(i, 0, y, w, h, 0, 0, w, h);
  };
  if (hdImgs[im.id]) draw(hdImgs[im.id]); else hdLoadImg(im.url).then(i => { hdImgs[im.id] = i; draw(i); });
}
function hdSideHTML(k) {
  const s = HD[k], warn = s.rows.filter(r => r.why || !r.time).length, dates = new Set(s.rows.map(r => r.date).filter(Boolean)).size > 1;
  return `${HD.busy[k] ? `<div class="ocr-status"><div class="spinner"></div><span>${escapeHtml(HD.busy[k])}</span></div>` : ''}${HD.msg[k] ? `<div class="anomaly-item" style="margin-top:12px">${escapeHtml(HD.msg[k])}</div>` : ''}
    ${s.imgs.length ? `<details class="hd-caps"><summary>${s.imgs.length} capture(s) : les lignes lues sont encadrées, une ligne sans cadre n'a pas été lue</summary>${s.imgs.map(i => `<div class="hd-cap"><button class="btn-x" data-hd="img" data-side="${k}" data-id="${i.id}">✕ enlever cette capture et ses lignes</button><div class="hd-pic"><img src="${i.url}" alt="capture ${HD_SIDE[k]}">${i.box.map(b => `<i class="${b[2] ? '' : 'w'}" style="top:${b[0] * 100 - .3}%;height:${(b[1] - b[0]) * 100 + .6}%"></i>`).join('')}</div></div>`).join('')}</details>` : ''}
    ${s.rows.length ? `<table class="hd-t"><thead><tr><th>sur la capture</th><th>${k === 'org' ? 'catégorie' : 'départ'}</th><th>heure</th><th></th></tr></thead><tbody>${s.rows.map(r => `<tr class="${r.why || !r.time ? 'w' : ''}">
      <td class="hd-crop">${r.img ? `<canvas data-crop="${r.id}" data-side="${k}"></canvas>` : '<span class="hd-mut">texte / à la main</span>'}</td>
      <td><input type="text" data-hdf="name" data-side="${k}" data-id="${r.id}" value="${escapeAttr(r.name)}" aria-label="nom">${dates && r.date ? `<div class="hd-mut">${r.date}</div>` : ''}</td>
      <td><input type="text" class="hd-time" data-hdf="time" data-side="${k}" data-id="${r.id}" value="${hdShow(r.time)}" placeholder="hh:mm" aria-label="heure">${r.why || !r.time ? `<div class="hd-why">⚠ ${escapeHtml(r.why || 'heure manquante')} ${(r.hint || []).map(h => `<button class="hd-hint" data-hd="hint" data-side="${k}" data-id="${r.id}" data-t="${h}">${hdShow(h)} ?</button>`).join('')}</div>` : ''}</td>
      <td><button class="btn-x" data-hd="del" data-side="${k}" data-id="${r.id}" aria-label="enlever cette ligne">✕</button></td></tr>`).join('')}</tbody></table>
      <div class="toolbar"><button class="btn btn-soft" data-hd="add" data-side="${k}">+ ligne</button><button class="btn btn-soft" data-hd="clear" data-side="${k}">tout enlever</button>
      <button class="btn ${s.ok ? 'btn-ghost' : 'btn-primary'}" data-hd="ok" data-side="${k}">${s.ok ? '✓ lecture contrôlée' : `j'ai contrôlé ces ${s.rows.length} lignes`}</button>${warn ? `<span class="hd-why">⚠ ${warn} à compléter</span>` : ''}</div>` : ''}`;
}
function hdPairSel(o) {
  const l = HD.links[o.id];
  return `<select data-hdf="link" data-id="${escapeAttr(o.id)}" aria-label="départ emm"><option value="">— choisir le départ emm —</option>${HD.emm.rows.map(e => `<option value="${e.id}" ${l && l.to === e.id ? 'selected' : ''}>${escapeHtml(e.name || '(sans nom)')}</option>`).join('')}</select>${l && l.by === 'elim' ? ' <span class="hd-why">⚠ proposé car c\'est le seul départ restant</span>' : ''}`;
}
function hdRender() {
  if (!el('tabPanel7')) return;
  ['org', 'emm'].forEach(k => { el('hdBody-' + k).innerHTML = hdSideHTML(k); el('hdCard-' + k).classList.toggle('hd-on', HD.side === k); });
  document.querySelectorAll('#tabPanel7 canvas[data-crop]').forEach(hdCrop);
  const xl = hdXl(), org = HD.org.rows, emm = HD.emm.rows;
  el('hdXl').innerHTML = !G.rows.length ? '<div class="empty-hint">pas encore de fichier des dossards pour cette course.</div>'
    : !xl.t ? '<div class="anomaly-item">ce fichier n\'a pas de colonne « Startzeit ».</div>' : !xl.cols.length ? '<div class="anomaly-item">aucune colonne de catégorie trouvée dans ce fichier.</div>'
    : `<div class="file-pill"><span>✅ ${G.rows.length} dossards, colonne « ${escapeHtml(xl.t)} »</span><span class="fname">${escapeHtml(G.fileName || '')}</span></div>
      <div class="toolbar"><label>catégorie dans la colonne <select data-hdf="cat">${xl.cols.map(c => `<option ${c === HD.cat ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}</select></label>${xl.leer ? `<span class="hd-mut">${xl.leer} dossards vides (réserve) ignorés</span>` : ''}</div>`;
  const ready = org.length && emm.length;
  el('hdPairs').innerHTML = ''; el('hdResult').innerHTML = '';
  if (!ready) { el('hdPairs').innerHTML = '<div class="empty-hint">ajoute d\'abord les deux côtés.</div>'; el('hdResult').innerHTML = '<div class="empty-hint">rien à comparer pour l\'instant.</div>'; return; }
  hdPropose(org, emm, HD.links);
  hdPropose(xl.groups, emm, HD.links, x => { const o = hdBest(x.name, org); return o && HD.links[o] && HD.links[o].to; });
  const pair = (o, n) => `<tr class="${HD.links[o.id] && HD.links[o.id].to ? '' : 'w'}"><td>${escapeHtml(o.name || '(sans nom)')}${n ? ` <span class="hd-mut">${n} dossards</span>` : ''}</td><td>${hdPairSel(o)}</td></tr>`;
  el('hdPairs').innerHTML = `<table class="hd-t"><thead><tr><th>site de l'organisateur</th><th>départ emm</th></tr></thead><tbody>${org.map(o => pair(o)).join('')}</tbody>
    ${xl.groups.length ? `<thead><tr><th>fichier des dossards</th><th>départ emm</th></tr></thead><tbody>${xl.groups.map(x => pair(x, x.n)).join('')}</tbody>` : ''}</table>
    <div class="toolbar"><button class="btn ${HD.pairs ? 'btn-ghost' : 'btn-primary'}" data-hd="pairs">${HD.pairs ? '✓ paires contrôlées' : 'les paires sont justes'}</button></div>`;
  const checked = HD.org.ok && HD.emm.ok && HD.pairs, res = hdCompare({ org, emm, xl: xl.groups, links: HD.links, checked, hasXl: xl.groups.length > 0 }), n = st => res.filter(r => r.st === st).length;
  const todo = [!HD.org.ok && 'la lecture du site', !HD.emm.ok && 'la lecture d\'emm', !HD.pairs && 'les paires'].filter(Boolean);
  const group = l => { const m = new Map(); l.forEach(o => m.set(o.time, [...(m.get(o.time) || []), o])); return [...m]; };
  const cell = (l, e, bib) => group(l).map(([t, g]) => `<div class="${!t || e && e.time && t !== e.time ? 'hd-bad' : ''}"><b>${hdShow(t) || '?'}</b> ${bib ? g.reduce((a, x) => a + x.n, 0) + ' dossards' : ''}<span class="hd-mut"> ${escapeHtml(g.map(o => o.name).join(', '))}</span></div>`).join('') || '—';
  el('hdResult').innerHTML = `<div class="badge ${n('bad') || n('warn') ? 'warn' : checked ? 'ok' : 'neutral'}">${n('bad') ? `✗ ${n('bad')} départ(s) avec une heure différente` : ''}${n('bad') && n('warn') ? ' · ' : ''}${n('warn') ? `⚠ ${n('warn')} à vérifier` : ''}${!n('bad') && !n('warn') ? (checked ? `✓ ${res.length} départs identiques` : 'aucune différence trouvée pour l\'instant') : ''}</div>
    ${todo.length ? `<p class="hd-why">pas encore de ✓ : contrôle d'abord ${todo.join(', ')}.</p>` : ''}
    <table class="hd-t hd-res"><thead><tr><th></th><th>départ emm</th><th>emm</th><th>site</th>${G.rows.length ? '<th>dossards</th>' : ''}</tr></thead><tbody>${res.map(r => `<tr class="${r.st}"><td class="hd-ic">${{ bad: '✗', warn: '⚠', wait: '…', ok: '✓' }[r.st]}</td><td>${r.e ? escapeHtml(r.e.name || '(sans nom)') : '—'}${[...r.bad, ...r.warn].map(t => `<div class="hd-why">${escapeHtml(t)}</div>`).join('')}</td><td><b>${r.e ? hdShow(r.e.time) || '?' : '—'}</b></td><td>${cell(r.os, r.e)}</td>${G.rows.length ? `<td>${cell(r.xs, r.e, true)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
}

function hdInit() {
  const P = el('tabPanel7'), row = d => HD[d.side].rows.find(r => r.id === d.id);
  el('tabBtn7').addEventListener('click', hdRender);
  ['org', 'emm'].forEach(k => {
    const card = el('hdCard-' + k), zone = el('hdDrop-' + k), input = el('hdInput-' + k);
    const on = () => { HD.side = k; ['org', 'emm'].forEach(x => el('hdCard-' + x).classList.toggle('hd-on', x === k)); };
    card.addEventListener('pointerenter', on); card.addEventListener('focusin', on);
    zone.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { hdFiles(k, input.files); input.value = ''; });
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('drag'); hdFiles(k, e.dataTransfer.files); });
  });
  el('hdXlBtn').addEventListener('click', () => el('hdXlInput').click());
  el('hdXlInput').addEventListener('change', e => { if (e.target.files[0]) handleExcelFile(e.target.files[0]); e.target.value = ''; });
  document.addEventListener('paste', e => {
    if (!P.classList.contains('active') || e.target.closest('input, textarea')) return;
    const files = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/')).map(i => i.getAsFile()), text = e.clipboardData?.getData('text/plain');
    if (files.length) { e.preventDefault(); hdFiles(HD.side, files); } else if (text && text.trim()) { e.preventDefault(); hdText(HD.side, text); }
  });
  P.addEventListener('click', async e => {
    const b = e.target.closest('[data-hd]'); if (!b) return; const d = b.dataset, s = HD[d.side];
    const changed = () => { s.ok = false; HD.pairs = false; };
    if (d.hd === 'text') { const t = el('hdText-' + d.side); if (t.value.trim()) hdText(d.side, t.value); t.value = ''; return; }
    if (d.hd === 'hint') { const r = row(d); r.time = d.t; r.why = ''; r.hint = []; }
    if (d.hd === 'del') { s.rows = s.rows.filter(r => r.id !== d.id); changed(); }
    if (d.hd === 'add') { s.rows.push({ id: hdId(), name: '', time: '', hint: [], why: '' }); changed(); }
    if (d.hd === 'img') { s.imgs = s.imgs.filter(i => i.id !== d.id); s.rows = s.rows.filter(r => r.img !== d.id); changed(); }
    if (d.hd === 'clear') { if (!await askConfirm(`Enlever toutes les lignes et captures (${HD_SIDE[d.side]}) ?`, 'Enlever')) return; s.rows = []; s.imgs = []; changed(); }
    if (d.hd === 'ok') s.ok = !s.ok;
    if (d.hd === 'pairs') HD.pairs = !HD.pairs;
    hdRender(); persistSoon();
  });
  P.addEventListener('change', e => {
    const d = e.target.dataset, v = e.target.value;
    if (d.hdf === 'name') { const r = row(d); r.name = v.trim(); if (r.why === 'nom pas lu') r.why = ''; HD.pairs = false; }
    else if (d.hdf === 'time') { const r = row(d); r.time = hdParse(v); r.hint = []; r.why = v.trim() && !r.time ? 'heure pas comprise (exemple : 10:40)' : ''; }
    else if (d.hdf === 'cat') { HD.cat = v; HD.pairs = false; }
    else if (d.hdf === 'link') {
      // le choix vaut aussi pour les lignes voisines du même genre (« damen f20 », « damen f30 »…) pas encore choisies à la main
      HD.links[d.id] = { to: v, by: 'toi' }; HD.pairs = false;
      const stem = n => hdNorm(n).replace(/[\d\W]+/g, ''), l = [...HD.org.rows, ...hdXl().groups], me = l.find(o => o.id === d.id);
      if (v && me && stem(me.name)) l.forEach(o => { const k = HD.links[o.id]; if (o !== me && stem(o.name) === stem(me.name) && (!k || k.by === 'elim')) HD.links[o.id] = { to: v, by: 'toi' }; });
    } else return;
    setTimeout(() => { hdRender(); persistSoon(); }, 0);
  });
}
