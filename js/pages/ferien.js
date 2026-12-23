// zeit → cartes « feiertage » (liste à valider) et « brücken » (propositions de vacances)
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, today, todayIso, addDays, parseIso, mondayOf, hhmm, toast, vorOrtIch } from '../util.js';
import { STD_FEIERTAGE, datumIn, bruecken } from '../feiertage.js';

const WT = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'];
const ui = { year: null, max: 10, all: false, open: false };
const n1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const tag = n => `${n1(n)} ${n === 1 ? 'tag' : 'tage'}`;
const wt = d => WT[parseIso(d).getDay()];
const span = (a, b) => a === b ? `${wt(a)} ${fmt(a)}` : `${wt(a)} ${fmt(a).slice(0, 5)} – ${wt(b)} ${fmt(b)}`;

/* ---------- feiertage ---------- */
export function feierCard() {
  const fe = M.settings().feiertage, list = fe?.list || STD_FEIERTAGE, y0 = today().getFullYear();
  const cell = (f, y) => { const d = datumIn(f, y); if (!d) return '<td class="num muted">—</td>'; return `<td class="num ${['sa', 'so'].includes(wt(d)) ? 'muted' : ''}">${wt(d)} ${fmt(d).slice(0, 5)}</td>`; };
  return `<details class="card" style="margin-top:14px" ${!fe || ui.open ? 'open' : ''}><summary><b>feiertage</b> <small class="muted">${fe ? `aktiv ab ${fmt(fe.ab)} · ${list.filter(f => f.on).length} angekreuzt` : 'noch nicht aktiv'}</small></summary>
    ${fe ? '' : '<p class="hint">vorschlag für den kanton solothurn. es zählt die liste aus odoo oder vom hr : bitte vergleichen, anpassen und übernehmen. vorher wird nichts gerechnet.</p>'}
    <form data-form="feierSave">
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

/* ---------- brücken ---------- */
// jours impossibles : courses où j'y vais, einsätze (et l'arrivée la veille), périodes bloquées à la main
function gesperrt() {
  const out = {}, put = (a, b, t) => { for (let d = parseIso(a); iso(d) <= b; d = addDays(d, 1)) out[iso(d)] = out[iso(d)] || t; };
  M.myEvents().filter(e => e.date && vorOrtIch(e)).forEach(e => put(e.date, e.dateEnd && e.dateEnd > e.date ? e.dateEnd : e.date, e.name));
  db.all('einsatz').filter(x => x.date).forEach(x => { const t = M.evById(x.event)?.name || x.name || 'einsatz'; put(x.anreise ? iso(addDays(parseIso(x.date), -1)) : x.date, x.date, t); });
  (M.settings().ferienSperre || []).forEach(s => put(s.von, s.bis, s.grund || 'gesperrt'));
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
  const ctx = ctxNow(), L = bruecken(y, ctx), rest = M.ferienJahr(y).rest, show = ui.all ? L : L.slice(0, 6);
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
    ${L.length > 6 ? `<button class="btn small" data-act="brAll">${ui.all ? 'weniger' : `alle ${L.length} zeigen`}</button>` : ''}
    ${weg.size ? `<p class="muted" style="font-size:.85rem">nicht möglich : ${[...weg].map(([f, g]) => `${esc(f)} (${esc(g)})`).join(' · ')}</p>` : ''}
    ${plan.length ? `<h3 class="br-h">schon geplant</h3>${plan.map(g => `<div class="ah-row"><span class="num">${span(g.von, g.bis)}</span><small class="muted">${tag(g.tage)}</small><button class="ico" style="margin-left:0" data-act="brDel" data-von="${g.von}" data-bis="${g.bis}" aria-label="ferien löschen">✕</button></div>`).join('')}` : ''}
    <h3 class="br-h">gesperrte zeiten</h3>${sp.map(s => `<div class="ah-row"><span class="num">${span(s.von, s.bis)}${s.grund ? ' · ' + esc(s.grund) : ''}</span><button class="ico" data-act="spDel" data-i="${s.i}" aria-label="löschen">✕</button></div>`).join('')}
    <form data-form="spAdd" class="add-row" style="margin-top:6px"><input type="date" name="von" required aria-label="von"><input type="date" name="bis" aria-label="bis (optional)"><input type="text" name="grund" placeholder="grund (optional)" aria-label="grund" style="flex:1 1 140px"><button class="btn small">+ sperren</button></form>
    <p class="muted" style="font-size:.8rem;margin:8px 0 0">deine rennen vor ort und einsätze sind automatisch gesperrt. ⚠ = volle woche, termin oder rennen ohne dich vor ort in dieser zeit.</p></div>`;
}

export const actions = {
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
