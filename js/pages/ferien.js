// zeit → cartes « kalender » (fériés + absences sur 12 mois, liste des fériés repliée dessous) et « brücken » (propositions de vacances)
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, today, todayIso, addDays, parseIso, mondayOf, hhmm, toast, vorOrtIch } from '../util.js';
import { importBlock } from './absenzimport.js';
import { STD_FEIERTAGE, datumIn, feiertagAm, bruecken } from '../feiertage.js';

const WT = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'];
const MON = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const ART = ['ferien', 'krank', 'feiertag', 'kompensation'];
const ui = { year: null, max: 10, all: false, open: false, off: 0, a: null, b: null }; // off = décalage du calendrier en mois · a, b = jours choisis
const n1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const tag = n => `${n1(n)} ${n === 1 ? 'tag' : 'tage'}`;
const wt = d => WT[parseIso(d).getDay()];
const span = (a, b) => a === b ? `${wt(a)} ${fmt(a)}` : `${wt(a)} ${fmt(a).slice(0, 5)} – ${wt(b)} ${fmt(b)}`;

/* ---------- feiertage ---------- */
function feierListe() {
  const fe = M.settings().feiertage, list = fe?.list || STD_FEIERTAGE, y0 = today().getFullYear();
  const cell = (f, y) => { const d = datumIn(f, y); if (!d) return '<td class="num muted">—</td>'; return `<td class="num ${['sa', 'so'].includes(wt(d)) ? 'muted' : ''}">${wt(d)} ${fmt(d).slice(0, 5)}</td>`; };
  return `<details ${ui.open ? 'open' : ''}><summary>feiertage anpassen <small class="muted">${fe ? `aktiv ab ${fmt(fe.ab)} · ${list.filter(f => f.on).length} angekreuzt` : 'noch nicht aktiv'}</small></summary>
    <form data-form="feierSave" id="feierForm">
      <div style="overflow-x:auto"><table class="entries"><tr><th>frei</th><th>feiertag</th><th>${y0}</th><th>${y0 + 1}</th><th>½ tag</th><th></th></tr>
      ${list.map(f => `<tr><td><input type="checkbox" name="on:${esc(f.k)}" ${f.on ? 'checked' : ''} aria-label="${esc(f.name)} frei"></td><td>${esc(f.name)}${f.info ? ` <small class="muted">${esc(f.info)}</small>` : ''}</td>${cell(f, y0)}${cell(f, y0 + 1)}
        <td><input type="checkbox" name="halb:${esc(f.k)}" ${f.halb ? 'checked' : ''} aria-label="${esc(f.name)} halber tag"></td><td>${f.eigen ? `<button type="button" class="ico" data-act="feierDel" data-k="${esc(f.k)}" aria-label="löschen">✕</button>` : ''}</td></tr>`).join('')}</table></div>
      <div class="add-row" style="margin-top:10px;align-items:center"><input type="text" name="neuName" placeholder="anderer freier tag (optional)" aria-label="name" style="flex:1 1 180px"><input type="date" name="neuDate" aria-label="datum"><label class="chk"><input type="checkbox" name="neuJahr"> jedes jahr</label><label class="chk"><input type="checkbox" name="neuHalb"> ½ tag</label></div>
      <div class="add-row" style="margin-top:10px;align-items:flex-end"><label class="mini">gilt ab<input type="date" name="ab" value="${esc(fe?.ab || todayIso())}" required></label><button class="btn primary">${fe ? 'speichern' : 'liste übernehmen'}</button></div>
      <p class="muted" style="font-size:.8rem;margin:6px 0 0">feiertage vor « gilt ab » zählen nicht : dein bisheriger saldo bleibt gleich. von hand eingetragene feiertage zählen nicht doppelt.</p>
    </form></details>`;
}
function readList(form) {
  const cur = M.settings().feiertage?.list || STD_FEIERTAGE;
  const list = cur.map(f => ({ ...f, on: form.elements['on:' + f.k].checked, halb: form.elements['halb:' + f.k].checked }));
  const name = form.neuName.value.trim(), date = form.neuDate.value;
  if (name && date) list.push({ k: 'x' + Date.now(), name, ...(form.neuJahr.checked ? { md: date.slice(5) } : { date }), on: true, halb: form.neuHalb.checked, eigen: true });
  return list;
}

