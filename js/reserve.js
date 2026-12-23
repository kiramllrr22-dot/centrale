// dossards de réserve : lecture des fichiers et calculs (aucun affichage, rien n'est enregistré ici).
// les fichiers restent dans le navigateur ; d'un « teilnehmer export » on ne garde que date, kategorie, geschlecht et stnr, puis seulement des totaux.
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const int = v => { const n = parseInt(String(v ?? '').replace(/(\d)['’\u00a0\u202f ](?=\d{3})/g, '$1'), 10); return isNaN(n) ? null : n; };
const p2 = n => String(n).padStart(2, '0');

/* ---------- calcul ---------- */
// total proposé : utilisés + marge, arrondi à la dizaine supérieure
export const propose = (used, pct) => used > 0 ? Math.ceil(Math.round(used * (100 + (pct || 0))) / 1000) * 10 : null;

// partage un total fixe par paquets de 5, selon les dossards utilisés. les lignes corrigées à la main (n) ne bougent pas.
export function share(total, rows) {
  const out = rows.map(r => r.n ?? 0), free = rows.map((r, i) => i).filter(i => rows[i].n === null || rows[i].n === undefined);
  if (!free.length) return out;
  const rest = Math.max(0, total - out.reduce((a, b) => a + b, 0));
  let w = free.map(i => Math.max(0, rows[i].used || 0)); const sum = w.reduce((a, b) => a + b, 0);
  if (!sum) w = free.map(() => 1);
  const W = sum || free.length, units = Math.floor(rest / 5), q = w.map(x => x / W * units), n = q.map(Math.floor);
  let left = units - n.reduce((a, b) => a + b, 0);
  q.map((x, i) => [x - n[i], i]).sort((a, b) => b[0] - a[0] || w[b[1]] - w[a[1]]).forEach(([, i]) => { if (left > 0) { n[i]++; left--; } });
  const v = n.map(x => x * 5);
  v[w.indexOf(Math.max(...w))] += rest - units * 5;
  // si le total le permet, aucune ligne sous le nombre utilisé l'année d'avant
  for (let k = 0; k < 500; k++) {
    const lo = v.findIndex((x, i) => sum && x < w[i]); if (lo < 0) break;
    const hi = v.map((x, i) => [x - w[i], i]).filter(([d, i]) => d >= 5 && i !== lo).sort((a, b) => b[0] - a[0])[0]; if (!hi) break;
    v[hi[1]] -= 5; v[lo] += 5;
  }
  free.forEach((i, k) => { out[i] = v[k]; });
  return out;
}

/* ---------- dates ---------- */
const dnum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
export const daysBefore = (race, d) => dnum(race) - dnum(d);
export const shift = (d, n) => new Date((dnum(d) + n) * 864e5).toISOString().slice(0, 10);
export function toIso(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return v > 36000 && v < 60000 ? new Date(Math.floor(v - 25569) * 864e5).toISOString().slice(0, 10) : null;
  const s = String(v).trim(); let m, y, mo, d;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})(?!\d)/))) [d, mo, y] = [+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]];
  else return null;
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${p2(mo)}-${p2(d)}` : null;
}

/* ---------- bib statistic (pdf ou excel) : une ligne par plage ---------- */
const RES = /reserv|nachmeld|ersatz|blanko|spare|sur place|vor ort|tardi/;
function markReserve(rows) {
  rows.forEach(r => { r.res = !r.name || RES.test(norm(r.name)); });
  if (!rows.some(r => r.res)) rows.forEach(r => { r.res = r.used < r.printed; });
  return rows;
}
// « nom de à total attribué libre … » : le nom peut finir par un chiffre, on vérifie donc les additions
export function bibLine(line) {
  const t = line.replace(/(\d)['’](?=\d{3})/g, '$1').trim().split(/\s+/);
  for (let i = 0; i + 5 <= t.length; i++) {
    const f = t.slice(i, i + 5); if (!f.every(x => /^\d+$/.test(x))) continue;
    const [von, bis, total, used, free] = f.map(Number);
    if (bis >= von && total === used + free && total > 0 && total <= bis - von + 1) return { name: t.slice(0, i).join(' '), von, bis, printed: total, used };
  }
  return null;
}
export async function bibPdf(file) {
  const pdfjs = await import('./lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise, rows = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const items = (await (await doc.getPage(p)).getTextContent()).items.filter(it => it.str.trim()), lines = [];
    items.forEach(it => {
      const y = it.transform[5], x = it.transform[4]; let l = lines.find(k => Math.abs(k.y - y) < 3);
      if (!l) lines.push(l = { y, it: [] });
      l.it.push([x, it.str]);
    });
    let last = null;
    lines.sort((a, b) => b.y - a.y).forEach(l => {
      l.it.sort((a, b) => a[0] - b[0]); const txt = l.it.map(k => k[1]).join(' '), r = bibLine(txt);
      if (r) { rows.push(r); last = { r, y: l.y, x: r.name ? l.it[0][0] : null }; }
      else if (last && last.x !== null && last.y - l.y < 14 && Math.abs(l.it[0][0] - last.x) < 2 && !/^\d/.test(txt)) { last.r.name += ' ' + l.it[0][1].trim(); last.y = l.y; } // bemerkung sur deux lignes
    });
  }
  return markReserve(rows);
}
const H = { von: /^(from|von|de|da)$/, bis: /^(to|bis|a|al)$/, name: /^(notes?|bemerkung(en)?|remarques?|osservazion[ei])$/, used: /^(allocated|zugeteilt|vergeben|zugewiesen|attribues?|assegnat[io])$/, free: /^(free|frei|libres?|liber[io])$/ };
export function bibTable(aoa) {
  const hi = aoa.findIndex(r => r && r.some(c => H.von.test(norm(c))) && r.some(c => H.bis.test(norm(c)))); if (hi < 0) return [];
  const col = Object.fromEntries(Object.entries(H).map(([k, re]) => [k, aoa[hi].findIndex(c => re.test(norm(c)))])), rows = [];
  aoa.slice(hi + 1).forEach(r => {
    const von = int(r?.[col.von]), bis = int(r?.[col.bis]); if (von === null || bis === null || bis < von) return;
    const printed = bis - von + 1, free = col.free >= 0 ? int(r[col.free]) : null, used = col.used >= 0 ? int(r[col.used]) : free !== null ? printed - free : null;
    rows.push({ name: col.name >= 0 ? String(r[col.name] ?? '').trim() : '', von, bis, printed: used !== null && free !== null ? used + free : printed, used: used ?? 0 });
  });
  return markReserve(rows);
}

/* ---------- excel / csv ---------- */
export async function readTable(file) {
  const XLSX = await import('./lib/xlsx.mjs'), buf = new Uint8Array(await file.arrayBuffer());
  let wb;
  if (/\.(csv|txt)$/i.test(file.name)) {
    let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { s = new TextDecoder('windows-1252').decode(buf); }
    wb = XLSX.read(s, { type: 'string', raw: true });
  } else wb = XLSX.read(buf, { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null, raw: true });
}

/* ---------- teilnehmer export ---------- */
// colonnes personnelles : jamais proposées, jamais lues
const PRIVAT = /name|nom\b|cognome|mail|tel|phone|mobil|handy|natel|adress|strasse|street|\brue\b|\bvia\b|plz|\bnpa\b|\bzip|\bort\b|wohnort|\blieu\b|city|ville|geb|birth|naiss|jahrgang|\bjg\b|annee|alter|\bage\b|iban|konto|zahl|pay|notfall|emergency|ahv|nation|\bland\b|country|pays|club|verein|team|kommentar|comment|bemerk|remarq|passw|user|login/;
const KATN = /kat|categ|bewerb/; // « kategoriename » reste permis
const WANT = {
  datum: [/^(anmelde|melde|inscription|registrier\w*|registration)[ _-]?(datum|date|dat|zeit|zeitpunkt)$/, /(anmeld|inscri|registr|erfass|eingang|creat|entry|iscriz).*(dat|zeit|time|am\b|on\b|at\b)|dat.*(anmeld|inscri|registr|erfass|creat|iscriz)/, /^(anmeldung|inscription|registration|erfasst|created|datum|date)$/],
  kat: [/^kat[ _.-]?bez/, /^(kategorie|categorie|category|categoria)$/, /kategorie|categor|^kat\b|wettbewerb|bewerb|strecke|distan|parcours/],
  sex: [/geschlecht|\bsexe?\b|gender|sesso|^(m\/w|w\/m|m\/f|f\/m)$/],
  stnr: [/^(stnr|stnrshow|startnummer|startnr\.?|start-nr\.?|bib|bib ?(number|nr|no)\.?|dossard|no\.? dossard|pettorale)$/, /startnummer|startnr|stnr|\bbib|dossard/],
};
export function tnRead(aoa) {
  let hi = -1, best = 0;
  aoa.slice(0, 20).forEach((r, i) => { const n = (r || []).filter(c => typeof c === 'string' && c.trim() && !toIso(c)).length; if (n > best) { best = n; hi = i; } });
  if (hi < 0) return null;
  const named = aoa[hi].map((c, i) => ({ i, t: String(c ?? '').trim() })).filter(c => c.t), ok = c => KATN.test(norm(c.t)) || !PRIVAT.test(norm(c.t));
  const cols = named.filter(ok), privat = named.filter(c => !ok(c)).map(c => c.t);
  const map = {};
  Object.entries(WANT).forEach(([k, res]) => { map[k] = res.map(re => cols.find(c => re.test(norm(c.t)))).find(Boolean)?.i ?? -1; });
  const rows = aoa.slice(hi + 1).filter(r => r && r.some(c => c !== null && c !== ''));
  // seules les colonnes autorisées sont gardées en mémoire, le reste du fichier est oublié tout de suite
  return { cols, map, privat, rows: rows.map(r => Object.fromEntries(cols.map(c => [c.i, r[c.i]]))) };
}
const sexOf = v => { const s = norm(v); return /^(w|f|d|frau|damen?|femme|female|weiblich|femminile|donna)/.test(s) ? 'w' : /^(m|h|herr|homme|male|mann|uomo)/.test(s) ? 'm' : ''; };
const MAXKAT = 60;
// → totaux seulement : { n, ohneDatum, curve [[jours avant la course, cumul]], cat [[nom, utilisés]], sex, found, raceDay, zuViele }
export function tnStats(tn, race, ranges = []) {
  const { map, rows } = tn, get = (r, k) => map[k] >= 0 ? r[map[k]] : null, day = new Map(), cat = new Map(), sex = { w: 0, m: 0, x: 0 };
  const all = new Set(rows.map(r => String(get(r, 'kat') ?? '').trim())), zuViele = all.size > MAXKAT;
  let ohneDatum = 0, found = 0, raceDay = 0;
  rows.forEach(r => {
    const d = toIso(get(r, 'datum')), n = int(get(r, 'stnr'));
    if (d) { const b = daysBefore(race, d); day.set(b, (day.get(b) || 0) + 1); } else ohneDatum++;
    if (n === null || !ranges.some(g => n >= g.von && n <= g.bis)) return;
    found++; if (d === race) raceDay++;
    const k = String(get(r, 'kat') ?? '').trim() || '—'; if (!zuViele) cat.set(k, (cat.get(k) || 0) + 1);
    sex[sexOf(get(r, 'sex')) || 'x']++;
  });
  let c = 0;
  return { n: rows.length, ohneDatum, found, raceDay: map.datum >= 0 ? raceDay : null, zuViele, curve: [...day].sort((a, b) => b[0] - a[0]).map(([b, n]) => [b, c += n]),
    cat: map.kat >= 0 ? [...cat].sort((a, b) => b[1] - a[1]) : [], sex: map.sex >= 0 ? sex : null };
}
// nombre d'inscrits x jours avant la course (null = avant le premier point)
export const at = (curve, before) => { let v = null; (curve || []).forEach(([b, n]) => { if (b >= before) v = n; }); return v; };
