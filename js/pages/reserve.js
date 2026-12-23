// reservenummern : combien de dossards de réserve imprimer pour une course (ouvert depuis stnr-produktion).
// kind `reserve` (un par event, id fixe) : seulement des totaux, jamais de participants. lecture et calculs : js/reserve.js
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, iso, todayIso, addDays, parseIso, toast } from '../util.js';
import * as C from '../reserve.js';

const ui = { id: null, tn: {}, imp: null, pick: new Set(), busy: false }; // imp = fichier lu, pas encore validé par kira
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const num = v => { const n = parseInt(v, 10); return isNaN(n) || n < 0 ? null : n; };
const has = v => v !== null && v !== undefined;

/* ---------- données ---------- */
const rid = evId => M.stableId('reserve|' + evId);
export const reserveOf = evId => db.get(rid(evId));
function guessPrev(e) { // même course l'année d'avant dans tide, sinon le même jour de semaine un an avant
  const W = s => (s || '').toLowerCase().split(/[^a-zà-ÿ]+/).filter(w => w.length >= 5), w = W(e.name), y = String(+e.date.slice(0, 4) - 1);
  return M.events().find(x => x.date?.startsWith(y) && W(x.name).some(k => w.includes(k)))?.date || C.shift(e.date, -364);
}
const prodOf = e => (e.ms || []).find(m => /stnr/i.test(m.label) && m.date)?.date || null;
function defFrist(e) { // réponse souhaitée : une dizaine de jours avant la production, jamais un week-end
  const p = prodOf(e); if (!p) return '';
  let d = addDays(parseIso(p), -11); while (d.getDay() % 6 === 0) d = addDays(d, -1);
  return iso(d) > todayIso() ? iso(d) : '';
}
function data() {
  const e = db.get(ui.id), S = M.settings().reserve || {}, y = e.date.slice(0, 4), k0 = (e.kontakte || []).find(k => k.name);
  const def = { event: e.id, titel: cap((e.name || '').replace(new RegExp(`\\s*(${y}|${y.slice(2)})$`), '')), anrede: k0 ? k0.name.split(' ')[0] : '', vorDatum: guessPrev(e), stand: todayIso(), standN: null, standV: null,
    printed: null, used: null, lauftag: null, ranges: [], pct: S.pct ?? 50, typ: S.typ || '', preis: S.preis ?? null, total: null, von: null, mode: 'all', cat: [], sex: [], curve: null, curveV: null, pts: [], lang: S.lang || 'de', frist: defFrist(e), fix: null };
  return { e, r: { ...def, ...(reserveOf(e.id) || {}) } };
}
function save(r) { db.put('reserve', { ...r, id: rid(r.event) }); }
function saveDef(patch) { M.saveSettings({ reserve: { ...(M.settings().reserve || {}), ...patch } }); }

const totalOf = r => has(r.total) ? r.total : C.propose(r.used, r.pct);
const rowsOf = r => r.mode === 'all' ? [{ k: 'all', used: r.used, printed: r.printed, n: null }] : r[r.mode];
// lignes avec le nombre à imprimer et la plage de numéros
function parts(r) {
  const T = totalOf(r) || 0, rows = rowsOf(r), n = r.mode === 'all' ? [T] : C.share(T, rows); let a = r.von;
  return rows.map((x, i) => { const o = { ...x, i, auto: !has(x.n), n: n[i], a: null, b: null }; if (has(a) && n[i] > 0) { o.a = a; o.b = a + n[i] - 1; a += n[i]; } return o; });
}
const LBL = { de: { all: 'Allgemeine Reserve', w: 'Frauen', m: 'Männer', x: 'Ohne Angabe' }, fr: { all: 'Réserve générale', w: 'Femmes', m: 'Hommes', x: 'Sans indication' } };
const label = (x, lang) => x.k ? LBL[lang][x.k] : cap(x.name) || '—';