/* ---------- kalender : fériés + absences ---------- */
const zwischen = (a, b) => { const out = []; for (let d = parseIso(a); iso(d) <= b; d = addDays(d, 1)) out.push(iso(d)); return out; };
const vorschau = { ab: todayIso(), list: STD_FEIERTAGE }; // fériés proposés, affichés en pointillé tant que la liste n'est pas validée
// jours de la sélection où une absence peut être ajoutée : jours ouvrables, sans férié entier ni absence (sauf ½ ferien, à compléter)
const offen = (days, abs) => days.filter(d => { const f = M.feiertag(d), a = abs[d]; return ![0, 6].includes(parseIso(d).getDay()) && !(f && !f.halb) && (!a || (a.art === 'ferien' && a.halb && !f)); });
function monat(m, abs, rennen) {
  const y = m.getFullYear(), mo = m.getMonth(), td = todayIso(), n = new Date(y, mo + 1, 0).getDate(), lead = (m.getDay() + 6) % 7, neu = !M.settings().feiertage;
  const cells = [...Array(n)].map((_, i) => {
    const d = iso(new Date(y, mo, i + 1)), we = (lead + i) % 7 > 4, f = neu ? feiertagAm(vorschau, d) : M.feiertag(d), a = we ? null : abs[d], R = rennen[d];
    const voll = f && !f.halb, k = voll ? 'fei' : a ? a.art : f ? 'fei' : '', halb = k && !voll && (a ? a.halb : true);
    const txt = [f && f.name + (f.halb ? ' ½' : ''), a && a.art + (a.halb ? ' ½' : ''), R && R.name].filter(Boolean).join(' · ');
    return `<button type="button" class="yc-d ${we ? 'we' : ''} ${k} ${halb ? 'halb' : ''} ${k === 'fei' && neu ? 'vor' : ''} ${d === td ? 'today' : ''} ${ui.a && d >= ui.a && d <= ui.b ? 'sel' : ''}" data-act="ycDay" data-d="${d}" title="${esc(txt)}" aria-label="${wt(d)} ${fmt(d)}${txt ? ' ' + esc(txt) : ''}">${i + 1}${R ? `<i style="background:${esc(R.color)}"></i>` : ''}</button>`;
  }).join('');
  return `<div class="yc-m"><b>${MON[mo]} <small class="muted">${y}</small></b><div class="yc-g">${['m', 'd', 'm', 'd', 'f', 's', 's'].map(x => `<span>${x}</span>`).join('')}${'<span></span>'.repeat(lead)}${cells}</div></div>`;
}
function auswahl(abs, rennen) {
  if (!ui.a) return '<p class="muted yc-panel">einen tag anklicken (und den letzten tag für mehrere), um etwas einzutragen, anzuschauen oder zu löschen.</p>';
  const days = zwischen(ui.a, ui.b), O = offen(days, abs), da = days.filter(d => abs[d]), kurz = d => fmt(d).slice(0, 5);
  const info = [...days.filter(d => M.feiertag(d)).map(d => `${kurz(d)} ${M.feiertag(d).name}${M.feiertag(d).halb ? ' ½' : ''}`), ...new Set(da.map(d => abs[d].art + (abs[d].halb ? ' ½' : ''))), ...new Set(days.filter(d => rennen[d]).map(d => rennen[d].name))];
  return `<div class="yc-panel"><b>${span(ui.a, ui.b)}</b>${info.length ? ` <span class="muted">${info.map(esc).join(' · ')}</span>` : ''}
    <div class="add-row" style="align-items:center">${O.length ? ART.map(a => `<button class="btn small" data-act="ycAdd" data-art="${a}">+ ${a}</button>`).join('') + '<label class="chk"><input type="checkbox" name="halb"> ½ tag</label>' : ''}
      ${da.length ? '<button class="btn small" data-act="ycDel">eintrag löschen</button>' : ''}<button class="ico" data-act="ycClear" aria-label="auswahl aufheben">✕</button></div></div>`;
}
export function kalenderCard() {
  const neu = !M.settings().feiertage, abs = absMap(), y0 = today().getFullYear(), m0 = today().getMonth() + ui.off, rennen = {}; // point = mes courses et mes einsätze
  M.myEvents().filter(e => e.date).forEach(e => zwischen(e.date, e.dateEnd > e.date ? e.dateEnd : e.date).forEach(d => { rennen[d] ||= { name: e.name + (vorOrtIch(e) ? '' : ' (nicht vor ort)'), color: e.color || '#B8B2BE' }; }));
  db.all('einsatz').filter(x => x.date).forEach(x => { const e = M.evById(x.event); rennen[x.date] ||= { name: e?.name || x.name || 'einsatz', color: e?.color || '#B8B2BE' }; });
  return `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">freie tage
      <span class="yc-nav"><button class="btn small" data-act="ycMove" data-n="-6" aria-label="früher">‹</button>${ui.off ? '<button class="btn small" data-act="ycMove" data-n="0">heute</button>' : ''}<button class="btn small" data-act="ycMove" data-n="6" aria-label="später">›</button></span></h2>
    ${neu ? '<div class="hint yc-neu">die feiertage (gestrichelt) zählen noch nicht. ab heute gelten lassen : <button class="btn small primary" form="feierForm">liste übernehmen</button></div>' : ''}
    ${auswahl(abs, rennen)}
    <div class="yc-ms">${[...Array(12)].map((_, i) => monat(new Date(y0, m0 + i, 1), abs, rennen)).join('')}</div>
    <div class="yc-leg muted"><span><i class="fei"></i>feiertag</span><span><i class="ferien"></i>ferien</span><span><i class="krank"></i>krank</span><span><i class="kompensation"></i>kompensation</span><span><i class="ferien halb"></i>½ tag</span><span><i class="dot"></i>rennen / einsatz</span></div>
    ${importBlock()}${feierListe()}</div>`;
}

