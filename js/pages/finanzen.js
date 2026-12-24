// finanzen : einsätze, pauschalen (gemäss einsatzreglement), lohn im vergleich zu 100 %.
// aucun montant dans le code : tarifs et salaire sont dans les réglages synchronisés (settings.finance).
import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, iso, today, todayIso, parseIso, toast, hhmm } from '../util.js';
import { pieCard } from '../widgets.js';

const ROLLEN = ['EL', 'AU', 'ZM', 'TM', 'AM'];
const MONATE = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
const ui = { year: today().getFullYear(), month: null, plus: null, edit: null, showCfg: false };
const chf = n => (Math.round(n * 100) / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const chf0 = n => Math.round(n).toLocaleString('de-CH');

/* ---------- réglages finance ---------- */
// « 11h30 », « 11:30 », « 11.5 » → heures décimales (info seulement, ne compte pas dans le lohn ni les überstunden)
const parseStd = t => { t = String(t || '').trim(); if (!t) return null; const m = t.match(/^(\d+)\s*[h:]\s*(\d{0,2})$/i); const h = m ? +m[1] + (+m[2] || 0) / 60 : parseFloat(t.replace(',', '.')); return h > 0 ? Math.round(h * 100) / 100 : null; };
const DEF = { salaries: [], rates: [], deductions: { ahv: 0, alv: 0, nbu: 0, bvgFix: 0 }, anreise: 0, payDay: 26, cutDay: 20 };
export const fin = () => ({ ...DEF, ...(M.settings().finance || {}) });
const saveFin = patch => M.saveSettings({ finance: { ...fin(), ...patch } });
const inRange = (row, date) => (!row.from || date >= row.from) && (!row.to || date <= row.to);

/* ---------- calculs ---------- */
// jours de « von » à « bis » inclus (max 14)
const daysBetween = (a, b) => { const out = [], d = parseIso(a), e = parseIso(b && b >= a ? b : a); while (d <= e && out.length < 14) { out.push(iso(d)); d.setDate(d.getDate() + 1); } return out; };
const wd = date => parseIso(date).getDay(); // 0 = so
export const isPauschalTag = e => e.feiertag || [5, 6, 0].includes(wd(e.date));
export function betrag(e) {
  if (e.betragFix != null && e.betragFix !== '') return +e.betragFix; // montant réel de la feuille d'abrechnung
  const f = fin(), row = f.rates.find(r => inRange(r, e.date));
  if (!row || !isPauschalTag(e)) return 0;
  const r = row[e.rolle] || row[e.rolle === 'AU' ? 'EL' : 'TM'] || [0, 0];
  return (e.dauer === 'halb' ? +r[1] : +r[0]) + (e.anreise ? +f.anreise : 0);
}
// jour de paie : le 26, avancé au vendredi si week-end
function payday(y, m) { const d = new Date(y, m, fin().payDay || 26); const w = d.getDay(); if (w === 6) d.setDate(d.getDate() - 1); if (w === 0) d.setDate(d.getDate() - 2); return iso(d); }
// stichtag = « abrechnung vom … » de la feuille des pauschalen : saisi par mois (fin().cut), sinon le `cutDay` du mois (défaut 20)
export const stichtag = (y, m) => fin().cut?.[`${y}-${pad(m + 1)}`] || iso(new Date(y, m, fin().cutDay || 20));
export function lohnmonat(e) {
  if (e.payMonth) return e.payMonth;
  const d = parseIso(e.date), y = d.getFullYear(), m = d.getMonth();
  const n = e.date <= stichtag(y, m) ? new Date(y, m, 1) : new Date(y, m + 1, 1);
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}`;
}
function fixlohn(ym) {
  const s = fin().salaries.find(r => inRange(r, ym + '-15'));
  return s ? { fix: +s.year100 * (+s.grade / 100) / 12, full: +s.year100 / 12, label: s.label || '' } : null;
}
const netto = brutto => { const d = fin().deductions; return brutto * (1 - (+d.ahv + +d.alv + +d.nbu) / 100) - (+d.bvgFix || 0); };

const einsaetze = () => db.all('einsatz').sort((a, b) => b.date.localeCompare(a.date));
const evName = e => M.evById(e.event)?.name || e.name || '—';

function monthRows(year) {
  const all = einsaetze();
  return MONATE.map((_, i) => {
    const ym = `${year}-${pad(i + 1)}`, list = all.filter(e => lohnmonat(e) === ym);
    const p = list.reduce((a, e) => a + betrag(e), 0), L = fixlohn(ym);
    return { ym, i, list, p, L, brutto: (L?.fix || 0) + p, pct: L ? ((L.fix + p) / L.full) : null };
  });
}

// einsatz « ssm » = lié à un de mes events ; sinon einsatz simple (tm/am chez un·e collègue, sans préparation)
export const isSsm = e => !!e.event && M.isMine(M.evById(e.event));
function einsatzTable(title, list, empty) {
  return `<h3 class="sub">${title} <small class="muted">${pad(list.length)} · chf ${chf0(list.reduce((a, e) => a + betrag(e), 0))}</small></h3>
  <div class="card" style="padding:6px 10px;overflow-x:auto">${list.length ? `<table class="entries"><tr><th>datum</th><th>event</th><th>rolle</th><th>dauer</th><th>lohnmonat</th><th>betrag</th><th></th></tr>
    ${list.map(e => `<tr><td class="num">${fmt(e.date)}</td><td>${esc(evName(e))}${e.ort ? ' · ' + esc(e.ort) : ''}</td><td>${esc(e.rolle)}</td><td>${e.dauer === 'halb' ? '½ tag' : 'ganzer tag'}${e.stunden ? ` · <span class="muted">${hhmm(e.stunden)}</span>` : ''}${e.anreise ? ' + anreise' : ''}</td><td>${MONATE[+lohnmonat(e).slice(5) - 1]}</td>
      <td class="num">${isPauschalTag(e) || (e.betragFix != null && e.betragFix !== '') ? chf0(betrag(e)) : '<span class="warn" title="mo–do : stunden statt pauschale">stunden</span>'}</td>
      <td style="white-space:nowrap"><button class="ico" data-act="editEinsatz" data-id="${e.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="delEinsatz" data-id="${e.id}" aria-label="löschen">✕</button></td></tr>`).join('')}</table>` : `<p class="muted">${empty}</p>`}</div>`;
}

/* ---------- prognose : ce qu'il manque pour 100 % à la fin de l'année, en tm-tagen ---------- */
// calcul seul ; null si l'année est déjà payée ou si aucun lohn n'est saisi
export function prognose(year) {
  const f = fin(), last = stichtag(year, 11), now = todayIso();
  if (last < now) return null;
  const letzter = [...f.salaries].filter(s => +s.year100).sort((a, b) => (b.from || '').localeCompare(a.from || ''))[0];
  if (!letzter) return { fehlt: 'lohn' };
  let annahme = false;
  const rows = monthRows(year).map(r => {
    if (r.L || `${r.ym}-15` < (letzter.from || '')) return r;
    annahme = true; // lohn pas encore saisi pour ce mois : le dernier connu continue
    return { ...r, L: { fix: +letzter.year100 * (+letzter.grade / 100) / 12, full: +letzter.year100 / 12 } };
  }).filter(r => r.L);
  const n = rows.length, sum = g => rows.reduce((a, r) => a + g(r), 0);
  const fix = sum(r => r.L.fix), voll = sum(r => r.L.full), geplant = sum(r => r.p), list = rows.flatMap(r => r.list);
  // tarif tm (ganzer tag) : moyenne des mois restants, sinon le dernier tarif connu
  const tarif = d => +f.rates.find(r => inRange(r, d))?.TM?.[0] || 0;
  let tm = rows.map(r => r.ym + '-15').filter(d => d >= now.slice(0, 8) + '01').map(tarif).filter(Boolean);
  if (!tm.length) { const r = [...f.rates].filter(r => +r.TM?.[0]).sort((a, b) => (b.from || '').localeCompare(a.from || ''))[0]; if (r) { tm = [+r.TM[0]]; annahme = true; } }
  const proTag = tm.length ? tm.reduce((a, b) => a + b, 0) / tm.length : 0;
  const tage = x => proTag ? Math.max(0, Math.ceil((voll - fix - x) / proTag - 1e-9)) : null;
  return { n, fix, voll, geplant, proTag, annahme, last, einsaetze: list.length,
    ohneTarif: list.filter(e => e.betragFix == null && isPauschalTag(e) && !f.rates.some(r => inRange(r, e.date))).length,
    tageOhne: tage(0), tageNoch: tage(geplant), restMonate: Math.max(1, rows.filter(r => stichtag(year, r.i) >= now).length) };
}

/* ---------- vues ---------- */
// partie de la carte qui suit le curseur (« + n tm-tage »)
function progSim(P, plus) {
  const x = P.fix + P.geplant + plus * P.proTag, max = Math.max(P.voll * 1.05, x), w = v => (v / max * 100).toFixed(2) + '%';
  return `<div class="prog-bar"><i class="fin-fix" style="width:${w(P.fix)}"></i><i class="fin-p" style="width:${w(P.geplant)}"></i><i class="prog-plus" style="width:${w(plus * P.proTag)}"></i><b style="left:${w(P.voll)}"></b></div>
    <p class="prog-res">mit <b class="num">${plus}</b> zusätzlichen tm-tagen : ø <b class="num">${Math.floor(x / P.voll * 1000 + 1e-6) / 10} %</b> · brutto <b class="num">${chf0(x / P.n)}</b> / monat · netto ≈ <b class="num">${chf0(netto(x / P.n))}</b></p>`;
}
function progCard(P) {
  if (!P) return '';
  const head = `<h2 class="sec" style="margin-top:0">prognose ${ui.year} <small>ø bis ende jahr</small></h2>`;
  if (P.fehlt) return `<div class="card" style="margin-top:14px">${head}<p class="hint">zuerst den lohn eintragen (« tarife & lohn », gleich oberhalb).</p></div>`;
  const pct = x => Math.floor(x / P.voll * 1000 + 1e-6) / 10 + ' %', plus = Math.min(ui.plus ?? P.tageNoch ?? 0, progMax(P));
  const box = (t, x, sub) => `<div><div class="stat-label">${t}</div><div class="stat num">${chf0(x / P.n)}</div><div class="stat-label">brutto / monat · netto ≈ ${chf0(netto(x / P.n))}<br>${pct(x)} vom 100 %-lohn${sub}</div></div>`;
  return `<div class="card" style="margin-top:14px">${head}
    <div class="prog">
      ${box('ganz ohne einsätze', P.fix, '')}
      ${box(`mit geplanten einsätzen (${P.einsaetze})`, P.fix + P.geplant, '')}
      <div class="prog-ziel"><div class="stat-label">für 100 % fehlen noch</div><div class="stat num">${P.tageNoch == null ? '—' : P.tageNoch ? P.tageNoch + ' tm-tage' : 'erreicht ✓'}</div>
        <div class="stat-label">${P.tageNoch == null ? 'tarif tm fehlt' : P.tageNoch ? `≈ ${(P.tageNoch / P.restMonate).toFixed(1).replace('.', ',')} pro monat<br>` : ''}${P.tageNoch != null ? `ohne die geplanten einsätze wären es ${P.tageOhne}` : ''}</div></div>
    </div>
    ${P.proTag ? `<div id="progSim">${progSim(P, plus)}</div>
    <label class="prog-sl"><span>+ tm-tage</span><input type="range" min="0" max="${progMax(P)}" value="${plus}" data-input="progPlus" aria-label="zusätzliche tm-tage"></label>` : ''}
    <div class="fin-legend"><span><i class="fin-fix"></i> fixlohn</span><span><i class="fin-p"></i> geplante einsätze</span><span><i class="prog-plus"></i> zusätzliche tm-tage</span><span><i class="fin-full-l"></i> 100 %-lohn</span></div>
    ${P.ohneTarif ? `<p class="warn">${P.ohneTarif} geplante einsätze haben noch keinen tarif und zählen mit 0.</p>` : ''}
    <p class="prog-note">1 tm-tag = ganzer tag fr–so oder feiertag (chf ${chf0(P.proTag)}). zählt bis zum stichtag ${fmt(P.last)}, spätere einsätze kommen in den januar.${P.annahme ? ' lohn oder tarif noch nicht eingetragen : der letzte bekannte wird verwendet.' : ''} <button class="btn small" data-act="showCfg">tarife & lohn anpassen</button></p>
  </div>`;
}
const progMax = P => Math.max(10, Math.ceil((P.tageNoch || 0) * 1.4));

function bars(rows) {
  const max = Math.max(1, ...rows.map(r => Math.max(r.brutto, r.L?.full || 0)));
  return `<div class="fin-bars">${rows.map(r => {
    const fixH = (r.L?.fix || 0) / max * 100, pH = r.p / max * 100, full = r.L ? r.L.full / max * 100 : null;
    return `<button class="fin-col ${ui.month === r.ym ? 'on' : ''}" data-act="pickMonth" data-ym="${r.ym}" title="${MONATE[r.i]} · brutto ${chf0(r.brutto)}">
      <span class="fin-pct num">${r.pct ? Math.round(r.pct * 100) + '%' : r.p ? chf0(r.p) : ''}</span>
      <span class="fin-stack">${full ? `<i class="fin-full" style="bottom:${full}%"></i>` : ''}<i class="fin-p" style="height:${pH}%;bottom:${fixH}%"></i><i class="fin-fix" style="height:${fixH}%"></i></span>
      <span class="fin-m">${MONATE[r.i]}</span></button>`;
  }).join('')}</div>
  <div class="fin-legend"><span><i class="fin-fix"></i> fixlohn</span><span><i class="fin-p"></i> pauschalen</span><span><i class="fin-full-l"></i> 100 %-lohn</span></div>`;
}

// net réellement versé (fiche de paie), saisi par kira : settings.finance.paid { 'aaaa-mm': montant }
function paidRow(r) {
  const v = fin().paid?.[r.ym], diff = v != null ? v - netto(r.brutto) : null;
  return `<tr class="b"><td>ausbezahlt <small class="muted">(netto laut lohnabrechnung)</small></td><td class="num">
    <form data-form="savePaid" data-ym="${r.ym}" class="paid-form"><input type="number" step="0.05" name="paid" value="${v ?? ''}" placeholder="betrag" aria-label="ausbezahlt"><button class="btn small">ok</button></form></td></tr>
    <tr><td>abrechnung vom <small class="muted">(datum auf der pauschalen-abrechnung · einsätze bis zu diesem tag)</small></td><td class="num">
    <form data-form="saveCut" data-ym="${r.ym}" class="paid-form"><input type="date" name="cut" value="${esc(fin().cut?.[r.ym] || '')}" placeholder="${stichtag(+r.ym.slice(0, 4), +r.ym.slice(5) - 1)}" aria-label="abrechnung vom"><button class="btn small">ok</button></form></td></tr>
    ${diff != null ? `<tr><td>differenz zur schätzung</td><td class="num" ${Math.abs(diff) > 50 ? 'style="color:#C0587E;font-weight:600"' : ''}>${Math.abs(diff) < 5 ? '0 ✓' : (diff >= 0 ? '+' : '−') + chf(Math.abs(diff))}</td></tr>` : ''}`;
}
function monthDetail(r) {
  if (!r) return '';
  const d = fin().deductions;
  return `<div class="card"><h2 class="sec" style="margin-top:0">${MONATE[r.i]} ${ui.year} <small>lohnmonat · auszahlung ${fmt(payday(ui.year, r.i))}</small></h2>
    <table class="fin-tbl">
      <tr><td>fixlohn ${r.L ? esc(r.L.label) : ''}</td><td class="num">${r.L ? chf(r.L.fix) : '<span class="warn">lohn fehlt</span>'}</td></tr>
      <tr><td>einsatzpauschalen · ${pad(r.list.length)} einsätze</td><td class="num">${chf(r.p)}</td></tr>
      <tr class="b"><td>bruttolohn</td><td class="num">${chf(r.brutto)}</td></tr>
      <tr><td>netto geschätzt <small class="muted">(ahv ${d.ahv} % · alv ${d.alv} % · nbu ${d.nbu} % · bvg ${d.bvgFix})</small></td><td class="num">${chf(netto(r.brutto))}</td></tr>
      ${paidRow(r)}
      ${r.L ? `<tr class="b"><td>im vergleich zum 100 %-lohn (${chf(r.L.full)})</td><td class="num">${Math.round(r.pct * 1000) / 10} %</td></tr>` : ''}
    </table>
    ${r.list.length ? `<ul class="fin-list">${r.list.map(e => `<li><span class="num">${fmt(e.date)}</span> ${esc(evName(e))} · ${esc(e.rolle)} ${e.dauer === 'halb' ? '½' : ''}<span class="num">${chf0(betrag(e))}</span></li>`).join('')}</ul>` : ''}
  </div>`;
}

function form() {
  const e = ui.edit ? db.get(ui.edit) : null, evs = M.events();
  return `<form class="card add" data-form="saveEinsatz">
    <h2 class="sec" style="margin-top:0">${e ? 'einsatz bearbeiten' : 'neuer einsatz'}</h2>
    <div class="fgrid">
      <label>event<select name="event"><option value="">— ohne event (einsatz ohne vorbereitung) —</option>${evs.map(v => `<option value="${v.id}" ${e?.event === v.id ? 'selected' : ''}>${esc(v.name)}${v.date ? ' · ' + fmt(v.date) : ''}</option>`).join('')}</select></label>
      <label>name des rennens (ohne event)<input type="text" name="name" value="${esc(e?.name || '')}" placeholder="z.b. zlc winterthur"></label>
      <label>ort<input type="text" name="ort" value="${esc(e?.ort || '')}"></label>
      <label>datum${e ? '' : ' (von)'}<input type="date" name="date" value="${esc(e?.date || todayIso())}" required></label>
      ${e ? '' : '<label>bis (bei mehreren tagen)<input type="date" name="dateEnd"></label>'}
      <label>rolle<select name="rolle">${ROLLEN.map(r => `<option ${e?.rolle === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      <label>dauer<select name="dauer"><option value="ganz">ganzer tag</option><option value="halb" ${e?.dauer === 'halb' ? 'selected' : ''}>halber tag (anreise nach 13 uhr)</option></select></label>
      <label>lohnmonat (leer = automatisch)<input type="month" name="payMonth" value="${esc(e?.payMonth || '')}"></label>
      <label>betrag laut abrechnung (leer = tarif)<input type="number" step="0.05" name="betragFix" value="${e?.betragFix ?? ''}" placeholder="z.b. 600"></label>
      <label>gearbeitete stunden (nur info)<input type="text" name="stunden" value="${e?.stunden ? hhmm(e.stunden) : ''}" placeholder="z.b. 11h30"></label>
    </div>
    <div class="add-row" style="margin-top:8px">
      <label class="chk"><input type="checkbox" name="anreise" ${e?.anreise ? 'checked' : ''}> anreise am vorabend (ab 17 uhr)</label>
      <label class="chk"><input type="checkbox" name="feiertag" ${e?.feiertag ? 'checked' : ''}> feiertag</label>
    </div>
    <div class="dlg-actions">${e ? '<button type="button" class="btn" data-act="cancelEinsatz">abbrechen</button>' : ''}<button class="btn primary">${e ? 'speichern' : 'hinzufügen'}</button></div>
  </form>`;
}

function config() {
  const f = fin(), num = (n, v, step = 'any') => `<input type="number" step="${step}" name="${n}" value="${esc(v ?? '')}">`;
  return `<form class="card" data-form="saveCfg"><h2 class="sec" style="margin-top:0">tarife & lohn</h2>
    <h3 class="sub">pauschalen (ganzer tag / halber tag)</h3>
    <div style="overflow-x:auto"><table class="fin-cfg"><tr><th>bezeichnung</th><th>von</th><th>bis</th>${ROLLEN.map(r => `<th>${r}</th>`).join('')}<th></th></tr>
      ${f.rates.map((r, i) => `<tr><td><input type="text" name="r${i}label" value="${esc(r.label)}"></td><td><input type="date" name="r${i}from" value="${esc(r.from || '')}"></td><td><input type="date" name="r${i}to" value="${esc(r.to || '')}"></td>
        ${ROLLEN.map(k => `<td class="pair">${num(`r${i}${k}0`, r[k]?.[0])}${num(`r${i}${k}1`, r[k]?.[1])}</td>`).join('')}<td><button type="button" class="ico" data-act="delRate" data-i="${i}" aria-label="löschen">✕</button></td></tr>`).join('')}
    </table></div><button type="button" class="btn small" data-act="addRate">+ tarifperiode</button>
    <h3 class="sub">lohn</h3>
    <div style="overflow-x:auto"><table class="fin-cfg"><tr><th>bezeichnung</th><th>von</th><th>bis</th><th>jahreslohn 100 %</th><th>pensum %</th><th></th></tr>
      ${f.salaries.map((s, i) => `<tr><td><input type="text" name="s${i}label" value="${esc(s.label)}"></td><td><input type="date" name="s${i}from" value="${esc(s.from || '')}"></td><td><input type="date" name="s${i}to" value="${esc(s.to || '')}"></td><td>${num(`s${i}year100`, s.year100)}</td><td>${num(`s${i}grade`, s.grade)}</td><td><button type="button" class="ico" data-act="delSal" data-i="${i}" aria-label="löschen">✕</button></td></tr>`).join('')}
    </table></div><button type="button" class="btn small" data-act="addSal">+ lohnperiode</button>
    <h3 class="sub">abzüge & weiteres</h3>
    <div class="fgrid"><label>ahv %${num('ahv', f.deductions.ahv)}</label><label>alv %${num('alv', f.deductions.alv)}</label><label>nbu %${num('nbu', f.deductions.nbu)}</label><label>bvg fix chf${num('bvgFix', f.deductions.bvgFix)}</label>
      <label>anreisepauschale chf${num('anreise', f.anreise)}</label><label>zahltag (tag im monat)${num('payDay', f.payDay, 1)}</label><label>stichtag pauschalen (tag, wenn kein « abrechnung vom »)${num('cutDay', f.cutDay ?? 20, 1)}</label></div>
    <div class="dlg-actions"><button class="btn primary">speichern</button></div>
    <details style="margin-top:12px"><summary>konfiguration einfügen (von claude)</summary>
      <textarea data-input="cfgPaste" rows="4" placeholder="{ … }"></textarea><button type="button" class="btn small" data-act="applyCfg" style="margin-top:6px">übernehmen</button></details>
  </form>`;
}

export default {
  render() {
    const f = fin(), rows = monthRows(ui.year), all = einsaetze().filter(e => lohnmonat(e).startsWith(ui.year + '-'));
    const totalP = rows.reduce((a, r) => a + r.p, 0), kommt = ui.year > today().getFullYear(), withL = rows.filter(r => r.L && (kommt || r.ym <= todayIso().slice(0, 7)));
    const avg = withL.length ? withL.reduce((a, r) => a + r.pct, 0) / withL.length : null;
    const avgB = withL.length ? withL.reduce((a, r) => a + r.brutto, 0) / withL.length : null;
    const avgN = withL.length ? withL.reduce((a, r) => a + (f.paid?.[r.ym] ?? netto(r.brutto)), 0) / withL.length : null;
    const byRole = {}, byEvent = {};
    all.forEach(e => { const b = betrag(e); byRole[e.rolle] = (byRole[e.rolle] || 0) + b; byEvent[evName(e)] = (byEvent[evName(e)] || 0) + b; });
    const evColor = n => M.events().find(v => v.name === n)?.color;
    const cur = ui.month ? rows.find(r => r.ym === ui.month) : rows.find(r => r.ym === todayIso().slice(0, 7)) || null;
    const noCfg = !f.rates.length || !f.salaries.length;
    const suggestions = M.myEvents().filter(v => v.date && v.date <= todayIso() && v.date.startsWith(ui.year + '') && v.rolle !== 'SSM' && !db.all('einsatz').some(e => e.event === v.id));
    return `<h1 class="title">finanzen</h1><p class="subtitle">einsätze, pauschalen und lohn</p>
    ${noCfg ? `<p class="hint">zuerst tarife & lohn eintragen (unten), sonst bleiben die beträge auf 0.</p>` : ''}
    <div class="weeknav"><button class="btn small" data-act="yearMove" data-n="-1" aria-label="vorheriges jahr">‹</button><b>${ui.year}</b><button class="btn small" data-act="yearMove" data-n="1" aria-label="nächstes jahr">›</button></div>
    <div class="grid">
      <div class="card"><div class="stat num">${chf0(totalP)}</div><div class="stat-label">pauschalen ${ui.year} (chf)</div></div>
      <div class="card"><div class="stat num">${pad(all.length)}</div><div class="stat-label">einsatztage</div></div>
      <div class="card"><div class="stat num">${avg ? Math.round(avg * 100) + ' %' : '—'}</div><div class="stat-label">ø vom 100 %-lohn${withL.length ? kommt ? ' · geplant' : ` · ${withL.length} monate` : ''}</div></div>
      <div class="card"><div class="stat num">${avgB ? chf0(avgB) : '—'}</div><div class="stat-label">ø brutto / monat${avgN ? ` · netto ≈ ${chf0(avgN)}` : ''}</div></div>
      <div class="card"><div class="stat num">${chf0(Object.entries(f.paid || {}).filter(([k]) => k.startsWith(ui.year + '-')).reduce((a, [, x]) => a + x, 0))}</div><div class="stat-label">ausbezahlt ${ui.year} (chf netto)</div></div>
    </div>
    <div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">monate <small>klick auf einen monat für details</small></h2>${bars(rows)}</div>
    <div style="margin-top:14px">${monthDetail(cur)}</div>
    <div class="grid-2 pies" style="margin-top:14px">
      ${pieCard('pauschalen nach rolle', Object.entries(byRole).map(([label, h]) => ({ label, h })), 'noch keine einsätze', chf0)}
      ${pieCard('pauschalen nach event', Object.entries(byEvent).map(([label, h]) => ({ label, h, color: evColor(label) })), 'noch keine einsätze', chf0)}
    </div>
    ${suggestions.length ? `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">events ohne einsatz <small>${suggestions.length}</small></h2>
      ${suggestions.map(v => `<div class="term"><span class="num muted">${fmt(v.date)}${v.dateEnd && v.dateEnd > v.date ? '–' + fmt(v.dateEnd) : ''}</span><span>${esc(v.name)} · ${esc(v.rolle || '')}</span><button class="btn small" data-act="fromEvent" data-id="${v.id}">+ einsatz</button></div>`).join('')}</div>` : ''}
    <div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">wo ich im einsatz war <small>${ui.year}</small></h2>
      <div id="einsatzMap" class="emap"></div><p class="meta" id="einsatzMapInfo"></p></div>
    ${(setTimeout(() => drawMap(einsaetze().filter(e => e.date.startsWith(ui.year + ''))), 0), '')}
    <h2 class="sec">einsätze ${ui.year}</h2>
    ${form()}
    ${einsatzTable('als ssm · meine events', all.filter(isSsm), 'noch keine einsätze bei deinen events.')}
    ${einsatzTable('weitere einsätze · ohne vorbereitung', all.filter(e => !isSsm(e)), 'noch keine. z.b. als tm bei einem rennen von kolleg·innen : oben ohne event erfassen.')}
    <div style="margin-top:14px">${ui.showCfg || noCfg ? config() : '<button class="btn small" data-act="showCfg">tarife & lohn bearbeiten</button>'}</div>
    ${progCard(prognose(ui.year))}`;
  },
  actions: {
    yearMove(el, ctx) { ui.year += +el.dataset.n; ui.month = null; ui.plus = null; ctx.render(); },
    pickMonth(el, ctx) { ui.month = el.dataset.ym; ctx.render(); },
    editEinsatz(el, ctx) { ui.edit = el.dataset.id; ctx.render(); $('[data-form=saveEinsatz]')?.scrollIntoView({ block: 'center' }); },
    cancelEinsatz(el, ctx) { ui.edit = null; ctx.render(); },
    delEinsatz(el, ctx) { if (confirm('einsatz löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    fromEvent(el, ctx) {
      const v = M.evById(el.dataset.id), r = ROLLEN.includes(v.rolle) ? v.rolle : 'TM';
      const days = daysBetween(v.date, v.dateEnd);
      days.forEach(d => db.put('einsatz', { event: v.id, date: d, rolle: r, dauer: 'ganz', anreise: false, feiertag: false }));
      toast(`${days.length} einsatztag(e) hinzugefügt — dauer & anreise bei bedarf anpassen`); ctx.render();
    },
    showCfg(el, ctx) { ui.showCfg = true; ctx.render(); $('[data-form=saveCfg]')?.scrollIntoView({ block: 'start' }); },
    addRate(el, ctx) { saveCfgFrom(el.form); saveFin({ rates: [...fin().rates, { label: '', from: '', to: '' }] }); ctx.render(); },
    delRate(el, ctx) { saveCfgFrom(el.form); const r = [...fin().rates]; r.splice(+el.dataset.i, 1); saveFin({ rates: r }); ctx.render(); },
    addSal(el, ctx) { saveCfgFrom(el.form); saveFin({ salaries: [...fin().salaries, { label: '', from: '', to: '', year100: '', grade: 100 }] }); ctx.render(); },
    delSal(el, ctx) { saveCfgFrom(el.form); const s = [...fin().salaries]; s.splice(+el.dataset.i, 1); saveFin({ salaries: s }); ctx.render(); },
    applyCfg(el, ctx) {
      try {
        const c = JSON.parse($('[data-input=cfgPaste]').value);
        saveFin({ ...c }); toast('konfiguration übernommen ✿'); ui.showCfg = false; ctx.render();
      } catch { toast('text nicht erkannt — bitte genau so einfügen, wie claude ihn gegeben hat'); }
    },
  },
  forms: {
    saveEinsatz(form, ctx) {
      const v = Object.fromEntries(new FormData(form));
      if (!v.event && !v.name.trim()) return toast('event wählen oder namen eingeben');
      const base = ui.edit ? db.get(ui.edit) : {};
      const days = ui.edit ? [v.date] : daysBetween(v.date, v.dateEnd);
      days.forEach((d, i) => db.put('einsatz', { ...(i ? {} : base), event: v.event || null, name: v.event ? '' : v.name.trim(), ort: v.ort.trim(), date: d, rolle: v.rolle, dauer: v.dauer, anreise: i === 0 && !!v.anreise, feiertag: !!v.feiertag, stunden: parseStd(v.stunden), payMonth: v.payMonth || null, betragFix: i === 0 && v.betragFix !== '' && v.betragFix != null ? +v.betragFix : null }));
      ui.edit = null; toast(days.length > 1 ? `${days.length} einsatztage gespeichert` : 'gespeichert'); ctx.render();
    },
    saveCut(form, ctx) { const cut = { ...(fin().cut || {}) }; if (form.cut.value) cut[form.dataset.ym] = form.cut.value; else delete cut[form.dataset.ym]; saveFin({ cut }); toast('stichtag gespeichert'); ctx.render(); },
    savePaid(form, ctx) {
      const v = form.paid.value, paid = { ...(fin().paid || {}) };
      if (v === '') delete paid[form.dataset.ym]; else paid[form.dataset.ym] = +v;
      saveFin({ paid }); toast('gespeichert'); ctx.render();
    },
    saveCfg(form, ctx) { saveCfgFrom(form); toast('gespeichert'); ui.showCfg = false; ctx.render(); },
  },
  inputs: { cfgPaste() { }, progPlus(el) { ui.plus = +el.value; $('#progSim').innerHTML = progSim(prognose(ui.year), ui.plus); } },
};

// relit le tableau des tarifs / salaires depuis le formulaire
function saveCfgFrom(form) {
  if (!form) return;
  const f = fin(), g = n => form.elements[n]?.value ?? '';
  const rates = f.rates.map((r, i) => {
    const o = { label: g(`r${i}label`), from: g(`r${i}from`), to: g(`r${i}to`) };
    ROLLEN.forEach(k => { o[k] = [+g(`r${i}${k}0`) || 0, +g(`r${i}${k}1`) || 0]; });
    return o;
  });
  const salaries = f.salaries.map((s, i) => ({ label: g(`s${i}label`), from: g(`s${i}from`), to: g(`s${i}to`), year100: +g(`s${i}year100`) || 0, grade: +g(`s${i}grade`) || 0 }));
  const n = k => +g(k) || 0;
  saveFin({ rates, salaries, deductions: { ahv: n('ahv'), alv: n('alv'), nbu: n('nbu'), bvgFix: n('bvgFix') }, anreise: n('anreise'), payDay: n('payDay') || 26, cutDay: n('cutDay') || 20 });
}

// pour presupuesto (personal) : net du mois — versé si saisi, sinon estimé
/* ---------- carte des einsätze : contour de la suisse en svg (natural earth, simplifié), lieux géocodés une fois (nominatim) et gardés dans settings.geo ---------- */
const ROLE_COL = { EL: '#7E9FD6', AU: '#7E9FD6', ZM: '#9A86C9', TM: '#D98DAE', AM: '#B8B2BE' };
const CC = { D: 'de', I: 'it', F: 'fr', AND: 'ad', A: 'at', CH: 'ch' };
const CH_PATH = 'M311.7 98.6L311.4 101.8L309.2 105.1L309.9 108.1L309.2 110.6L307.7 112.3L307.7 114.8L306.2 116.9L306.5 119.7L307.7 121.1L310.7 121.4L312.1 122.6L312.6 124.6L312.6 127.2L311.9 129.7L309.9 131.4L305.0 130.2L302.5 130.4L300.8 129.9L299.6 128.5L296.6 127.5L296.9 124.3L295.6 122.3L293.9 122.3L287.3 124.1L285.5 128.5L283.6 130.9L282.8 134.6L282.6 136.6L283.6 138.3L282.6 140.3L285.5 142.5L288.7 143.0L290.2 144.7L289.7 146.9L287.7 148.8L287.0 151.2L287.7 154.0L290.7 156.9L291.4 158.7L290.7 160.6L288.7 162.0L285.8 163.0L283.6 163.0L283.6 160.8L282.8 158.9L280.1 156.6L278.6 153.0L278.6 151.0L276.4 148.3L273.7 147.8L270.7 148.3L266.3 150.6L264.8 151.2L262.1 150.0L260.6 150.8L260.6 153.0L259.7 155.4L250.5 155.7L248.8 155.2L247.6 154.2L245.4 149.3L243.1 147.9L242.7 145.4L242.2 135.8L240.4 136.1L239.2 138.0L236.2 136.5L234.8 134.8L231.6 135.3L230.3 136.5L229.1 138.8L228.6 141.4L230.1 143.4L230.1 145.6L231.1 150.6L230.6 154.0L228.6 158.2L227.6 162.0L226.1 163.6L224.7 164.7L223.9 166.7L218.5 171.2L217.0 173.1L217.0 176.6L216.3 178.8L214.1 179.7L212.3 181.0L213.3 185.8L211.1 187.8L211.8 189.7L212.8 192.4L215.0 193.0L216.5 195.1L214.6 200.1L212.3 203.0L210.4 202.5L208.1 201.5L205.4 202.3L205.9 199.6L206.2 196.7L205.2 194.0L204.0 191.8L203.0 189.7L198.5 187.1L196.3 186.6L197.8 183.1L199.8 180.7L200.8 178.3L199.0 176.0L196.1 175.6L194.3 175.1L192.9 174.3L191.4 175.5L187.0 173.6L185.0 172.8L180.5 166.2L178.6 164.2L176.9 163.3L175.1 162.5L173.6 161.5L172.7 157.4L172.9 154.9L174.1 149.6L174.4 146.8L174.4 143.7L173.9 141.5L171.2 139.8L167.2 140.7L165.5 141.7L164.0 143.2L164.0 145.2L163.1 147.9L160.3 149.6L156.9 154.0L155.4 155.0L152.5 155.7L151.0 156.4L149.7 157.7L148.8 159.6L150.5 161.5L152.7 165.3L152.7 169.0L151.2 172.3L148.3 175.0L146.3 175.3L145.1 177.0L144.8 179.2L144.6 182.1L143.6 183.7L142.4 185.4L136.7 186.8L135.0 189.1L133.5 191.0L133.0 193.0L130.5 193.2L128.8 193.2L125.3 192.0L123.6 192.4L121.4 190.0L119.4 188.3L112.3 186.6L110.6 188.3L108.3 189.5L106.4 190.5L102.2 193.4L100.0 194.2L95.0 193.7L92.1 195.2L87.9 196.9L85.9 197.4L83.7 197.4L81.5 196.9L80.0 195.9L76.8 192.5L76.1 190.7L74.8 186.8L69.4 180.2L67.9 179.5L66.4 180.5L65.0 179.7L65.2 177.3L65.7 175.3L65.2 172.8L59.8 171.6L59.8 166.3L61.0 162.8L63.5 158.1L62.0 155.4L59.5 152.7L58.3 150.5L60.3 147.1L60.8 144.6L60.0 142.5L48.9 139.3L44.3 139.3L39.8 140.2L34.2 144.2L31.9 144.7L29.5 144.9L27.5 145.6L25.3 147.4L23.3 150.1L21.8 152.2L21.8 154.5L22.3 156.6L23.1 158.2L25.3 158.4L26.0 160.9L24.3 163.0L19.9 165.8L16.4 170.1L14.2 171.1L12.0 170.1L8.8 170.2L5.6 170.9L4.1 171.9L4.8 169.7L5.6 167.9L4.3 166.3L4.1 163.8L5.6 162.8L9.8 160.8L11.5 160.8L13.0 160.4L13.2 157.7L13.7 154.9L14.9 151.8L16.2 149.1L15.2 146.4L11.0 143.2L11.2 141.0L11.0 139.0L12.0 137.0L14.4 132.9L16.9 129.9L15.2 128.0L15.9 125.5L25.0 117.0L30.0 114.3L32.4 111.6L34.7 110.5L36.1 108.9L36.4 106.4L35.4 104.7L36.6 101.0L37.4 99.3L37.4 96.8L36.4 94.9L37.1 90.5L40.6 88.7L47.7 86.3L52.4 82.9L53.9 80.6L53.1 78.7L54.1 77.2L56.3 75.8L57.8 74.7L59.8 72.1L64.2 68.2L65.7 65.9L67.7 63.9L72.4 60.5L72.1 57.9L72.4 55.9L73.8 54.6L75.8 53.0L77.8 52.0L77.5 50.0L75.6 48.1L66.2 49.7L67.4 46.8L70.1 44.4L72.1 42.1L74.1 40.5L74.3 38.5L73.6 36.2L75.3 35.3L77.3 35.7L79.0 36.0L82.5 35.3L83.9 35.7L85.9 36.3L87.6 36.2L86.4 39.0L88.4 41.6L90.4 42.1L91.6 43.3L94.5 42.1L96.5 41.7L98.5 41.7L101.2 41.9L103.2 41.2L104.4 39.4L103.9 37.2L105.6 36.2L107.4 36.8L108.6 35.7L107.8 33.8L109.6 33.3L108.6 30.9L111.1 28.7L113.0 27.4L115.5 26.5L118.9 25.5L120.4 25.4L119.7 27.9L117.2 28.6L119.7 29.9L122.1 30.6L125.1 29.9L127.8 29.4L130.3 27.4L131.5 25.5L136.7 26.2L137.7 28.6L146.5 28.9L149.7 28.2L151.0 26.9L152.2 25.9L153.7 25.0L155.4 24.2L159.6 22.8L162.8 23.3L164.3 24.8L165.5 26.2L168.0 26.9L172.4 26.9L174.4 26.5L175.4 24.3L177.3 23.0L179.6 22.8L181.3 25.2L183.0 25.7L183.5 23.5L183.5 21.1L185.0 21.8L185.2 19.4L183.5 18.9L179.3 19.3L177.3 20.5L175.1 21.0L173.6 20.3L171.9 18.9L170.4 18.4L170.4 15.7L172.9 13.4L174.1 10.7L175.4 8.6L176.9 8.3L180.5 7.6L180.8 5.4L183.8 4.9L185.0 6.3L185.2 8.8L187.0 8.8L187.2 6.6L188.7 6.3L189.9 8.3L191.1 9.3L192.6 9.3L191.9 12.0L192.6 14.2L196.6 15.6L196.6 12.9L198.3 13.0L200.5 14.2L202.2 15.9L201.0 16.9L202.2 17.9L204.2 19.4L205.7 19.8L208.4 19.6L210.9 18.8L212.1 17.6L221.0 17.9L224.7 17.9L225.6 19.4L228.4 19.4L230.8 19.9L249.8 31.6L250.3 34.0L252.3 37.0L254.7 38.0L256.7 39.9L256.7 44.1L253.2 48.8L252.8 51.5L250.0 55.1L247.8 58.8L246.8 60.6L245.6 64.0L245.4 67.4L246.6 70.4L247.3 72.1L247.3 74.2L245.6 76.7L244.9 78.5L246.3 79.0L250.5 79.7L252.0 79.4L256.9 79.2L271.0 83.4L271.7 85.1L271.2 89.0L271.2 91.0L273.7 93.6L281.1 95.9L283.8 98.5L285.3 99.3L288.2 100.3L289.7 100.3L291.4 99.8L294.4 98.3L295.4 96.6L295.6 94.4L296.9 92.7L299.1 92.9L300.8 92.7L302.0 88.5L303.8 86.6L305.7 85.5L307.7 86.5L309.2 88.8L311.4 90.5L312.4 93.1L311.7 96.4L311.7 98.6Z';
const KX = Math.cos(46.8 * Math.PI / 180) * 100, proj = ([lat, lon]) => [(lon - 5.9) * KX, (47.85 - lat) * 100];
const VB = [-30, -35, 382, 275]; // marge autour de la suisse (forêt-noire, lac de constance, tessin…)
const inView = ([x, y]) => x >= VB[0] && y >= VB[1] && x <= VB[0] + VB[2] && y <= VB[1] + VB[3];
let geoBusy = false;
const placeOf = e => (e.ort || M.evById(e.event)?.ort || '').trim();
async function geocode(ort) {
  const m = ort.match(/\(([A-Z]{1,3})\)\s*$/), q = ort.replace(/\([^)]*\)/g, '').replace(/\s+(SZ|ZH|BE|VD|VS|GE|GR|AG|SG|LU|TI|FR|NE)$/, ', $1').trim();
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=de&countrycodes=${m ? CC[m[1]] || 'ch' : 'ch,de,fr,it,at,ad'}&q=${encodeURIComponent(q)}`;
  try { const j = await (await fetch(url)).json(); return j[0] ? [+j[0].lat, +j[0].lon] : null; } catch { return null; }
}
async function drawMap(list) {
  const el = document.getElementById('einsatzMap'); if (!el) return;
  const info = document.getElementById('einsatzMapInfo');
  const by = {}; let noPlace = 0;
  list.forEach(e => { const o = placeOf(e); if (!o) { noPlace++; return; } (by[o] = by[o] || []).push(e); });
  const geo = { ...(M.settings().geo || {}) };
  const todo = Object.keys(by).filter(o => !(o in geo));
  const detail = o => {
    const E = by[o], roles = {}; E.forEach(e => roles[e.rolle] = (roles[e.rolle] || 0) + 1);
    return { E, roles, main: Object.entries(roles).sort((a, b) => b[1] - a[1])[0][0], races: [...new Set(E.map(evName))] };
  };
  const txt = o => { const d = detail(o); return `${o} · ${d.E.length} tag${d.E.length > 1 ? 'e' : ''} · ${Object.entries(d.roles).map(([k, n]) => `${n}× ${k.toLowerCase()}`).join(', ')} · ${d.races.join(', ')}`; };
  const draw = () => {
    if (!document.body.contains(el)) return;
    const pts = Object.keys(by).filter(o => geo[o]).map(o => ({ o, p: proj(geo[o]), d: detail(o) }));
    const inside = pts.filter(x => inView(x.p)).sort((a, b) => b.d.E.length - a.d.E.length), out = pts.filter(x => !inView(x.p));
    el.innerHTML = `<svg viewBox="${VB.join(' ')}" role="img" aria-label="karte der einsätze">
      <path d="${CH_PATH}" class="ch-land"/>
      ${inside.map(x => { const c = ROLE_COL[x.d.main] || '#7E9FD6', r = 4 + 2.2 * Math.sqrt(x.d.E.length);
        return `<circle cx="${x.p[0].toFixed(1)}" cy="${x.p[1].toFixed(1)}" r="${r.toFixed(1)}" fill="${c}" fill-opacity=".6" stroke="${c}" stroke-width="1.2" data-o="${esc(x.o)}"><title>${esc(txt(x.o))}</title></circle>`; }).join('')}
    </svg>
    ${out.length ? `<div class="emap-aus">im ausland : ${out.map(x => `<span class="chip" data-o="${esc(x.o)}" style="border-color:${ROLE_COL[x.d.main] || '#7E9FD6'}">${esc(x.o.replace(/\s*\([^)]*\)/g, ''))} · ${x.d.E.length}</span>`).join(' ')}</div>` : ''}
    <p class="emap-sel meta"></p>`;
    el.querySelectorAll('[data-o]').forEach(n => n.onclick = () => { el.querySelector('.emap-sel').textContent = txt(n.dataset.o); });
  };
  const say = () => { if (info) info.textContent = `${Object.keys(by).length} orte · ${list.length} einsatztage${noPlace ? ` · ${noPlace} ohne ort` : ''}${todo.length ? ` · suche orte … (${todo.length})` : ''} · punktgrösse = anzahl tage · farbe = häufigste rolle (blau el · violett zm · rosa tm · grau am) · punkt antippen = details`; };
  draw(); say();
  if (geoBusy || !todo.length) return; geoBusy = true;
  while (todo.length) {
    const o = todo.shift(); geo[o] = await geocode(o); draw(); say();
    if (todo.length) await new Promise(r => setTimeout(r, 1100));
  }
  M.saveSettings({ geo }); geoBusy = false; say();
}

export function nettoMonat(ym) {
  const paid = fin().paid?.[ym];
  if (paid != null) return { v: paid, real: true };
  const r = monthRows(+ym.slice(0, 4)).find(x => x.ym === ym);
  return { v: r && r.L ? Math.max(0, netto(r.brutto)) : 0, real: false };
}