/* ---------- fichiers → totaux ---------- */
const resRanges = r => r.ranges.filter(g => g.res);
function fromRanges(r) {
  const G = resRanges(r); if (!r.ranges.length) return;
  r.printed = G.length ? G.reduce((a, g) => a + g.printed, 0) : null; r.used = G.length ? G.reduce((a, g) => a + g.used, 0) : null;
  r.von = G.length ? Math.min(...G.map(g => g.von)) : null;
  // plusieurs noms = une ligne par nom (même nom = regroupés)
  const by = new Map(); G.forEach(g => { const k = g.name || 'ohne bemerkung', x = by.get(k) || { name: k, used: 0, printed: 0, n: null }; x.used += g.used; x.printed += g.printed; by.set(k, x); });
  if (by.size > 1) { r.cat = [...by.values()]; r.mode = 'cat'; }
}
function applyTn(r, e) {
  const { alt, neu } = ui.tn;
  if (alt) {
    const s = ui.tn.altS = C.tnStats(alt, r.vorDatum, resRanges(r)); r.curveV = s.curve.length ? s.curve : null;
    if (s.found) {
      if (s.raceDay !== null) r.lauftag = s.raceDay;
      if (s.cat.length && !r.cat.some(c => has(c.printed))) r.cat = s.cat.map(([name, used]) => ({ name, used, printed: null, n: null }));
      if (s.sex) r.sex = ['w', 'm', 'x'].filter(k => k !== 'x' || s.sex.x).map(k => ({ k, used: s.sex[k], printed: null, n: null }));
    }
  }
  if (neu) {
    const s = ui.tn.neuS = C.tnStats(neu, e.date); r.curve = s.curve.length ? s.curve : null; r.standN = s.n; if (ui.tn.neuStand) { r.stand = ui.tn.neuStand; ui.tn.neuStand = null; }
  }
  sameDay(r, e);
}
function sameDay(r, e) { if (r.curveV) r.standV = C.at(r.curveV, C.daysBefore(e.date, r.stand)) ?? 0; }
function point(r) { // sans fichier : chaque stand saisi devient un point de la courbe
  if (has(r.standN) || has(r.standV)) r.pts = [...r.pts.filter(p => p.date !== r.stand), { date: r.stand, now: r.standN, prev: r.standV }].sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- courbe (page et pdf) ---------- */
const TX = {
  de: { prod: 'Produktion', race: 'Rennen', diff: y => `Unterschied zu ${y}`, loc: 'de-CH' },
  fr: { prod: 'Production', race: 'Course', diff: y => `d’écart avec ${y}`, loc: 'fr-CH' },
};
const sgn = d => d > 0 ? '+' + d : d < 0 ? '−' + -d : '±0';
function chart(r, e, lang) {
  const T = TX[lang], race = e.date, bs = Math.max(0, C.daysBefore(race, r.stand)), yN = race.slice(0, 4), yV = r.vorDatum.slice(0, 4);
  const pt = k => r.pts.filter(p => has(p[k])).map(p => [C.daysBefore(race, p.date), p[k]]);
  const file = { now: !!r.curve, prev: !!r.curveV };
  let now = (r.curve || pt('now')).filter(p => p[0] >= bs), prev = (r.curveV || pt('prev')).filter(p => p[0] >= 0);
  if (Math.max(now.length, prev.length) < 2) return '';
  const max = Math.min(Math.max(120, bs + 60), Math.max(...now.map(p => p[0]), ...prev.map(p => p[0]))); if (max < 1) return '';
  const clip = (L, on) => { const v = on ? C.at(L, max) ?? 0 : null, k = L.filter(p => p[0] < max || !on && p[0] <= max); return on ? [[max, v], ...k] : k; };
  now = clip(now, file.now); prev = clip(prev, file.prev);
  if (file.now && has(r.standN)) { now = now.filter(p => p[0] > bs); now.push([bs, r.standN]); }
  const top = Math.max(1, ...now.map(p => p[1]), ...prev.map(p => p[1])), X = b => 30 + (1 - b / max) * 540, Y = n => 186 - n / top * 140, P = L => L.map(p => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
  const step = Math.max(7, Math.floor((max - bs) / 28) * 7);
  const ticks = file.now || file.prev ? [4, 3, 2, 1, 0].map(k => bs + k * step).filter(b => b <= max) : r.pts.map(p => C.daysBefore(race, p.date)).filter(b => b >= bs && b <= max).slice(-5);
  const val = (L, on, b) => on ? C.at(L, b) : L.find(p => p[0] === b)?.[1] ?? null;
  const day = b => parseIso(C.shift(race, -b)).toLocaleDateString(T.loc, { day: 'numeric', month: 'short' });
  const prod = prodOf(e), bp = prod ? C.daysBefore(race, prod) : null, last = now[now.length - 1], lv = prev[prev.length - 1];
  const t = (x, y, s, o = '') => `<text x="${x}" y="${y}" ${o}>${s}</text>`;
  let lastX = -99, diffs = 0;
  const axis = ticks.map(b => {
    const x = X(b); if (x - lastX < 56) return ''; lastX = x;
    const a = val(now, file.now, b), v = val(prev, file.prev, b), d = has(a) && has(v) ? a - v : null; if (d !== null) diffs++;
    return t(x, 206, day(b), 'text-anchor="middle" font-size="13" class="g"') + (d === null ? '' : t(x, 228, sgn(d), `text-anchor="middle" font-size="15" font-weight="600" fill="${d >= 0 ? '#16803F' : '#CF2F6A'}"`));
  }).join('');
  return `<svg class="rs-chart" viewBox="0 0 650 234" width="100%" role="img" aria-label="${lang === 'de' ? 'Anmeldungen' : 'Inscriptions'} ${yN}, ${yV}">
    <line x1="30" y1="186" x2="570" y2="186" stroke="#B9B2BE"/>
    ${has(bp) && bp >= 0 && bp <= max ? `<line x1="${X(bp)}" y1="22" x2="${X(bp)}" y2="186" stroke="#8B8492" stroke-dasharray="4 4"/>${t(X(bp) - 6, 18, T.prod, `text-anchor="${X(bp) < 120 ? 'start' : 'end'}" font-size="13" class="g"`)}` : ''}
    ${prev.length > 1 ? `<polyline points="${P(prev)}" fill="none" stroke="#22A39F" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
    ${lv ? t(X(lv[0]) + 8, Y(lv[1]) + 5, yV, 'font-size="15" font-weight="600" fill="#13807C"') : ''}
    ${now.length > 1 ? `<polyline points="${P(now)}" fill="none" stroke="#3568E0" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` : ''}
    ${last ? `<circle cx="${X(last[0])}" cy="${Y(last[1])}" r="6" fill="#3568E0" stroke="#fff" stroke-width="2"/>${t(X(last[0]) + (X(last[0]) < 120 ? -6 : 6), Math.max(16, Y(last[1]) - 14), `${yN} : ${last[1]}`, `text-anchor="${X(last[0]) < 120 ? 'start' : 'end'}" font-size="16" font-weight="600" fill="#3568E0" class="halo"`)}` : ''}
    ${axis}${lastX < 510 ? t(570, 206, T.race, 'text-anchor="middle" font-size="13" class="g"') : ''}${diffs && lastX < 440 ? t(lastX + 28, 228, T.diff(yV), 'font-size="13" class="g"') : ''}</svg>`;
}

/* ---------- mail et pdf ---------- */
const dLong = (s, lang, year) => parseIso(s).toLocaleDateString(TX[lang].loc, { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
const sender = () => { const S = M.settings(); return S.reserve?.name || S.spesen?.name || ''; };
export function mail(r, e) {
  const T = totalOf(r), prod = prodOf(e), y = e.date.slice(0, 4), first = sender().split(' ')[0], cmp = has(r.standN) && r.standN > 0, L = r.lang, P = parts(r).filter(p => p.n > 0);
  const split = r.mode !== 'all' && P.length > 1 ? P.map(p => `- ${label(p, L)}: ${p.n}`.replace(': ', L === 'fr' ? ' : ' : ': ')).join('\n') : '';
  if (L === 'fr') return { b: `${r.titel} ${y} : dossards de réserve`, t: [`Salut ${r.anrede || '[prénom]'},`,
    `J’espère que tu vas bien ! ${prod ? `On imprime vos dossards le ${dLong(prod, L)}` : 'On va bientôt imprimer vos dossards'}, et je voulais voir avec toi combien de dossards de réserve vous aimeriez avoir.`,
    [r.used ? `L’année passée, ${has(r.printed) ? `vous en aviez ${r.printed} et ${r.used} ont été utilisés` : `${r.used} ont été utilisés`}${r.lauftag ? `, dont ${r.lauftag} le jour de la course` : ''}.` : '', cmp ? `Actuellement, vous avez ${r.standN} inscrits${has(r.standV) ? `, contre ${r.standV} au même moment l’année passée` : ''}.` : ''].filter(Boolean).join(' '),
    T ? `Du coup, je pensais à environ ${T} dossards de réserve${split ? ', répartis comme ça :\n' + split + '\n\n' : '. '}Qu’est-ce que tu en penses ? Si tu vois ça autrement, aucun problème :)` : '',
    `Je t’ai mis un petit récap en pièce jointe.${r.frist ? ` Si tu peux me redire d’ici au ${dLong(r.frist, L)}, ce serait super.` : ''} Je suis dispo par téléphone si nécessaire :)`,
    `Belle journée,\n${first}`].filter(Boolean).join('\n\n') };
  return { b: `${r.titel} ${y}: Reservenummern`, t: [`Hoi ${r.anrede || '[Vorname]'}`,
    `Ich hoffe, es geht dir gut! ${prod ? `Am ${dLong(prod, L)} produzieren wir eure Startnummern` : 'Bald produzieren wir eure Startnummern'}, und ich wollte mit dir schauen, wie viele Reservenummern ihr gerne hättet.`,
    [r.used ? `Letztes Jahr ${has(r.printed) ? `hattet ihr ${r.printed}, davon wurden ${r.used} gebraucht` : `wurden ${r.used} gebraucht`}${r.lauftag ? `, ${r.lauftag} am Lauftag` : ''}.` : '', cmp ? `Aktuell habt ihr ${r.standN} Anmeldungen${has(r.standV) ? `, letztes Jahr waren es zum gleichen Zeitpunkt ${r.standV}` : ''}.` : ''].filter(Boolean).join(' '),
    T ? `Ich hätte deshalb an etwa ${T} Reservenummern gedacht${split ? ', so aufgeteilt:\n' + split + '\n\n' : '. '}Was meinst du dazu? Wenn du es anders siehst, ist das kein Problem :)` : '',
    `Im Anhang findest du eine kleine Übersicht.${r.frist ? ` Wenn du mir bis am ${dLong(r.frist, L)} Bescheid geben könntest, wäre das super.` : ''} Bei Bedarf bin ich auch telefonisch erreichbar :)`,
    `Liebe Grüsse\n${first}`].filter(Boolean).join('\n\n') };
}
function bars(p, max, lang, yV, yN, w) {
  const px = n => Math.max(2, Math.round((n || 0) / max * w)), de = lang === 'de', before = has(p.used) || has(p.printed);
  return `<div class="rsb">${before ? `<div><i>${yV}</i><span class="bar2" style="width:${px(has(p.printed) ? p.printed : p.used)}px"><b style="width:${p.used ? px(p.used) : 0}px"></b></span><em>${[has(p.used) ? `${p.used} ${de ? 'gebraucht' : 'utilisés'}` : '', has(p.printed) ? `${p.printed} ${de ? 'gedruckt' : 'imprimés'}` : ''].filter(Boolean).join(de ? ', ' : ' sur ')}</em></div>` : ''}
    <div><i>${yN}</i><span class="bar3" style="width:${p.n ? px(p.n) : 0}px"></span><strong>${p.n} ${de ? 'zu drucken' : 'à imprimer'}</strong></div></div>`;
}
const barMax = P => Math.max(1, ...P.flatMap(p => [p.n, p.printed || 0, p.used || 0]));
export function sheet(r, e) {
  const L = r.lang, de = L === 'de', yN = e.date.slice(0, 4), yV = r.vorDatum.slice(0, 4), T = totalOf(r) || 0, P = parts(r).filter(p => p.n > 0 || p.used), max = barMax(P), prod = prodOf(e), d = has(r.printed) ? T - r.printed : null, svg = chart(r, e, L);
  const dd = has(r.standN) && has(r.standV) ? r.standN - r.standV : null, col = x => x >= 0 ? '#16803F' : '#CF2F6A', cost = has(r.preis) ? (T * r.preis).toFixed(2) : null;
  const calc = !has(r.total) && r.used ? (de ? `Berechnung: ${yV} gebrauchte Nummern + ${r.pct} %, aufgerundet auf den nächsten Zehner.` : `Calcul : dossards utilisés en ${yV} + ${r.pct} %, arrondi à la dizaine supérieure.`) : '';
  const price = cost ? (de ? `${T} Startnummern × CHF ${r.preis.toFixed(2)} = CHF ${cost}, nur die Startnummer${r.typ ? ` (${esc(r.typ)})` : ''}, ohne Chip und Konfektion.` : `${T} dossards × CHF ${r.preis.toFixed(2)} = CHF ${cost}, prix du dossard seul${r.typ ? ` (${esc(r.typ)})` : ''}, sans puce ni confection.`) : '';
  return `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><title>${esc(`${r.titel} ${yN} - ${de ? 'Reservenummern' : 'dossards de reserve'}`)}</title><style>
    @page{size:A4;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;background:#fff}
    body{color:#2B2733;font:17px/1.5 Charter,"Iowan Old Style","Palatino Linotype",Georgia,serif;font-variant-numeric:tabular-nums}
    .p{width:794px;min-height:1120px;margin:0 auto;display:flex;flex-direction:column;gap:${P.length > 4 ? 24 : 44}px;padding-bottom:44px}.p>*{margin:0 72px}
    header{margin:0!important;padding:40px 72px 32px;background:#E6EEFF}h1{margin:0;font-size:32px;line-height:1.2;font-weight:600;color:#1F3F94}header div{margin-top:4px;color:#3D4668}
    h2{margin:0;font-size:20px;font-weight:600;color:#1F3F94}.big{font-size:30px;font-weight:600;color:#2A56C4}.row{display:grid;grid-template-columns:180px 1fr;gap:14px;align-items:center;padding:${P.length > 4 ? 7 : 13}px 0;border-bottom:1px solid #E9E4EC;break-inside:avoid}
    .rows{margin-top:10px;border-top:1px solid #E9E4EC}.row b.n{font-size:16px;line-height:1.3;overflow-wrap:anywhere}.row small,.s{font-size:14px;color:#57515E}.s{font-size:15px;margin-top:12px}
    .rsb{display:flex;flex-direction:column;gap:${P.length > 4 ? 3 : 8}px;font-size:15px;line-height:1.35}.rsb>div{display:flex;align-items:center;gap:12px;white-space:nowrap}.rsb i{font-style:normal;width:36px;color:#57515E}.rsb em{font-style:normal;color:#57515E}.rsb strong{font-weight:600}
    .bar2,.bar3{display:block;flex:none;height:${P.length > 4 ? 13 : 20}px;border-radius:5px;overflow:hidden;background:#BFE9E6}.bar2 b{display:block;height:100%;background:#22A39F}.bar3{background:#3568E0}
    svg{display:block;margin-top:10px;font-family:inherit}svg .g{fill:#57515E}svg .halo{paint-order:stroke;stroke:#fff;stroke-width:4px}section{break-inside:avoid}footer{margin-top:auto!important;display:flex;justify-content:space-between;font-size:15px;color:#57515E}</style></head><body><div class="p">
    <header><h1>${esc(r.titel)} ${yN}</h1><div>${de ? 'Reservenummern und Anmeldungen, Stand' : 'Dossards de réserve et inscriptions, état au'} ${dLong(r.stand, L, true)}</div></header>
    <section><h2>${de ? 'Reservenummern' : 'Dossards de réserve'}</h2><div><span class="big">${T}</span> ${de ? 'vorgeschlagen' : 'proposés'}${d !== null ? `, <b style="color:${col(d)}">${sgn(d)}</b> ${de ? 'gegenüber' : 'par rapport à'} ${yV}` : ''}</div>
      <div class="rows">${P.map(p => `<div class="row"><div><b class="n">${esc(label(p, L))}</b>${has(p.a) ? `<br><small>${de ? `Nr. ${p.a} bis ${p.b}` : `n° ${p.a} à ${p.b}`}</small>` : ''}</div>${bars(p, max, L, yV, yN, 190)}</div>`).join('')}</div>
      ${calc || price ? `<div class="s">${[calc, price].filter(Boolean).join('<br>')}</div>` : ''}</section>
    ${has(r.standN) ? `<section><h2>${de ? 'Anmeldungen' : 'Inscriptions'}</h2><div><span class="big">${r.standN}</span> ${de ? 'Anmeldungen' : 'inscrits'}${dd !== null ? `, <b style="color:${col(dd)}">${sgn(dd)}</b> ${de ? `gegenüber ${yV} zum gleichen Zeitpunkt` : `par rapport à ${yV} au même moment`}` : ''}</div>${svg}</section>` : ''}
    <footer><span>${prod ? (de ? `Produktion am ${dLong(prod, L)}, Rennen am ${dLong(e.date, L, true)}` : `Production le ${dLong(prod, L)}, course le ${dLong(e.date, L, true)}`) : (de ? `Rennen am ${dLong(e.date, L, true)}` : `Course le ${dLong(e.date, L, true)}`)}</span><span>${esc([sender(), 'Datasport'].filter(Boolean).join(', '))}</span></footer></div></body></html>`;
}

/* ---------- page ---------- */
const inp = (k, v, o = '') => `<input data-change="rsSet" data-k="${k}" value="${esc(v ?? '')}" ${o}>`;
const nr = (k, v, o = '') => inp(k, v, `type="number" min="0" inputmode="numeric" ${o}`);
const line = (l, f, sub = '') => `<label class="rs-line"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span>${f}</label>`;
const COLS = { alt: [['datum', 'anmeldedatum'], ['stnr', 'startnummer'], ['kat', 'kategorie'], ['sex', 'geschlecht']], neu: [['datum', 'anmeldedatum']] };
// contrôle avant calcul : ce qui a été lu, à corriger puis à valider
function impCard(e, r) {
  const I = ui.imp, foot = `<div class="toolbar" style="margin:12px 0 0"><button class="btn primary" data-act="impOk">übernehmen</button><button class="btn" data-act="impX">abbrechen</button></div>`;
  if (I.w === 'bib') return `<div class="card rs-imp"><h2>gelesene bereiche prüfen</h2><p class="muted">kreuze an, was reserve war. namen kannst du ändern, gleicher name = zusammengezählt. erst mit « übernehmen » wird gerechnet.</p>
    <div class="rs-tab"><div class="rs-tr h"><span>reserve</span><span>bemerkung</span><span>bereich</span><span>gebraucht</span><span>gedruckt</span></div>
    ${I.rows.map((g, i) => `<div class="rs-tr"><input type="checkbox" data-change="impSet" data-i="${i}" data-f="res" ${g.res ? 'checked' : ''} aria-label="reserve"><input type="text" data-change="impSet" data-i="${i}" data-f="name" value="${esc(g.name)}" placeholder="ohne bemerkung" aria-label="bemerkung"><span>${g.von}–${g.bis}</span><input type="number" min="0" data-change="impSet" data-i="${i}" data-f="used" value="${g.used}" aria-label="gebraucht"><input type="number" min="0" data-change="impSet" data-i="${i}" data-f="printed" value="${g.printed}" aria-label="gedruckt"></div>`).join('')}</div>${foot}</div>`;
  const s = C.tnStats(I.tn, I.w === 'alt' ? I.date : e.date, resRanges(r));
  const info = [`${s.n} zeilen gelesen`, I.tn.map.datum >= 0 && s.ohneDatum ? `${s.ohneDatum} ohne lesbares datum` : '', I.w === 'alt' && I.tn.map.stnr >= 0 ? (resRanges(r).length ? `${s.found} mit reservenummer` : 'noch keine reservebereiche : bib statistic zuerst einlesen') : ''].filter(Boolean).join(' · ');
  return `<div class="card rs-imp"><h2>teilnehmer export ${I.w === 'alt' ? 'letztes jahr' : 'dieses jahr'} prüfen</h2><p class="muted">welche spalte ist was ? fehlt eine, lass « keine » stehen. erst mit « übernehmen » wird gerechnet.</p>
    <div class="fgrid">${COLS[I.w].map(([k, l]) => `<label>${l}<select data-change="impCol" data-c="${k}"><option value="-1">— keine —</option>${I.tn.cols.map(c => `<option value="${c.i}" ${I.tn.map[k] === c.i ? 'selected' : ''}>${esc(c.t)}</option>`).join('')}</select></label>`).join('')}
      <label>${I.w === 'alt' ? 'renndatum letztes jahr' : 'stand der liste'}<input type="date" data-change="impDate" value="${I.date}"></label></div>
    <p>${info}</p>${s.zuViele ? '<p class="warn">zu viele verschiedene werte bei « kategorie » : bitte andere spalte wählen, sonst wird sie ignoriert.</p>' : ''}
    ${I.tn.privat.length ? `<p class="muted">🔒 persönliche spalten ignoriert : ${esc(I.tn.privat.join(', '))}</p>` : ''}${foot}</div>`;
}
const MODES = [['all', 'allgemein'], ['cat', 'pro kategorie'], ['sex', 'nach geschlecht']];
function view() {
  const { e, r } = data(), T = totalOf(r), P = parts(r), max = barMax(P), sum = P.reduce((a, p) => a + p.n, 0), yN = e.date.slice(0, 4), yV = r.vorDatum.slice(0, 4), m = mail(r, e), S = M.settings().reserve || {}, d = has(r.printed) && T ? T - r.printed : null, svg = chart(r, e, 'de');
  const usedSum = r.mode === 'all' ? r.used : P.reduce((a, p) => a + (p.used || 0), 0);
  const file = (k, l, acc) => `<label class="btn small file">${l}<input type="file" accept="${acc}" data-change="${k}" hidden></label>`;
  return `<button class="btn small" data-act="rsBack">‹ stnr-produktion</button>
    <h1 class="title" style="margin-top:10px">reservenummern</h1><p class="subtitle">${esc(e.name)} · rennen ${e.date.split('-').reverse().join('.')}</p>
    ${ui.imp ? impCard(e, r) : ''}
    <div class="rs-grid"><div class="card rs-in">
      <h2>reserve ${yV}</h2>
      <div class="toolbar">${file('rsBib', ui.busy ? 'liest …' : 'bib statistic einlesen', '.pdf,.xlsx,.xls,.csv')}${file('rsTnAlt', `teilnehmer export ${yV}`, '.xlsx,.xls,.csv')}</div>
      ${line('renndatum ' + yV, inp('vorDatum', r.vorDatum, 'type="date"'))}
      ${r.ranges.length ? `<div class="rs-ranges"><small>als reserve gezählt : ${resRanges(r).map(g => `${esc(g.name) || 'ohne bemerkung'} (${g.von}–${g.bis})`).join(', ') || 'nichts'}</small><button class="linkish" data-act="impRe">bereiche ändern</button></div>` : ''}
      ${line('gedruckt', nr('printed', r.printed))}${line('gebraucht', nr('used', r.used))}${line('davon am lauftag', nr('lauftag', r.lauftag))}
      <h2>anmeldungen</h2>
      <div class="toolbar">${file('rsTnNeu', `teilnehmer export ${yN}`, '.xlsx,.xls,.csv')}</div>
      ${line('stand', inp('stand', r.stand, 'type="date"'))}${line('anmeldungen ' + yN, nr('standN', r.standN))}${line('anmeldungen ' + yV, nr('standV', r.standV), 'gleich viele tage vor dem rennen')}
      <p class="rs-hint">im teilnehmer export reichen diese spalten : anmeldedatum, startnummer, kategorie, geschlecht. alles andere vorher löschen. gespeichert werden nur summen. ohne datei : einfach von hand eintragen.</p>
    </div><div>
    <div class="card">
      <div class="rs-top"><div>${line('marge in %', nr('pct', r.pct, 'step="5"'))}</div><div>${line('erste nummer', nr('von', r.von))}</div><div class="rs-total">${line('total', nr('total', T, 'step="5"'), d !== null ? `<span style="color:${d >= 0 ? '#16803F' : '#CF2F6A'}">${sgn(d)}</span> gegenüber ${yV}` : '')}${has(r.total) ? `<button class="linkish" data-act="rsAuto">↺ vorschlag ${C.propose(r.used, r.pct) ?? ''}</button>` : ''}</div></div>
      <div class="filters rs-modes">${MODES.map(([k, l]) => `<button data-act="rsMode" data-m="${k}" class="${r.mode === k ? 'on' : ''}" aria-pressed="${r.mode === k}">${l}</button>`).join('')}</div>
      ${!T ? '<p class="muted">« gebraucht » eintragen oder die bib statistic einlesen, dann kommt der vorschlag.</p>' : ''}
      ${P.map(p => `<div class="rs-row ${r.mode === 'all' ? 'solo' : ''}">${r.mode === 'cat' ? `<input type="checkbox" data-act="rsPick" data-i="${p.i}" ${ui.pick.has(p.i) ? 'checked' : ''} aria-label="auswählen">` : ''}
        <div class="rs-name">${r.mode === 'cat' ? inp(`row.${p.i}.name`, p.name, 'type="text" aria-label="name"') : `<b>${label(p, 'de')}</b>`}<small>${has(p.a) ? `nr. ${p.a} bis ${p.b}` : ''}</small></div>
        ${bars(p, max, 'de', yV, yN, 110)}
        ${r.mode === 'all' ? '' : `<label class="rs-f"><small>gebraucht</small>${nr(`row.${p.i}.used`, p.used)}</label><label class="rs-f"><small>drucken${p.auto ? '' : ` <button class="linkish" data-act="rsFree" data-i="${p.i}" aria-label="wieder automatisch">↺</button>`}</small>${nr(`row.${p.i}.n`, p.n, `step="5" class="${p.auto ? '' : 'man'}"`)}</label>`}
        ${r.mode === 'cat' ? `<button class="ico" data-act="rsDel" data-i="${p.i}" aria-label="löschen">✕</button>` : ''}</div>`).join('')}
      ${r.mode === 'cat' ? `<div class="toolbar" style="margin:10px 0 0"><button class="btn small" data-act="rsAdd">+ kategorie</button><button class="btn small" data-act="rsMerge" ${ui.pick.size < 2 ? 'disabled' : ''}>ausgewählte zusammenlegen</button></div>` : ''}
      ${r.mode === 'sex' && !r.sex.length ? '<button class="btn small" data-act="rsSex">von hand eintragen</button>' : ''}
      ${r.mode !== 'all' && T && P.length && sum !== T ? `<p class="warn">summe ${sum}, total ${T}. <button class="linkish" data-act="rsSum">total auf ${sum} setzen</button></p>` : ''}
      ${r.mode !== 'all' && has(r.used) && P.length && usedSum !== r.used ? `<p class="muted" style="font-size:.85rem">${usedSum} von ${r.used} gebrauchten nummern sind aufgeteilt, das total stimmt trotzdem.</p>` : ''}
      ${svg ? `<h2 class="sec">anmeldungen</h2>${svg}` : ''}
    </div>
    <div class="card" style="margin-top:14px"><div class="toolbar"><label class="chk">sprache <select data-change="rsSet" data-k="lang"><option value="de" ${r.lang === 'de' ? 'selected' : ''}>deutsch</option><option value="fr" ${r.lang === 'fr' ? 'selected' : ''}>français</option></select></label>
        <button class="btn primary" data-act="rsPdf" ${T ? '' : 'disabled'}>pdf erstellen</button><button class="btn" data-act="rsCopy" data-w="b">betreff kopieren</button><button class="btn" data-act="rsCopy" data-w="t">mail kopieren</button></div>
      <details class="rs-more"><summary>angaben für mail und pdf</summary><div class="fgrid">
        <label>rennen${inp('titel', r.titel, 'type="text"')}</label><label>vorname kontakt${inp('anrede', r.anrede, 'type="text"')}</label><label>antwort bis${inp('frist', r.frist, 'type="date"')}</label>
        <label>startnummer-typ${inp('typ', r.typ, 'type="text" placeholder="typ 10 farbig"')}</label><label>preis pro stück (chf)${inp('preis', r.preis, 'type="number" min="0" step="0.05"')}</label><label>unterschrift<input type="text" data-change="rsName" data-k="name" value="${esc(S.name || sender())}"></label></div></details>
      <div class="mailp-prev"><b>${esc(m.b)}</b><pre>${esc(m.t)}</pre></div></div>
    <div class="card rs-fix" style="margin-top:14px">${line('definitiv entschieden', nr('fix', r.fix, `step="5" placeholder="${T || ''}"`), 'mit dem veranstalter · erscheint dann im werkzeug unter « auftrag »')}</div>
    </div></div>`;
}

// redessine sans perdre le champ où l'on est en train d'aller (tab)
function refresh(ctx) {
  setTimeout(() => {
    const a = document.activeElement, k = a?.dataset?.k, open = document.querySelector('.rs-more')?.open; ctx.render();
    const dt = document.querySelector('.rs-more'); if (dt && open) dt.open = true;
    if (k) { const n = document.querySelector(`[data-k="${k}"]`); n?.focus(); if (n?.type === 'number' || n?.type === 'text') n.select?.(); }
  });
}
const edit = (ctx, f) => { const { e, r } = data(); f(r, e); save(r); refresh(ctx); };
const leave = () => { ui.id = null; ui.tn = {}; ui.imp = null; ui.pick.clear(); };

async function readTn(w, file, ctx) {
  const id = ui.id;
  try {
    const tn = C.tnRead(await C.readTable(file)); if (ui.id !== id) return;
    if (!tn || !tn.rows.length) return toast('keine zeilen gefunden');
    ui.imp = { w, tn, date: w === 'alt' ? data().r.vorDatum : todayIso() }; ctx.render(); window.scrollTo(0, 0);
  } catch (x) { console.warn(x); toast('datei nicht lesbar'); }
}
export default {
  open(id) { leave(); ui.id = id; }, close: leave, active: () => !!ui.id && !!db.get(ui.id)?.date, render: view,
  actions: {
    impX(el, ctx) { ui.imp = null; ctx.render(); },
    impRe(el, ctx) { ui.imp = { w: 'bib', rows: data().r.ranges.map(g => ({ ...g })) }; ctx.render(); window.scrollTo(0, 0); },
    impOk(el, ctx) {
      const I = ui.imp; ui.imp = null;
      edit(ctx, (r, e) => {
        if (I.w === 'bib') { r.ranges = I.rows; r.cat = []; r.sex = []; r.mode = 'all'; r.lauftag = null; r.total = null; fromRanges(r); return applyTn(r, e); }
        ui.tn[I.w] = I.tn; if (I.w === 'alt') r.vorDatum = I.date; else ui.tn.neuStand = I.date;
        applyTn(r, e);
      });
    },
    rsBack(el, ctx) { leave(); ctx.render(); },
    rsMode(el, ctx) { ui.pick.clear(); edit(ctx, r => { r.mode = el.dataset.m; }); },
    rsAuto(el, ctx) { edit(ctx, r => { r.total = null; }); },
    rsSum(el, ctx) { edit(ctx, r => { r.total = parts(r).reduce((a, p) => a + p.n, 0); }); },
    rsFree(el, ctx) { edit(ctx, r => { r[r.mode][+el.dataset.i].n = null; }); },
    rsAdd(el, ctx) { edit(ctx, r => { r.cat = [...r.cat, { name: 'neue kategorie', used: null, printed: null, n: null }]; }); },
    rsDel(el, ctx) { ui.pick.clear(); edit(ctx, r => { r.cat = r.cat.filter((x, i) => i !== +el.dataset.i); }); },
    rsSex(el, ctx) { edit(ctx, r => { r.sex = ['w', 'm'].map(k => ({ k, used: null, printed: null, n: null })); }); },
    rsPick(el, ctx) { const i = +el.dataset.i; if (el.checked) ui.pick.add(i); else ui.pick.delete(i); ctx.render(); },
    rsMerge(el, ctx) {
      edit(ctx, r => {
        const S = r.cat.filter((x, i) => ui.pick.has(i)), add = k => S.some(x => has(x[k])) ? S.reduce((a, x) => a + (x[k] || 0), 0) : null, first = Math.min(...ui.pick);
        r.cat = r.cat.map((x, i) => i === first ? { name: S.map(y => y.name).join(', '), used: add('used'), printed: S.every(y => has(y.printed)) ? add('printed') : null, n: null } : x).filter((x, i) => i === first || !ui.pick.has(i));
      }); ui.pick.clear();
    },
    async rsCopy(el) { const { e, r } = data(), t = mail(r, e)[el.dataset.w]; try { await navigator.clipboard.writeText(t); toast(el.dataset.w === 'b' ? 'betreff kopiert ✿' : 'mail kopiert ✿'); } catch { prompt('kopieren :', t); } },
    rsPdf() {
      const { e, r } = data(), w = window.open('', '_blank'); if (!w) return toast('popup blockiert : bitte für tide erlauben');
      w.document.write(sheet(r, e)); w.document.close(); toast('im druckfenster « als pdf speichern » wählen'); setTimeout(() => { w.focus(); w.print(); }, 400);
    },
  },
  changes: {
    rsSet(el, ctx) {
      const k = el.dataset.k, v = el.value.trim();
      edit(ctx, (r, e) => {
        const row = k.match(/^row\.(\d+)\.(\w+)$/);
        if (row) { const x = r[r.mode][+row[1]]; x[row[2]] = row[2] === 'name' ? v : num(v); return; }
        if (k === 'vorDatum') {
          if (!v || v >= e.date) return; const dif = C.daysBefore(v, r.vorDatum); r.vorDatum = v;
          if (ui.tn.alt) return applyTn(r, e);
          if (r.curveV) { r.curveV = r.curveV.map(([b, n]) => [b + dif, n]); sameDay(r, e); } return;
        }
        if (k === 'stand') { if (!v) return; r.stand = v; if (!r.curve) { const p = r.pts.find(x => x.date === v); r.standN = p?.now ?? null; if (!r.curveV) r.standV = p?.prev ?? null; } return sameDay(r, e); }
        if (k === 'preis') { r.preis = v === '' ? null : Math.max(0, parseFloat(v.replace(',', '.')) || 0); saveDef({ preis: r.preis }); return; }
        if (['titel', 'anrede', 'frist', 'typ', 'lang'].includes(k)) { r[k] = v; if (k === 'typ' || k === 'lang') saveDef({ [k]: v }); return; }
        r[k] = num(v); if (k === 'pct') { r.pct = r.pct ?? 0; r.total = null; saveDef({ pct: r.pct }); }
        if (k === 'standN' || k === 'standV') point(r);
      });
    },
    rsName(el, ctx) { saveDef({ name: el.value.trim() }); refresh(ctx); },
    impSet(el, ctx) { const g = ui.imp.rows[+el.dataset.i], f = el.dataset.f; g[f] = f === 'res' ? el.checked : f === 'name' ? el.value.trim() : num(el.value) ?? 0; },
    impCol(el, ctx) { ui.imp.tn.map[el.dataset.c] = +el.value; ctx.render(); },
    impDate(el, ctx) { if (el.value) { ui.imp.date = el.value; ctx.render(); } },
  },
  files: {
    async rsBib(file, ctx) {
      const id = ui.id; ui.busy = true; ctx.render(); let rows = [];
      try { rows = /\.pdf$/i.test(file.name) ? await C.bibPdf(file) : C.bibTable(await C.readTable(file)); } catch (x) { console.warn(x); }
      ui.busy = false; if (ui.id !== id) return;
      if (rows.length) ui.imp = { w: 'bib', rows }; else toast('keine bereiche gefunden : bitte von hand eintragen');
      ctx.render(); window.scrollTo(0, 0);
    },
    rsTnAlt: (f, ctx) => readTn('alt', f, ctx),
    rsTnNeu: (f, ctx) => readTn('neu', f, ctx),
  },
};
