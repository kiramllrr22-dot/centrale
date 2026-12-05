// finanzen : einsätze, pauschalen (gemäss einsatzreglement), lohn im vergleich zu 100 %.
// aucun montant dans le code : tarifs et salaire sont dans les réglages synchronisés (settings.finance).
import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, iso, today, todayIso, parseIso, toast } from '../util.js';
import { pieCard } from '../widgets.js';

const ROLLEN = ['EL', 'AU', 'ZM', 'TM', 'AM'];
const MONATE = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
const ui = { year: today().getFullYear(), month: null, edit: null, showCfg: false };
const chf = n => (Math.round(n * 100) / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const chf0 = n => Math.round(n).toLocaleString('de-CH');

/* ---------- réglages finance ---------- */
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
    ${list.map(e => `<tr><td class="num">${fmt(e.date)}</td><td>${esc(evName(e))}${e.ort ? ' · ' + esc(e.ort) : ''}</td><td>${esc(e.rolle)}</td><td>${e.dauer === 'halb' ? '½ tag' : 'ganzer tag'}${e.anreise ? ' + anreise' : ''}</td><td>${MONATE[+lohnmonat(e).slice(5) - 1]}</td>
      <td class="num">${isPauschalTag(e) || (e.betragFix != null && e.betragFix !== '') ? chf0(betrag(e)) : '<span class="warn" title="mo–do : stunden statt pauschale">stunden</span>'}</td>
      <td style="white-space:nowrap"><button class="ico" data-act="editEinsatz" data-id="${e.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="delEinsatz" data-id="${e.id}" aria-label="löschen">✕</button></td></tr>`).join('')}</table>` : `<p class="muted">${empty}</p>`}</div>`;
}

