import * as db from '../db.js';
import * as M from '../model.js';
import { $, local, esc, fmt, iso, addDays, today, todayIso, mondayOf, hhmm, pad, parseDuration, shortOdoo, shortTask, download, toast, INTERN } from '../util.js';
import { eggSVG, eggText, pieCard, dinoOf, parkHTML } from '../widgets.js';

const ui = { monday: null, editEntry: null, again: false, view: local.get('zeitView', 'kalender'), day: null };
const WD = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'];

// valeur d'option : "p:<projet odoo>" ou "e:<id event sans projet>"
export function projectSelect(name, cur, curEvent) {
  const evNoOdoo = M.myEvents().filter(e => !e.odoo && (!e.date || e.date >= iso(addDays(today(), -30))));
  const opts = M.projectOptions();
  const evProjects = new Set(M.myEvents().map(e => e.odoo).filter(Boolean));
  const serProjects = new Set(M.series().map(x => x.odoo).filter(Boolean));
  const val = cur ? 'p:' + cur : curEvent ? 'e:' + curEvent : 'p:' + INTERN;
  const o = (v, l) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`;
  return `<span class="psel"><input type="search" placeholder="projekt suchen …" data-input="projFilter" aria-label="projekt suchen"><select name="${name}" aria-label="projekt">
    ${o('p:' + INTERN, 'intern')}
    ${serProjects.size ? `<optgroup label="serien · allgemein">${[...serProjects].map(p => o('p:' + p, (M.serieForProject(p)?.name || '') + ' · gesamt')).join('')}</optgroup>` : ''}
    <optgroup label="meine events">${opts.filter(p => evProjects.has(p)).map(p => o('p:' + p, shortOdoo(p))).join('')}${evNoOdoo.map(e => o('e:' + e.id, e.name + ' (zu klassieren)')).join('')}</optgroup>
    <optgroup label="andere odoo-projekte">${opts.filter(p => p !== INTERN && !evProjects.has(p) && !serProjects.has(p)).sort((a, b) => (b.match(/(20\d\d)\s*$/) || [0, 0])[1] - (a.match(/(20\d\d)\s*$/) || [0, 0])[1] || shortOdoo(a).localeCompare(shortOdoo(b))).map(p => o('p:' + p, shortOdoo(p))).join('')}</optgroup>
  </select></span>`;
}
// heures de début et de fin → durée en heures (passe minuit si fin < début)
const spanH = (a, b) => { if (!a || !b) return null; const m = t => +t.slice(0, 2) * 60 + +t.slice(3, 5); let d = m(b) - m(a); if (d < 0) d += 1440; return d / 60; };

// recherche dans la liste des projets : n'importe quel mot, sans accents ni tirets (« sainte catherine » trouve « sainte-catherine »)
const norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-_.,]/g, ' ');
export function projFilter(el) {
  const sel = el.nextElementSibling, words = norm(el.value).split(/\s+/).filter(Boolean); let first = null;
  sel.querySelectorAll('option').forEach(o => { const ok = !words.length || words.every(w => norm(o.textContent + ' ' + o.value).includes(w)); o.hidden = !ok; if (ok && !first) first = o; });
  sel.querySelectorAll('optgroup').forEach(g => { g.hidden = ![...g.children].some(o => !o.hidden); });
  if (words.length && first) { sel.value = first.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
}
export function readProject(v) {
  if (v.startsWith('e:')) return { project: '', event: v.slice(2) };
  const project = v.slice(2);
  return { project, event: M.eventForProject(project)?.id || null };
}
const taskSelect = (name, cur) => `<select name="${name}" aria-label="aufgabe">${M.settings().odooTasks.map(t => `<option value="${esc(t)}" ${t === cur ? 'selected' : ''}>${esc(shortTask(t))}</option>`).join('')}</select>`;

export function runtimeStr() {
  const t = M.timer(); if (!t.running) return '00:00:00';
  const s = Math.max(0, Math.floor((Date.now() - t.start) / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

/* ---------- semaine en calendrier : un bloc par entrée (von–bis), couleur du projet ---------- */
const PAL = ['#7E9FD6', '#9A86C9', '#D98DAE', '#8FCBA0', '#E8B98A', '#86B6C9', '#E6C36A', '#B39DDB'];
function colorOf(e) {
  const p = M.projectOf(e), ev = (e.event && M.evById(e.event)) || M.eventForProject(p);
  if (ev?.color) return ev.color;
  if (!p || p === INTERN) return '#B8B2BE';
  let h = 0; for (const c of p) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PAL[h % PAL.length];
}
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
function weekCalendar(monday, days, wh) {
  const m0 = iso(monday), end = iso(addDays(monday, 7)), st = M.settings();
  const E = M.entries().filter(e => e.date >= m0 && e.date < end);
  const timed = E.filter(e => e.von && e.bis);
  let a = 7 * 60, b = 18 * 60;
  timed.forEach(e => { a = Math.min(a, Math.floor(mins(e.von) / 60) * 60); b = Math.max(b, Math.ceil((mins(e.bis) < mins(e.von) ? 1440 : mins(e.bis)) / 60) * 60); });
  const span = b - a, H = 46, y = m => (m - a) / 60 * H;
  const nU = Math.max(0, ...[...Array(days)].map((_, i) => E.filter(e => e.date === iso(addDays(monday, i)) && !(e.von && e.bis)).length)), uH = nU ? nU * 23 + 2 : 0;
  const hours = []; for (let m = a; m <= b; m += 60) hours.push(m);
  const cols = [...Array(days)].map((_, i) => {
    const d = iso(addDays(monday, i)), dayE = E.filter(e => e.date === d), h = wh[i];
    const untimed = dayE.filter(e => !(e.von && e.bis));
    const blocks = dayE.filter(e => e.von && e.bis).sort((p, q) => String(p.von).localeCompare(String(q.von))).map(e => {
      const s = mins(e.von), f = mins(e.bis) < s ? 1440 : mins(e.bis), c = colorOf(e), p = M.projectOf(e);
      const hpx = Math.max(18, y(f) - y(s) - 2), size = hpx < 34 ? 'xs' : hpx < 52 ? 'sm' : '';
      return `<button class="zk-block ${size}" data-act="editEntry" data-id="${e.id}" style="top:${y(s)}px;height:${hpx}px;--c:${c}" title="${esc(e.von)}–${esc(e.bis)} · ${esc(p ? shortOdoo(p) : 'zu klassieren')} · ${esc(shortTask(e.task))}${e.desc && e.desc !== '/' ? ' · ' + esc(e.desc) : ''}">
        <b>${esc(p ? shortOdoo(p) : '⚠ zu klassieren')}</b><span>${esc(shortTask(e.task))}</span><small>${esc(e.von)}–${esc(e.bis)}</small></button>`;
    }).join('');
    const ok = h >= st.dayTarget - 0.01;
    return `<div class="zk-col ${d === todayIso() ? 'today' : ''} ${ui.day === d ? 'sel' : ''}">
      <button class="zk-head" data-act="zDay" data-d="${d}"><b>${WD[i]} ${d.slice(8)}|${d.slice(5, 7)}</b><span class="num ${ok ? 'ok' : ''}">${hhmm(h)}</span><i style="width:${Math.min(100, h / st.dayTarget * 100)}%"></i></button>
      ${uH ? `<div class="zk-untimed" style="height:${uH}px">${untimed.map(e => `<button data-act="editEntry" data-id="${e.id}" style="--c:${colorOf(e)}" title="ohne uhrzeit">${esc(shortOdoo(M.projectOf(e) || '') || '⚠')} · ${hhmm(e.h)}</button>`).join('')}</div>` : ''}
      <div class="zk-body" style="height:${span / 60 * H}px">${hours.map(m => `<i class="zk-line" style="top:${y(m)}px"></i>`).join('')}${blocks}</div></div>`;
  }).join('');
  return `<div class="zk" style="--days:${days}"><div class="zk-axis"><div class="zk-head-sp"></div>${uH ? `<div style="height:${uH}px;font-size:.68rem;color:var(--gris);text-align:right;padding-right:4px">ohne zeit</div>` : ''}<div class="zk-body" style="height:${span / 60 * H}px">${hours.map(m => `<span style="top:${y(m)}px">${pad(m / 60)}:00</span>`).join('')}</div></div>${cols}</div>
    <p class="muted" style="font-size:.8rem;margin:8px 0 0">klick auf einen tag = nur seine einträge unten · klick auf einen block = bearbeiten · einträge ohne uhrzeit stehen oben im tag.</p>`;
}

/* ---------- überstunden ---------- */
const ART = ['ferien', 'krank', 'feiertag', 'kompensation'];
const sgn = h => (h < -0.005 ? '−' : '+') + hhmm(Math.abs(h));
// en jours de travail : « 2 tage + 1h12 »
export const inTagen = h => { const d = M.settings().dayTarget, a = Math.abs(h), n = Math.floor(a / d + 1e-6), r = a - n * d, sg = h < 0 ? '−' : ''; if (!n) return `${sg}${(a / d).toFixed(1).replace('.', ',')} arbeitstag`; return `${sg}${n} arbeitstag${n > 1 ? 'e' : ''}${r >= 1 / 60 ? ' + ' + hhmm(r) : ''}`; };
// semaines où l'objectif a été atteint (heures saisies), de la plus ancienne à la plus récente
// id odoo de la tâche dans ce projet (même nom de tâche dans chaque projet) ; null si odoo ne la connaît pas
function idOf(e) { const tx = M.settings().taskIdx, i = tx ? tx.titles.indexOf(e.task) : -1; return i < 0 ? null : (tx.p[M.projectOf(e)] || [])[i] || null; }
const kwOf = m => { const d = new Date(m + 'T12:00'), t = new Date(d); t.setDate(t.getDate() + 3); const y0 = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - y0) / 864e5 - 3 + ((y0.getDay() + 6) % 7)) / 7); };
// export de toute une année : feuilles « einträge », « wochen » (ist, soll, differenz, saldo) et « monate »
async function yearExport(year) {
  const XLSX = await import('../lib/xlsx.mjs');
  const st = M.settings(), u = st.ueber || {}, abs = {}; M.absenzen().forEach(a => { abs[a.date] = a; });
  const WD = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa'], h2 = h => Math.round(h * 100) / 100;
  const es = M.entries().filter(e => e.date.startsWith(year)).sort((a, b) => a.date.localeCompare(b.date) || String(a.von || '').localeCompare(String(b.von || '')));
  const rows = es.map(e => ({ Datum: e.date, Tag: WD[new Date(e.date + 'T12:00').getDay()], KW: kwOf(iso(mondayOf(new Date(e.date + 'T12:00')))), Projekt: M.projectOf(e) || 'zu klassieren', Aufgabe: e.task || '', Beschreibung: e.desc || '', Von: e.von || '', Bis: e.bis || '', Stunden: h2(e.h), Dauer: hhmm(e.h), 'In Odoo': e.exported ? 'ja' : 'nein' }));
  // jour par jour du 1er janvier à aujourd'hui (ou fin d'année) : ist / soll
  const work = {}; es.forEach(e => { work[e.date] = (work[e.date] || 0) + e.h; });
  const end = `${year}-12-31` < todayIso() ? `${year}-12-31` : todayIso();
  const weeks = {}, months = {};
  const start = es.length ? es[0].date : `${year}-01-01`; // soll seulement à partir de la 1re entrée de l'année
  for (let d = new Date(start + 'T12:00'); iso(d) <= end; d = addDays(d, 1)) {
    const k = iso(d), m = iso(mondayOf(d)), ym = k.slice(0, 7), sl = M.sollOf(k, abs), w = work[k] || 0;
    (weeks[m] = weeks[m] || { ist: 0, soll: 0 }).ist += w; weeks[m].soll += sl;
    (months[ym] = months[ym] || { ist: 0, soll: 0 }).ist += w; months[ym].soll += sl;
  }
  const saldoAt = d => u.start && d >= u.start ? M.ueberSaldo(d) : null;
  const wRows = Object.entries(weeks).sort().map(([m, x]) => { const sun = iso(addDays(new Date(m + 'T12:00'), 6)), s = saldoAt(sun < end ? sun : end); return { KW: kwOf(m), Montag: m, Ist: h2(x.ist), 'Soll (bis heute)': h2(x.soll), Differenz: h2(x.ist - x.soll), 'Ist (h:mm)': hhmm(x.ist), 'Saldo überstunden': s == null ? '' : h2(s) }; });
  const mRows = Object.entries(months).sort().map(([ym, x]) => ({ Monat: ym, Ist: h2(x.ist), Soll: h2(x.soll), Differenz: h2(x.ist - x.soll), 'Ist (h:mm)': hhmm(x.ist) }));
  const tot = mRows.reduce((a, x) => ({ ist: a.ist + x.Ist, soll: a.soll + x.Soll }), { ist: 0, soll: 0 });
  mRows.push({ Monat: 'total', Ist: h2(tot.ist), Soll: h2(tot.soll), Differenz: h2(tot.ist - tot.soll), 'Ist (h:mm)': hhmm(tot.ist) });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Einträge');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wRows), 'Wochen');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mRows), 'Monate');
  XLSX.writeFile(wb, `tide-zeiten-${year}.xlsx`);
  return rows.length;
}
function garden() {
  const st = M.settings(), by = {};
  M.entries().forEach(e => { const m = iso(mondayOf(new Date(e.date + 'T12:00'))); by[m] = (by[m] || 0) + e.h; });
  return Object.entries(by).filter(([, h]) => h >= st.weekTarget).sort().map(([m, h]) => {
    const d = new Date(m + 'T12:00'), t = new Date(d); t.setDate(t.getDate() + 3); const y0 = new Date(t.getFullYear(), 0, 4);
    return { monday: m, h, extra: h - st.weekTarget, kw: 1 + Math.round(((t - y0) / 864e5 - 3 + ((y0.getDay() + 6) % 7)) / 7) };
  });
}
// ferien par année civile : jours ouvrables (lu–ve) notés « ferien » dans les absences ; ½ = 0,5. anspruch : settings.ferien { 'aaaa': jours } (défaut 20 = 4 wochen)
function ferienCard() {
  const fe = M.settings().ferien || {}, td = todayIso(), y0 = today().getFullYear();
  const days = M.absenzen().filter(a => a.art === 'ferien' && [1, 2, 3, 4, 5].includes(new Date(a.date + 'T12:00').getDay()));
  const n = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
  const row = y => {
    const ys = String(y), list = days.filter(a => a.date.startsWith(ys)), val = a => a.halb ? .5 : 1;
    const taken = list.filter(a => a.date <= td).reduce((s, a) => s + val(a), 0), plan = list.filter(a => a.date > td).reduce((s, a) => s + val(a), 0);
    const ans = fe[ys] ?? 20, left = ans - taken - plan;
    return `<tr><td><b>${ys}</b></td><td><input type="number" step=".5" min="0" value="${ans}" data-change="ferienAns" data-y="${ys}" aria-label="anspruch ${ys}" style="width:70px"></td><td class="num">${n(taken)}</td><td class="num">${n(plan)}</td><td class="num"><b class="${left < 0 ? 'warn' : ''}">${n(left)}</b></td></tr>`;
  };
  return `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">ferien <small>pro jahr, in arbeitstagen</small></h2>
    <table class="entries"><tr><th>jahr</th><th>anspruch</th><th>bezogen</th><th>geplant</th><th>übrig</th></tr>${row(y0)}${row(y0 + 1)}</table>
    <p class="muted" style="font-size:.8rem;margin:6px 0 0">zählt die abwesenheiten « ferien » mo–fr (½ tag = 0,5). wochenenden zählen nicht. 4 wochen = 20 tage (anpassbar pro jahr).</p></div>`;
}
function ueberCard() {
  const u = M.settings().ueber || {}, saldo = M.ueberSaldo();
  const mon = iso(mondayOf(today())), y = iso(addDays(today(), -1));
  const week = saldo == null || y < mon ? null : saldo - M.ueberSaldo(iso(addDays(mondayOf(today()), -1)));
  const abs = M.absenzen().filter(a => a.date >= iso(addDays(today(), -60))).sort((a, b) => b.date.localeCompare(a.date));
  return `<div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">überstunden <small>stand gestern abend</small></h2>
    <div class="grid-2"><div>
      ${saldo == null ? '<p class="hint">startdatum und übertrag eintragen (z.b. saldo laut letzter lohnabrechnung), dann rechnet centrale weiter.</p>'
        : `<div class="stat num" ${saldo < 0 ? 'style="color:#C0587E"' : ''}>${sgn(saldo)}</div><div class="stat-label">saldo · ${inTagen(saldo)}${week != null ? ` · diese woche ${sgn(week)}` : ''}</div>`}
      <form data-form="ueberCfg" class="add-row" style="margin-top:10px"><label class="mini">ab<input type="date" name="start" value="${esc(u.start || '')}" required></label>
        <label class="mini">übertrag (h)<input type="text" name="uebertrag" value="${u.uebertrag != null ? String(u.uebertrag) : ''}" placeholder="z.b. 12.5 oder -3"></label><button class="btn small">ok</button></form>
      <p class="muted" style="font-size:.8rem">soll : ${hhmm(M.settings().dayTarget)} pro tag mo–fr. wochenende = alles überstunden.</p></div>
    <div><form data-form="absenz" class="add"><div class="add-row"><input type="date" name="von" required aria-label="von"><input type="date" name="bis" aria-label="bis (optional)">
        <select name="art" aria-label="art">${ART.map(a => `<option>${a}</option>`).join('')}</select><label class="chk"><input type="checkbox" name="halb"> ½ tag</label><button class="btn small">+ abwesenheit</button></div></form>
      ${abs.slice(0, 12).map(a => `<div class="ah-row"><span class="num muted">${fmt(a.date)}</span><span>${esc(a.art)}${a.halb ? ' · ½' : ''}</span><button class="ico" data-act="absDel" data-id="${a.id}" aria-label="löschen">×</button></div>`).join('') || '<p class="muted" style="font-size:.85rem">ferien, krank, feiertage und kompensation (überstunden beziehen) hier eintragen.</p>'}</div></div></div>`;
}

export default {
  render() {
    const monday = ui.monday || mondayOf(today()), m0 = iso(monday), end = iso(addDays(monday, 7));
    const isThisWeek = m0 === iso(mondayOf(today()));
    const st = M.settings(), t = M.timer();
    const wh = M.weekHours(monday), total = wh.reduce((a, b) => a + b, 0);
    const days = wh[5] || wh[6] ? 7 : 5, max = Math.max(st.dayTarget + 1, ...wh);
    const list = M.entries().filter(e => e.date >= m0 && e.date < end && (!ui.day || e.date === ui.day)).sort((a, b) => b.date.localeCompare(a.date) || String(b.von || '').localeCompare(String(a.von || '')));
    const ed = ui.editEntry ? db.get(ui.editEntry) : null;
    const byProject = new Map(), byTask = new Map();
    list.forEach(e => {
      const p = M.projectOf(e), key = M.projectLabel(p);
      const color = p === INTERN ? '#B8B2BE' : !p ? '#E6C36A' : (M.evById(e.event) || M.eventForProject(p))?.color;
      byProject.set(key, { label: key, h: (byProject.get(key)?.h || 0) + e.h, color });
      byTask.set(shortTask(e.task), { label: shortTask(e.task), h: (byTask.get(shortTask(e.task))?.h || 0) + e.h });
    });
    const exportable = list.filter(e => M.projectOf(e) && e.task && !e.exported && (!M.settings().taskIdx || idOf(e)));
    const held = list.filter(e => !M.projectOf(e)).length;
    const noId = M.settings().taskIdx ? [...new Set(list.filter(e => M.projectOf(e) && e.task && !e.exported && !idOf(e)).map(e => `${shortOdoo(M.projectOf(e))} · ${shortTask(e.task)}`))] : [];

    return `<h1 class="title">zeit</h1><p class="subtitle">timer, woche und odoo-export</p>
    <div class="grid-2">
      <form class="card" data-form="timerForm">
        <h2 class="sec" style="margin-top:0">timer</h2>
        <div class="add-row">${projectSelect('proj', t.project, t.event)}${taskSelect('task', t.task)}</div>
        <input type="text" name="desc" value="${esc(t.desc)}" placeholder="beschreibung (optional)" aria-label="beschreibung" data-input="timerDesc" style="width:100%;margin-top:8px">
        <div class="runbar" style="margin-top:12px"><button type="button" class="play ${t.running ? 'running' : ''}" data-act="toggleTimer" aria-label="${t.running ? 'stopp' : 'start'}">${t.running ? '■' : '▶'}</button>
          <span class="runtime" id="runtime">${runtimeStr()}</span><span class="runlabel">${t.running ? 'läuft seit ' + new Date(t.start).toTimeString().slice(0, 5) : ''}</span></div>
      </form>
      <div class="card plant-card">
        <h2 class="sec" style="margin-top:0;width:100%">dein ei <small class="num">${hhmm(total)} / ${hhmm(st.weekTarget)}</small></h2>
        ${eggSVG(total / st.weekTarget, total - st.weekTarget, iso(monday))}
        <p class="muted" style="text-align:center;font-size:.9rem;margin:4px 0 0">${total >= st.weekTarget ? `ein ${dinoOf(iso(monday))[0]} ist geschlüpft${total - st.weekTarget >= 1 ? ` · +${Math.floor(total - st.weekTarget)} farn${total - st.weekTarget >= 2 ? 'e' : ''} für deine überstunden` : ''}` : `${eggText(total / st.weekTarget)} · noch ${hhmm(st.weekTarget - total)} bis zum schlüpfen`}</p>
      </div>
    </div>

    <div class="weeknav"><button class="btn small" data-act="weekMove" data-n="-1" aria-label="vorherige woche">‹</button>
      <b>woche ${fmt(m0)} – ${fmt(iso(addDays(monday, 6)))}</b>
      <button class="btn small" data-act="weekMove" data-n="1" aria-label="nächste woche" ${isThisWeek ? 'disabled' : ''}>›</button>
      ${isThisWeek ? '' : '<button class="btn small" data-act="weekNow">diese woche</button>'}</div>
    <div class="filters" style="margin:0 0 8px"><button class="${ui.view === 'kalender' ? 'on' : ''}" data-act="zView" data-v="kalender">kalender</button><button class="${ui.view === 'balken' ? 'on' : ''}" data-act="zView" data-v="balken">balken</button></div>
    ${ui.view === 'kalender' ? `<div class="card" style="overflow-x:auto">${weekCalendar(monday, days, wh)}</div>` : `<div class="card">
      <div class="week-bars" style="grid-template-columns:repeat(${days},1fr)">${wh.slice(0, days).map(h => `<div style="height:100%" title="${hhmm(h)}"><i style="height:${h / max * 100}%"></i><span class="target" style="bottom:${st.dayTarget / max * 100}%"></span></div>`).join('')}</div>
      <div class="week-lbl" style="grid-template-columns:repeat(${days},1fr)">${wh.slice(0, days).map((h, i) => `<span>${WD[i]} · ${hhmm(h)}</span>`).join('')}</div>
    </div>`}

    ${ueberCard()}${ferienCard()}
    <div class="grid-2 pies" style="margin-top:14px">${pieCard('projekte', [...byProject.values()])}${pieCard('aufgaben', [...byTask.values()])}</div>

    <h2 class="sec">${ed ? 'eintrag bearbeiten' : 'eintrag von hand'}</h2>
    <form class="card add" data-form="saveEntry">
      <div class="add-row">
        <input type="date" name="date" value="${esc(ed?.date || todayIso())}" aria-label="datum" required>
        ${projectSelect('proj', ed ? ed.project : INTERN, ed?.event)}${taskSelect('task', ed?.task)}
      </div>
      <div class="add-row"><input type="text" name="desc" value="${esc(ed?.desc || '')}" placeholder="beschreibung" aria-label="beschreibung">
        <span class="vonbis"><input type="time" name="von" value="${esc(ed?.von || '')}" aria-label="von" data-input="vonbis">–<input type="time" name="bis" value="${esc(ed?.bis || '')}" aria-label="bis" data-input="vonbis"></span>
        <input type="text" name="dur" value="${ed ? hhmm(ed.h) : ''}" placeholder="oder dauer, z.b. 1h30" aria-label="dauer" style="max-width:150px">
        ${ed ? '<button type="button" class="btn" data-act="cancelEntry">abbrechen</button>' : ''}<button class="btn primary">${ed ? 'speichern' : 'hinzufügen'}</button></div>
    </form>

    <h2 class="sec">einträge ${ui.day ? `· ${fmt(ui.day)} <small class="num">${hhmm(list.reduce((x, e) => x + e.h, 0))}</small> <button class="btn small" data-act="zDay" data-d="">ganze woche</button>` : `<small class="num">${hhmm(total)}</small>`}</h2>
    <div class="card" style="padding:6px 10px;overflow-x:auto">${list.length ? `<table class="entries"><tr><th>datum</th><th>projekt</th><th>aufgabe</th><th>beschreibung</th><th>dauer</th><th>odoo</th><th></th></tr>
      ${list.map(e => { const p = M.projectOf(e); return `<tr><td class="num">${fmt(e.date)}</td><td>${p ? esc(shortOdoo(p)) : '<span class="warn">⚠ zu klassieren</span>'}</td><td>${esc(shortTask(e.task))}</td><td>${esc(e.desc)}</td><td class="num">${e.von ? `<small class="muted">${e.von}–${e.bis}</small> ` : ''}${hhmm(e.h)}</td><td><button class="ico" data-act="toggleExp" data-id="${e.id}" title="${e.exported ? 'als nicht exportiert markieren' : 'als exportiert markieren'}">${e.exported ? '✓' : '○'}</button>${e.exported ? '' : M.settings().taskIdx && p && !idOf(e) ? '<span class="warn" title="diese aufgabe gibt es in diesem odoo-projekt nicht">⚠ aufgabe</span>' : ''}</td>
        <td style="white-space:nowrap"><button class="ico" data-act="editEntry" data-id="${e.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="delEntry" data-id="${e.id}" aria-label="löschen">✕</button></td></tr>`; }).join('')}
    </table>` : '<p class="muted">keine einträge in dieser woche.</p>'}</div>
    <div class="export-row">
      <button class="btn primary" data-act="export" ${exportable.length ? '' : 'disabled'}>odoo-export · ${exportable.length} einträge</button>
      <button class="btn small" data-act="allExp" data-v="0" title="alle angezeigten einträge wieder exportieren">alle ○</button><button class="btn small" data-act="allExp" data-v="1" title="alle angezeigten einträge als schon in odoo markieren">alle ✓</button>
      ${held ? `<span class="warn">${held} eintrag(e) zu klassieren werden zurückgehalten</span>` : ''}
    </div>
    ${noId.length ? `<p class="warn" style="font-size:.9rem">diese aufgabe gibt es im projekt in odoo nicht – zurückgehalten, bitte die aufgabe ändern : ${noId.map(esc).join(' · ')}</p>` : ''}
    <div class="add-row" style="margin-top:6px"><button class="btn small" data-act="yearExp" data-y="${m0.slice(0, 4)}">jahr ${m0.slice(0, 4)} exportieren (excel)</button>${m0.slice(0, 4) !== String(today().getFullYear()) ? '' : `<button class="btn small" data-act="yearExp" data-y="${today().getFullYear() - 1}">jahr ${today().getFullYear() - 1}</button>`}</div>
    <p class="muted" style="font-size:.85rem">in odoo : zeiterfassung → importieren → diese datei wählen. die spalten heissen schon wie in odoo. in der spalte « odoo » : ○ = wird exportiert, ✓ = schon in odoo – anklicken zum ändern.</p>`;
  },
  actions: {
    toggleTimer(el, ctx) {
      const f = el.form, t = M.timer();
      if (t.running) { M.stopTimer(); toast('eintrag gespeichert ✿'); }
      else M.startTimer({ ...readProject(f.proj.value), task: f.task.value, desc: f.desc.value.trim() });
      ctx.render();
    },
    zView(el, ctx) { ui.view = el.dataset.v; local.set('zeitView', ui.view); ctx.render(); },
    zDay(el, ctx) { ui.day = ui.day === el.dataset.d || !el.dataset.d ? null : el.dataset.d; ctx.render(); },
    weekMove(el, ctx) { ui.day = null; ui.monday = addDays(ui.monday || mondayOf(today()), 7 * +el.dataset.n); ctx.render(); },
    weekNow(el, ctx) { ui.monday = null; ctx.render(); },
    absDel(el, ctx) { db.del(el.dataset.id); ctx.render(); },
    editEntry(el, ctx) { ui.editEntry = el.dataset.id; ctx.render(); $('[data-form=saveEntry]')?.scrollIntoView({ block: 'center' }); },
    cancelEntry(el, ctx) { ui.editEntry = null; ctx.render(); },
    delEntry(el, ctx) { if (confirm('eintrag löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    async yearExp(el) { try { const n = await yearExport(el.dataset.y); toast(`${n} einträge exportiert`); } catch (e) { toast('export unmöglich : ' + e.message); } },
    allExp(el, ctx) {
      const monday = ui.monday || mondayOf(today()), m0 = iso(monday), end = iso(addDays(monday, 7)), v = el.dataset.v === '1';
      M.entries().filter(e => (ui.day ? e.date === ui.day : e.date >= m0 && e.date < end) && !!e.exported !== v).forEach(e => db.put('entry', { ...e, exported: v }));
      ctx.render();
    },
    toggleExp(el, ctx) { const e = db.get(el.dataset.id); if (e) db.put('entry', { ...e, exported: !e.exported }); ctx.render(); },
    export(el, ctx) {
      const monday = ui.monday || mondayOf(today()), m0 = iso(monday), end = iso(addDays(monday, 7));
      let rows = M.entries().filter(e => e.date >= m0 && e.date < end && M.projectOf(e) && e.task && !e.exported).sort((a, b) => a.date.localeCompare(b.date));
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const dec = t => t ? (+t.slice(0, 2) + +t.slice(3, 5) / 60).toFixed(2) : '';
      // tâche visée par son id odoo (même nom dans chaque projet) ; sinon par nom
      // avec les ids : on n'exporte que les lignes dont odoo connaît la tâche ; les autres restent (pas marquées exportées)
      const tx = M.settings().taskIdx, useId = !!tx, numeric = true;
      if (useId) rows = rows.filter(e => idOf(e));
      else toast('odoo braucht die aufgaben-ids : in ⚙ « importer les aufgaben » mit spalten ID, Projekt, Titel', 7000);
      if (!rows.length) { toast('nichts zu exportieren'); return; }
      const head = `Datum,Projekt,${useId ? (numeric ? 'task_id/.id' : 'task_id/id') : 'Aufgabe'},Beschreibung,Von,Bis,Menge`;
      const csv = [head, ...rows.map(e => [e.date, M.projectOf(e), useId ? idOf(e) : e.task, e.desc || '/', dec(e.von), dec(e.bis), e.h.toFixed(2)].map(q).join(','))].join('\r\n');
      download(`odoo-${m0}.csv`, '﻿' + csv);
      rows.forEach(e => db.put('entry', { ...e, exported: true }));
      M.tasks().filter(t => t.odooWeek === m0 && !t.done).forEach(t => db.put('task', { ...t, done: true, doneAt: todayIso() }));
      toast(`${rows.length} einträge exportiert`); ctx.render();
    },
  },
  forms: {
    timerForm() { },
    ueberCfg(form, ctx) { const n = parseFloat(form.uebertrag.value.replace(',', '.').replace('−', '-')); M.saveSettings({ ueber: { start: form.start.value, uebertrag: isNaN(n) ? 0 : n } }); toast('gespeichert'); ctx.render(); },
    absenz(form, ctx) {
      const a = form.von.value, b = form.bis.value && form.bis.value > a ? form.bis.value : a, have = new Set(M.absenzen().map(x => x.date)); let n = 0;
      for (let d = new Date(a + 'T12:00'); iso(d) <= b && n < 60; d = addDays(d, 1)) { const k = iso(d), wd = d.getDay(); if (wd === 0 || wd === 6 || have.has(k)) continue; db.put('absenz', { date: k, art: form.art.value, halb: form.halb.checked }); n++; }
      toast(n ? `${n} tag(e) eingetragen` : 'nichts eingetragen (wochenende oder schon vorhanden)'); ctx.render();
    },
    saveEntry(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), span = spanH(v.von, v.bis), h = span ?? parseDuration(v.dur);
      if (!(h > 0)) { toast('von–bis oder dauer eingeben (z.b. 08:15–11:45 oder 1h30)'); return; }
      const base = ui.editEntry ? db.get(ui.editEntry) : { exported: false };
      db.put('entry', { ...base, date: v.date, ...readProject(v.proj), task: v.task, desc: v.desc.trim(), von: span != null ? v.von : null, bis: span != null ? v.bis : null, h: Math.round(h * 100) / 100, exported: ui.editEntry ? false : false });
      ui.editEntry = null; toast('gespeichert'); ctx.render();
    },
  },
  changes: {
    ferienAns(el, ctx) { const v = parseFloat(el.value); M.saveSettings({ ferien: { ...(M.settings().ferien || {}), [el.dataset.y]: isNaN(v) ? 20 : v } }); ctx.render(); },
    // changer projet / tâche pendant que le timer tourne
    timerForm(form) { const t = M.timer(); db.putSingle('timer', { ...t, ...readProject(form.proj.value), task: form.task.value }); },
  },
  inputs: {
    timerDesc(el) { const t = M.timer(); db.putSingle('timer', { ...t, desc: el.value }); },
    projFilter,
    vonbis(el) { const f = el.form, h = spanH(f.von.value, f.bis.value); if (h != null) f.dur.value = hhmm(h); },
  },
};