/* ---------- brücken ---------- */
// jours de travail sur place : courses où j'y vais, einsätze (et l'arrivée la veille) → { date: nom }. sert aussi aux week-ends libres du resumen
const fuellen = (out, a, b, t) => { for (let d = parseIso(a); iso(d) <= b; d = addDays(d, 1)) out[iso(d)] = out[iso(d)] || t; };
export function vorOrtTage() {
  const out = {};
  M.myEvents().filter(e => e.date && vorOrtIch(e)).forEach(e => fuellen(out, e.date, e.dateEnd && e.dateEnd > e.date ? e.dateEnd : e.date, e.name));
  db.all('einsatz').filter(x => x.date).forEach(x => { const t = M.evById(x.event)?.name || x.name || 'einsatz'; fuellen(out, x.anreise ? iso(addDays(parseIso(x.date), -1)) : x.date, x.date, t); });
  return out;
}
// jours impossibles pour des vacances : travail sur place + périodes bloquées à la main
function gesperrt() {
  const out = vorOrtTage();
  (M.settings().ferienSperre || []).forEach(s => fuellen(out, s.von, s.bis, s.grund || 'gesperrt'));
  return out;
}
// à surveiller sans bloquer : semaines chargées (même règle que saison : course 2, termin 1, dès 4), termine et mes courses sans moi vor ort
function hinweisFn() {
  const load = {}, dates = [], add = (d, w) => { const k = iso(mondayOf(parseIso(d))); load[k] = (load[k] || 0) + w; };
  M.myEvents().filter(e => e.date).forEach(e => {
    add(e.date, 2); if (!vorOrtIch(e)) dates.push({ d: e.date, t: `rennen ${e.name}` });
    (e.ms || []).filter(m => m.date).forEach(m => { add(m.date, 1); dates.push({ d: m.date, t: `${m.label} ${e.name}` }); });
  });
  return (von, bis, nehmen) => [
    ...[...new Set(nehmen.map(d => iso(mondayOf(parseIso(d)))))].filter(w => load[w] >= 4).map(w => `volle woche ab ${fmt(w).slice(0, 5)}`),
    ...dates.filter(x => x.d >= von && x.d <= bis).sort((a, b) => a.d.localeCompare(b.d)).map(x => `${fmt(x.d).slice(0, 5)} ${x.t}`)];
}
const absMap = () => Object.fromEntries(M.absenzen().map(a => [a.date, a]));
function ctxNow(sperre = gesperrt()) {
  const rest = {};
  return { fei: M.feiertag, abs: absMap(), gesperrt: sperre, rest: y => rest[y] ??= M.ferienJahr(y).rest, ab: iso(addDays(today(), 1)), max: ui.max, hinweise: hinweisFn() };
}
// vacances à venir regroupées : jours posés reliés par des week-ends / fériés
function geplant() {
  const L = M.absenzen().filter(a => a.art === 'ferien' && a.date > todayIso()).sort((a, b) => a.date.localeCompare(b.date)), out = [];
  L.forEach(a => {
    const g = out.at(-1); let ok = !!g;
    if (g) for (let d = addDays(parseIso(g.bis), 1); iso(d) < a.date; d = addDays(d, 1)) { const f = M.feiertag(iso(d)); if (![0, 6].includes(d.getDay()) && (!f || f.halb)) { ok = false; break; } }
    if (ok) { g.bis = a.date; g.tage += M.ferienWert(a); } else out.push({ von: a.date, bis: a.date, tage: M.ferienWert(a) });
  });
  return out;
}
export function brueckenCard() {
  const fe = M.settings().feiertage, y0 = today().getFullYear(), y = ui.year || (today().getMonth() >= 9 ? y0 + 1 : y0);
  const head = `<h2 class="sec" style="margin-top:0">brücken <small>ferientage klug einsetzen</small></h2>`;
  if (!fe) return `<div class="card" style="margin-top:14px">${head}<p class="muted">zuerst oben die feiertage übernehmen, dann erscheinen hier die besten vorschläge.</p></div>`;
  const ctx = ctxNow(), L = bruecken(y, ctx), rest = M.ferienJahr(y).rest, show = ui.all ? L : L.slice(0, 8);
  // fériés sans proposition à cause d'une course ou d'une période bloquée
  const da = new Set(L.flatMap(p => p.fei)), weg = new Map();
  bruecken(y, { ...ctx, gesperrt: {} }).forEach(p => p.fei.filter(f => !da.has(f) && !weg.has(f)).forEach(f => {
    const g = Object.entries(ctx.gesperrt).filter(([d]) => d >= p.von && d <= p.bis).sort(); if (g.length) weg.set(f, `${g[0][1]} ${fmt(g[0][0]).slice(0, 5)}`); }));
  const sp = (M.settings().ferienSperre || []).map((s, i) => ({ ...s, i })).filter(s => s.bis >= todayIso()), plan = geplant();
  return `<div class="card" style="margin-top:14px">${head}
    <div class="add-row" style="align-items:center"><span class="filters" style="margin:0">${[y0, y0 + 1].map(v => `<button class="${v === y ? 'on' : ''}" data-act="brYear" data-y="${v}">${v}</button>`).join('')}</span>
      <label class="chk">höchstens <select data-change="brMax" aria-label="ferientage pro vorschlag">${[1, 5, 10, 15].map(v => `<option ${v === ui.max ? 'selected' : ''}>${v}</option>`).join('')}</select> ferientage am stück</label>
      <span class="muted">${tag(rest)} übrig für ${y}</span></div>
    ${show.map(p => `<div class="br-row"><div><b>${tag(p.tage)} ferien → ${p.frei} tage frei</b> <span class="num">${span(p.von, p.bis)}</span>
        <div class="muted" style="font-size:.85rem">${esc(p.fei.join(' + '))} · ferien am ${p.nehmen.map(d => `${wt(d)} ${fmt(d).slice(0, 5)}`).join(', ')}</div>
        ${p.hinweise.length ? `<div class="warn" style="font-size:.85rem">⚠ ${p.hinweise.slice(0, 4).map(esc).join(' · ')}${p.hinweise.length > 4 ? ` · +${p.hinweise.length - 4}` : ''}</div>` : ''}</div>
      <button class="btn small" data-act="brAdd" data-days="${p.nehmen.join(',')}">+ ferien</button></div>`).join('') || `<p class="muted">${rest <= 0 ? 'keine ferientage mehr übrig für dieses jahr.' : 'keine lohnende brücke gefunden.'}</p>`}
    ${L.length > 8 ? `<button class="btn small" data-act="brAll">${ui.all ? 'weniger' : `alle ${L.length} zeigen`}</button>` : ''}
    ${weg.size ? `<p class="muted" style="font-size:.85rem">nicht möglich : ${[...weg].map(([f, g]) => `${esc(f)} (${esc(g)})`).join(' · ')}</p>` : ''}
    ${plan.length ? `<h3 class="br-h">schon geplant</h3>${plan.map(g => `<div class="ah-row"><span class="num">${span(g.von, g.bis)}</span><small class="muted">${tag(g.tage)}</small><button class="ico" style="margin-left:0" data-act="brDel" data-von="${g.von}" data-bis="${g.bis}" aria-label="ferien löschen">✕</button></div>`).join('')}` : ''}
    <h3 class="br-h">gesperrte zeiten</h3>${sp.map(s => `<div class="ah-row"><span class="num">${span(s.von, s.bis)}${s.grund ? ' · ' + esc(s.grund) : ''}</span><button class="ico" data-act="spDel" data-i="${s.i}" aria-label="löschen">✕</button></div>`).join('')}
    <form data-form="spAdd" class="add-row" style="margin-top:6px"><input type="date" name="von" required aria-label="von"><input type="date" name="bis" aria-label="bis (optional)"><input type="text" name="grund" placeholder="grund (optional)" aria-label="grund" style="flex:1 1 140px"><button class="btn small">+ sperren</button></form>
    <p class="muted" style="font-size:.8rem;margin:8px 0 0">deine rennen vor ort und einsätze sind automatisch gesperrt. ⚠ = volle woche, termin oder rennen ohne dich vor ort in dieser zeit.</p></div>`;
}