/* ---------- vues ---------- */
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
    const totalP = rows.reduce((a, r) => a + r.p, 0), withL = rows.filter(r => r.L && r.ym <= todayIso().slice(0, 7));
    const avg = withL.length ? withL.reduce((a, r) => a + r.pct, 0) / withL.length : null;
    const avgB = withL.length ? withL.reduce((a, r) => a + r.brutto, 0) / withL.length : null;
    const avgN = withL.length ? withL.reduce((a, r) => a + (f.paid?.[r.ym] ?? netto(r.brutto)), 0) / withL.length : null;
    const byRole = {}, byEvent = {};
    all.forEach(e => { const b = betrag(e); byRole[e.rolle] = (byRole[e.rolle] || 0) + b; byEvent[evName(e)] = (byEvent[evName(e)] || 0) + b; });
    const evColor = n => M.events().find(v => v.name === n)?.color;
    const cur = ui.month ? rows.find(r => r.ym === ui.month) : rows.find(r => r.ym === todayIso().slice(0, 7)) || null;
    const noCfg = !f.rates.length || !f.salaries.length;
    const suggestions = M.myEvents().filter(v => v.date && v.date <= todayIso() && v.date.startsWith(ui.year + '') && !db.all('einsatz').some(e => e.event === v.id));
    return `<h1 class="title">finanzen</h1><p class="subtitle">einsätze, pauschalen und lohn</p>
    ${noCfg ? `<p class="hint">zuerst tarife & lohn eintragen (unten), sonst bleiben die beträge auf 0.</p>` : ''}
    <div class="weeknav"><button class="btn small" data-act="yearMove" data-n="-1" aria-label="vorheriges jahr">‹</button><b>${ui.year}</b><button class="btn small" data-act="yearMove" data-n="1" aria-label="nächstes jahr">›</button></div>
    <div class="grid">
      <div class="card"><div class="stat num">${chf0(totalP)}</div><div class="stat-label">pauschalen ${ui.year} (chf)</div></div>
      <div class="card"><div class="stat num">${pad(all.length)}</div><div class="stat-label">einsatztage</div></div>
      <div class="card"><div class="stat num">${avg ? Math.round(avg * 100) + ' %' : '—'}</div><div class="stat-label">ø vom 100 %-lohn${withL.length ? ` · ${withL.length} monate` : ''}</div></div>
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
    <div style="margin-top:14px">${ui.showCfg || noCfg ? config() : '<button class="btn small" data-act="showCfg">tarife & lohn bearbeiten</button>'}</div>`;
  },
  actions: {
    yearMove(el, ctx) { ui.year += +el.dataset.n; ui.month = null; ctx.render(); },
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
    showCfg(el, ctx) { ui.showCfg = true; ctx.render(); },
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
      days.forEach((d, i) => db.put('einsatz', { ...(i ? {} : base), event: v.event || null, name: v.event ? '' : v.name.trim(), ort: v.ort.trim(), date: d, rolle: v.rolle, dauer: v.dauer, anreise: i === 0 && !!v.anreise, feiertag: !!v.feiertag, payMonth: v.payMonth || null, betragFix: i === 0 && v.betragFix !== '' && v.betragFix != null ? +v.betragFix : null }));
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
  inputs: { cfgPaste() { } },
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
/* ---------- carte des einsätze : leaflet + openstreetmap, lieux géocodés une fois (nominatim) et gardés dans settings.geo ---------- */
const ROLE_COL = { EL: '#7E9FD6', AU: '#7E9FD6', ZM: '#9A86C9', TM: '#D98DAE', AM: '#B8B2BE' };
const CC = { D: 'de', I: 'it', F: 'fr', AND: 'ad', A: 'at', CH: 'ch' };
let leaflet = null, geoBusy = false;
const loadLeaflet = () => leaflet || (leaflet = new Promise((ok, ko) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(l);
  const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; sc.onload = () => ok(window.L); sc.onerror = ko; document.head.appendChild(sc);
}));
const placeOf = e => (e.ort || M.evById(e.event)?.ort || '').trim();
async function geocode(ort) {
  const m = ort.match(/\(([A-Z]{1,3})\)\s*$/), q = ort.replace(/\([^)]*\)/g, '').replace(/\s+(SZ|ZH|BE|VD|VS|GE|GR|AG|SG|LU|TI|FR|NE)$/, ', $1').trim();
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=de&countrycodes=${m ? CC[m[1]] || 'ch' : 'ch,de,fr,it,at,ad'}&q=${encodeURIComponent(q)}`;
  try { const j = await (await fetch(url)).json(); return j[0] ? [+j[0].lat, +j[0].lon] : null; } catch { return null; }
}
async function drawMap(list) {
  const el = document.getElementById('einsatzMap'); if (!el) return;
  const info = document.getElementById('einsatzMapInfo');
  let L; try { L = await loadLeaflet(); } catch { if (info) info.textContent = 'karte nicht verfügbar (offline ?)'; return; }
  if (!document.body.contains(el) || el._map) return;
  const map = L.map(el, { scrollWheelZoom: false }).setView([46.8, 8.2], 7); el._map = map;
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© openstreetmap' }).addTo(map);
  const by = {}; let noPlace = 0;
  list.forEach(e => { const o = placeOf(e); if (!o) { noPlace++; return; } (by[o] = by[o] || []).push(e); });
  const geo = { ...(M.settings().geo || {}) }, pts = [];
  const add = (o, c) => {
    const E = by[o], roles = {}; E.forEach(e => roles[e.rolle] = (roles[e.rolle] || 0) + 1);
    const main = Object.entries(roles).sort((a, b) => b[1] - a[1])[0][0], races = [...new Set(E.map(evName))];
    L.circleMarker(c, { radius: 6 + 3 * Math.sqrt(E.length), color: ROLE_COL[main] || '#7E9FD6', fillColor: ROLE_COL[main] || '#7E9FD6', fillOpacity: .55, weight: 2 }).addTo(map)
      .bindPopup(`<b>${esc(o)}</b><br>${E.length} tag${E.length > 1 ? 'e' : ''} · ${Object.entries(roles).map(([k, n]) => `${n}× ${k.toLowerCase()}`).join(', ')}<br>${races.map(esc).join('<br>')}`);
    pts.push(c);
    if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 9 }); else map.setView(c, 9);
  };
  const todo = Object.keys(by).filter(o => !(o in geo));
  Object.keys(by).filter(o => geo[o]).forEach(o => add(o, geo[o]));
  const say = () => { if (info) info.textContent = `${Object.keys(by).length} orte · ${list.length} einsatztage${noPlace ? ` · ${noPlace} ohne ort` : ''}${todo.length ? ` · suche orte … (${todo.length})` : ''} · punktgrösse = anzahl tage · farbe = häufigste rolle (blau el · violett zm · rosa tm · grau am)`; };
  say();
  if (geoBusy || !todo.length) return; geoBusy = true;
  while (todo.length) {
    const o = todo.shift(), c = await geocode(o); geo[o] = c; if (c && document.body.contains(el)) add(o, c); say();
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