export const actions = {
  ycMove(el, ctx) { ui.off = +el.dataset.n ? ui.off + +el.dataset.n : 0; ctx.render(); },
  // 1er clic = un jour, 2e clic = jusqu'à ce jour, clic suivant = nouvelle sélection
  ycDay(el, ctx) {
    const d = el.dataset.d;
    if (ui.a && ui.a === ui.b && d !== ui.a) [ui.a, ui.b] = [ui.a, d].sort(); else if (ui.a === d && ui.b === d) ui.a = ui.b = null; else ui.a = ui.b = d;
    ctx.render();
  },
  ycClear(el, ctx) { ui.a = ui.b = null; ctx.render(); },
  ycAdd(el, ctx) {
    const abs = absMap(), art = el.dataset.art, halb = !!el.closest('.yc-panel').querySelector('[name=halb]')?.checked; let n = 0;
    offen(zwischen(ui.a, ui.b), abs).forEach(d => {
      if (abs[d]) { if (art !== 'ferien' || halb) return; db.put('absenz', { ...abs[d], halb: false }); } // ½ ferien complété
      else db.put('absenz', { date: d, art, halb: halb || (art === 'ferien' && !!M.feiertag(d)?.halb) });
      n++;
    });
    ui.a = ui.b = null; // sinon le clic suivant prolongerait la période
    toast(n ? `${n} × ${art} eingetragen` : 'nichts eingetragen (schon vorhanden)'); ctx.render();
  },
  ycDel(el, ctx) {
    const L = M.absenzen().filter(a => a.date >= ui.a && a.date <= ui.b);
    if (L.length > 1 && !confirm(`${L.length} einträge löschen ?`)) return;
    L.forEach(a => db.del(a.id)); ui.a = ui.b = null; ctx.render();
  },
  feierDel(el, ctx) { const list = readList(el.form).filter(f => f.k !== el.dataset.k); M.saveSettings({ feiertage: { ...M.settings().feiertage, list } }); ui.open = true; ctx.render(); },
  brYear(el, ctx) { ui.year = +el.dataset.y; ui.all = false; ctx.render(); },
  brAll(el, ctx) { ui.all = !ui.all; ctx.render(); },
  brAdd(el, ctx) {
    const abs = absMap(), days = el.dataset.days.split(',');
    days.forEach(d => db.put('absenz', abs[d] ? { ...abs[d], halb: false } : { date: d, art: 'ferien', halb: !!M.feiertag(d)?.halb }));
    toast(`${days.length} ferientag(e) eingetragen`); ctx.render();
  },
  brDel(el, ctx) {
    if (!confirm('diese geplanten ferien löschen ?')) return;
    M.absenzen().filter(a => a.art === 'ferien' && a.date >= el.dataset.von && a.date <= el.dataset.bis).forEach(a => db.del(a.id)); ctx.render();
  },
  spDel(el, ctx) { M.saveSettings({ ferienSperre: (M.settings().ferienSperre || []).filter((_, i) => i !== +el.dataset.i) }); ctx.render(); },
};
export const forms = {
  feierSave(form, ctx) {
    if (!!form.neuName.value.trim() !== !!form.neuDate.value) { toast('für den anderen freien tag name und datum eingeben'); return; }
    const vor = M.ueberSaldo(); ui.open = false; M.saveSettings({ feiertage: { ab: form.ab.value, list: readList(form) } });
    const diff = vor == null ? 0 : M.ueberSaldo() - vor;
    toast(Math.abs(diff) < 1 / 120 ? 'feiertage gespeichert · saldo unverändert' : `feiertage gespeichert · saldo ${diff > 0 ? '+' : '−'}${hhmm(Math.abs(diff))}`, 5000); ctx.render();
  },
  spAdd(form, ctx) {
    const von = form.von.value, bis = form.bis.value > von ? form.bis.value : von;
    M.saveSettings({ ferienSperre: [...(M.settings().ferienSperre || []), { von, bis, grund: form.grund.value.trim() }].sort((a, b) => a.von.localeCompare(b.von)) }); ctx.render();
  },
};
export const changes = { brMax(el, ctx) { ui.max = +el.value; ctx.render(); } };
