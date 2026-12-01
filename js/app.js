// centrale — maquette (phase 0). données de démo en mémoire, rien n'est enregistré.

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = (n, l = 2) => String(n).padStart(l, '0');
const TODAY = new Date(); TODAY.setHours(0, 0, 0, 0);
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmt = s => { const [y, m, d] = s.split('-'); return `${d}|${m}|${y.slice(2)}`; };
const daysTo = s => Math.round((new Date(s) - TODAY) / 864e5);
const hhmm = h => `${Math.floor(h)}h${pad(Math.round((h % 1) * 60))}`;

/* ---------- odoo : nom long → nom court ---------- */
// "28112 Course de l'Escalade, Genève 2026" → "course de l'escalade 26"
export function shortOdoo(full) {
  if (!full) return '';
  if (/^datasport intern$/i.test(full.trim())) return 'intern';
  const year = (full.match(/(20\d\d)\s*$/) || [])[1];
  let name = full.replace(/^\d+\s+/, '').replace(/\s*20\d\d\s*$/, '').split(',')[0].trim();
  return (name + (year ? ' ' + year.slice(2) : '')).toLowerCase();
}
const ODOO_TASKS = ['SSM: Vorbereitungsarbeiten', 'SSM: Onreg Konfig', 'SSM: Timing Konfig', 'SSM: Datenimport Teilnehmer (SSM)',
  'SSM: Materialplanung', 'SSM: Personalplanung', 'SSM: Einsatzdoku', 'SSM: Nachbearbeitung', 'SSM: Abrechnung', 'DS intern'];
const shortTask = t => t.replace(/^SSM:\s*/, '').replace(' (SSM)', '');

/* ---------- données de démo ---------- */
const d = n => iso(addDays(TODAY, n));
const state = {
  space: 'work',
  page: { work: 'uebersicht', acad: 'apercu', perso: 'resumen' },
  focus: null, // { keep, until }
  taskFilter: 'alle',
  termView: 'liste', // liste | kalender
  calMonth: new Date(TODAY.getFullYear(), TODAY.getMonth(), 1),
  events: [
    { id: 'esc', name: "course de l'escalade", ort: 'genève', date: d(4), color: '#7E9FD6', odoo: "28112 Course de l'Escalade, Genève 2026", rolle: 'EL',
      ms: [['anmeldung offen', d(-60)], ['stnr-prod', d(-8)], ['startlisten', d(2)], ['vor ort', d(4)]] },
    { id: 'xmas', name: 'christmas run', ort: 'lausanne', date: d(11), color: '#D98DAE', odoo: '28157 Christmas Run, Lausanne 2026', rolle: 'ZM',
      ms: [['stnr-prod', d(1)], ['startlisten', d(9)], ['vor ort', d(11)]] },
    { id: 'sion', name: 'course de noël', ort: 'sion', date: d(12), color: '#9FD8D8', odoo: '28168 Course de Noël, Sion 2026', rolle: 'TM',
      ms: [['onreg schluss', d(3)], ['stnr-prod', d(5)], ['vor ort', d(12)]] },
    { id: 'jura', name: 'jurace', ort: 'delémont', date: '2027-05-14', color: '#9A86C9', odoo: '291117 Jurace, Delémont 2027', rolle: 'EL',
      ms: [['onreg konfig', d(6)], ['anmeldung offen', d(20)], ['vor ort', '2027-05-14']] },
    { id: 'baden', name: 'badener limmat-lauf', ort: 'baden', date: '2027-03-21', color: '#E8B98A', odoo: '29158 Badener Limmat-Lauf, Baden 2027', rolle: 'TM',
      ms: [['anmeldung offen', d(-2)], ['stnr-prod', '2027-03-05'], ['vor ort', '2027-03-21']] },
  ],
  tasks: [],
  entries: [], // { date, event, task, desc, h }
  timer: { running: false, start: 0, event: 'esc', task: 'SSM: Vorbereitungsarbeiten', taskId: null },
  weekTarget: 34, // 80 % → 4 × 8h30, réglable plus tard
};
let nr = 1;
const T = (title, event, due, prio = 'normal', rec = null) => state.tasks.push({ id: nr, nr: nr++, title, event, due, prio, rec, done: false });
T('startlisten prüfen', 'esc', d(0), 'dringend');
T('zeitmessung-material packen', 'esc', d(3));
T('stnr-datei an print center', 'xmas', d(1), 'dringend');
T('kategorien mit veranstalter klären', 'xmas', d(-1));
T('onreg schliessen', 'sion', d(3));
T('etappen-ranglisten duplizieren', 'jura', d(6));
T('rabattcodes erstellen', 'baden', null);
T('odoo eintragen', null, d(0), 'normal', 'täglich');
T('it.db absenzen eintragen', null, d(2), 'normal', 'wöchentlich');
state.tasks[0].done = true;
const H = (dd, ev, task, desc, h) => state.entries.push({ date: d(dd), event: ev, task, desc, h });
const mon = (TODAY.getDay() + 6) % 7; // 0 = lundi
for (let i = 0; i < Math.min(mon, 4); i++) { H(-mon + i, 'esc', 'SSM: Vorbereitungsarbeiten', 'vorbereitung', 3.5); H(-mon + i, null, 'SSM: Nachbearbeitung', 'meetings', 2.6); }
H(0, 'xmas', 'SSM: Onreg Konfig', 'kategorien', 1.75);
H(0, 'nochnicht', 'SSM: Vorbereitungsarbeiten', 'projekt gibt es noch nicht', 0.5);

const evById = id => state.events.find(e => e.id === id);
const odooProject = id => id === null ? 'Datasport intern' : (evById(id)?.odoo || null);

/* ---------- structure ---------- */
const SPACES = {
  work: { label: 'workspace', lang: 'de', color: '#7E9FD6', pages: [
    ['uebersicht', 'übersicht'], ['events', 'events'], ['aufgaben', 'aufgaben'], ['zeit', 'zeit'],
    ['finanzen', 'finanzen', 2], ['durchfuehrung', 'durchführung', 3], ['stnr', 'stnr-produktion', 3],
    ['protokolle', 'protokolle', 3], ['ssm', 'ssm-meetings', 3], ['prios', 'prios & updates', 3]] },
  acad: { label: 'académique', lang: 'fr', color: '#9A86C9', pages: [
    ['apercu', 'aperçu'], ['version', 'dernière version', 4], ['filrouge', 'fil rouge', 4], ['frise', 'frise & to-do', 4]] },
  perso: { label: 'personal', lang: 'es', color: '#D98DAE', pages: [
    ['resumen', 'resumen'], ['tareas', 'tareas', 5], ['facturas', 'facturas', 5], ['presupuesto', 'presupuesto', 5],
    ['calendario', 'calendario', 5], ['plazos', 'plazos', 5], ['salud', 'nutrición & deporte', 5], ['medikinet', 'medikinet', 5]] },
};

const SOON = {
  finanzen: ['einsätze & pauschalen aus den events (rolle → betrag automatisch)', 'tarife trainee bis 31.07.26 / junior ab 01.08.26', 'kuchendiagramme pro monat & jahr, vergleich mit 100 %-lohn', 'spesen: ticket fotografieren → formular .xlsx herunterladen'],
  durchfuehrung: ['ein blatt pro event, aus einer vorlage erzeugt', 'füllt sich automatisch mit „vor ort“-punkten und aufgaben', 'pdf für den einsatz'],
  stnr: ['dein stnr-statistik-tool, übernommen', 'excel / emm-exporte direkt hier einlesen'],
  protokolle: ['protokolle aller rennen (auch von kolleg·innen)', 'suche + tags: rundenrennen, teams, virtuelle teams, etappen …', 'erste einträge: ste-catherine, yb stadionlauf, zlc, jurace'],
  ssm: ['protokolle der ssm-meetings, verbessert', 'offene punkte pro person, verlauf'],
  prios: ['mail einfügen → prio & status werden erkannt', 'eine tabelle mit dem aktuellen stand jeder prio und software'],
  version: ['ta dernière version du mémoire, toujours au même endroit'],
  filrouge: ['les corrections à faire, cochables, reprises de ton fil rouge'],
  frise: ['frise chronologique jusqu\'à la remise', 'to-do du mémoire'],
  tareas: ['lista de tareas personales'], facturas: ['facturas pendientes con fecha límite'], presupuesto: ['seguimiento del presupuesto (cifrado)'],
  calendario: ['calendario personal'], plazos: ['plazos importantes'], salud: ['nutrición y deporte'], medikinet: ['diario de titulación (cifrado), exportable para tu médico'],
};

/* ---------- rendu en-tête ---------- */
function locked(sp) { return state.focus && state.focus.keep !== sp; }
function renderTop() {
  document.body.dataset.space = state.space;
  document.documentElement.lang = SPACES[state.space].lang;
  const dateLang = { de: 'de-CH', fr: 'fr-CH', es: 'es-ES' }[SPACES[state.space].lang];
  $('#today').textContent = new Date().toLocaleDateString(dateLang, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#spaces').innerHTML = Object.entries(SPACES).map(([k, s]) =>
    `<button class="space-tab ${k === state.space ? 'on' : ''} ${locked(k) ? 'locked' : ''}" data-sp="${k}">
      <span class="dot" style="background:${s.color}"></span>${locked(k) ? '🔒 ' : ''}${s.label}</button>`).join('');
  $('#pages').innerHTML = SPACES[state.space].pages.map(([k, l, ph]) =>
    `<button class="page-tab ${state.page[state.space] === k ? 'on' : ''}" data-pg="${k}">${l}${ph ? `<span class="soon">· p${ph}</span>` : ''}</button>`).join('');
  const fb = $('#focusBanner'), btn = $('#focusBtn');
  if (state.focus) {
    const rest = state.focus.until ? Math.max(0, Math.ceil((state.focus.until - Date.now()) / 60000)) + ' min' : 'sans limite';
    fb.hidden = false; fb.textContent = `focus sur ${SPACES[state.focus.keep].label} · ${rest} · clique sur focus pour arrêter`;
    btn.classList.add('on'); btn.textContent = '◉ focus';
  } else { fb.hidden = true; btn.classList.remove('on'); btn.textContent = '◎ focus'; }
}

/* ---------- pages ---------- */
const PAGES = {
  uebersicht() {
    const open = state.tasks.filter(t => !t.done);
    const today = open.filter(t => t.due && daysTo(t.due) <= 0);
    const weekH = weekHours().reduce((a, b) => a + b, 0);
    const next = state.events.filter(e => daysTo(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
    const upcoming = state.events.flatMap(e => e.ms.map(([l, dt]) => ({ e, l, dt }))).filter(x => daysTo(x.dt) >= 0 && daysTo(x.dt) <= 14).sort((a, b) => a.dt.localeCompare(b.dt));
    return `<h1 class="title">übersicht</h1><p class="subtitle">was heute zählt</p>
    <div class="grid">
      <div class="card"><div class="stat num">${pad(today.length)}</div><div class="stat-label">aufgaben heute / überfällig</div></div>
      <div class="card"><div class="stat num">${hhmm(weekH)}</div><div class="stat-label">diese woche · ziel ${state.weekTarget}h</div></div>
      <div class="card"><div class="stat num">${pad(next.length)}</div><div class="stat-label">kommende events</div></div>
    </div>
    <div class="grid-2 ${state.termView === 'kalender' ? 'wide' : ''}" style="margin-top:14px">
      <div class="card"><h2 class="sec" style="margin-top:0">${state.termView === 'kalender' ? 'kalender' : 'nächste termine'}
          <span class="toggle"><button class="${state.termView !== 'kalender' ? 'on' : ''}" data-view="liste">liste</button><button class="${state.termView === 'kalender' ? 'on' : ''}" data-view="kalender">kalender</button></span></h2>
        ${state.termView === 'kalender' ? calendar() : upcoming.map(x => `<div style="display:flex;gap:10px;padding:6px 0;border-bottom:1px solid var(--ligne-douce)">
          <span class="num muted" style="width:70px">${fmt(x.dt)}</span><span style="flex:1"><b style="color:${x.e.color}">●</b> ${esc(x.e.name)}</span><span class="tag">${esc(x.l)}</span></div>`).join('') + '<p class="muted" style="font-size:.85rem;margin:8px 0 0">14 tage</p>'}
      </div>
      <div class="card" style="display:flex;flex-direction:column;align-items:center;gap:6px">
        <h2 class="sec" style="margin-top:0;width:100%">deine pflanze</h2>${plantSVG(weekH / state.weekTarget)}
        <div class="muted">${Math.round(weekH / state.weekTarget * 100)} % der woche</div>
      </div>
    </div>
    <h2 class="sec">heute</h2>${today.map(taskRow).join('') || '<p class="muted">nichts mehr für heute ✿</p>'}`;
  },

  events() {
    const list = [...state.events].sort((a, b) => a.date.localeCompare(b.date));
    return `<h1 class="title">events</h1><p class="subtitle">alle rennen mit ihren wichtigen terminen</p>
    <div style="display:flex;gap:8px;margin-bottom:14px"><button class="btn primary" data-act="demo">+ neues event</button><input type="text" placeholder="suchen …" style="flex:1"></div>
    ${list.map(e => {
      const nextMs = e.ms.find(([, dt]) => daysTo(dt) >= 0);
      const open = state.tasks.filter(t => t.event === e.id && !t.done).length;
      return `<div class="card ev" style="margin-bottom:12px;--gc:${e.color}"><div class="bar"></div><div>
        <div class="ev-name">${esc(e.name)} · ${esc(e.ort)}</div>
        <div class="odoo">odoo : ${esc(shortOdoo(e.odoo))} · rolle ${esc(e.rolle)} · ${pad(open)} offene aufgaben</div>
        <div class="milestones">${e.ms.map(m => `<span class="ms ${daysTo(m[1]) < 0 ? 'past' : m === nextMs ? 'next' : ''}">${esc(m[0])} · ${fmt(m[1])}</span>`).join('')}</div>
      </div><div style="text-align:right"><div class="num" style="font-size:1.2rem">${fmt(e.date)}</div><div class="muted" style="font-size:.85rem">in ${daysTo(e.date)} tagen</div></div></div>`;
    }).join('')}`;
  },

  aufgaben() {
    const f = state.taskFilter;
    const filt = t => {
      if (f === 'erledigt') return t.done;
      if (t.done && f !== 'alle') return false;
      const dt = t.due ? daysTo(t.due) : null;
      return f === 'alle' || (f === 'heute' && dt !== null && dt <= 0) || (f === 'woche' && dt !== null && dt <= 7)
        || (f === 'dringend' && t.prio === 'dringend') || (f === 'ueberfaellig' && dt !== null && dt < 0) || (f === 'someday' && !t.due);
    };
    const todayAll = state.tasks.filter(t => t.due && daysTo(t.due) <= 0);
    const doneToday = todayAll.filter(t => t.done).length;
    const groups = [...state.events.map(e => ({ key: e.id, name: `${e.name} ${fmt(e.date)}`, color: e.color })),
      { key: null, name: 'intern · wiederkehrend', color: '#B8B2BE' }];
    const F = [['alle', 'alle'], ['heute', 'heute'], ['woche', 'diese woche'], ['dringend', 'dringend'], ['ueberfaellig', 'überfällig'], ['someday', 'someday'], ['erledigt', 'erledigt']];
    return `<h1 class="title">aufgaben</h1><p class="subtitle num">${pad(doneToday)}/${pad(todayAll.length)} heute erledigt</p>
    <div class="progress"><i style="width:${todayAll.length ? doneToday / todayAll.length * 100 : 0}%"></i></div>
    <div class="card add">
      <div class="add-row"><input type="text" id="newTask" placeholder="neue aufgabe …">
        <select id="newEv"><option value="">intern</option>${state.events.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div>
      <div class="add-row"><select id="newPrio"><option>normal</option><option>dringend</option></select>
        <input type="date" id="newDue"><button class="chip" data-due="0">heute</button><button class="chip" data-due="1">morgen</button>
        <button class="btn primary" data-act="addTask">hinzufügen</button></div>
    </div>
    <div class="filters">${F.map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-filter="${k}">${l}</button>`).join('')}</div>
    ${groups.map(g => {
      const ts = state.tasks.filter(t => t.event === g.key && filt(t)).sort((a, b) => a.done - b.done || (a.due || '9').localeCompare(b.due || '9'));
      if (!ts.length) return '';
      return `<div class="group" style="--gc:${g.color}"><div class="group-head"><span class="name">${esc(g.name)}</span><span class="muted num">${pad(ts.length)} aufgaben</span></div>${ts.map(taskRow).join('')}</div>`;
    }).join('') || '<p class="muted">keine aufgaben in diesem filter.</p>'}
    <div style="margin-top:10px;display:flex;gap:8px"><button class="btn small" data-act="demo">tagesliste (pdf)</button><button class="btn small" data-act="clearDone">erledigte aufräumen</button></div>`;
  },

  zeit() {
    const wh = weekHours(), total = wh.reduce((a, b) => a + b, 0), max = Math.max(9, ...wh);
    const todays = state.entries.filter(e => e.date === iso(TODAY));
    return `<h1 class="title">zeit</h1><p class="subtitle">timer, woche und odoo-export</p>
    <div class="grid-2">
      <div class="card">
        <h2 class="sec" style="margin-top:0">timer</h2>
        <div class="add-row" style="margin-bottom:10px">
          <select id="tEv">${[['', 'intern'], ...state.events.map(e => [e.id, shortOdoo(e.odoo)])].map(([v, l]) => `<option value="${v}" ${String(state.timer.event ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          <select id="tTask">${ODOO_TASKS.map(t => `<option value="${esc(t)}" ${state.timer.task === t ? 'selected' : ''}>${esc(shortTask(t))}</option>`).join('')}</select>
        </div>
        <div class="runbar"><button class="play ${state.timer.running ? 'running' : ''}" data-act="toggleTimer">${state.timer.running ? '■' : '▶'}</button>
          <span class="runtime" id="runtime2">${runtimeStr()}</span></div>
        <h2 class="sec">woche <small class="num">${hhmm(total)} / ${state.weekTarget}h</small></h2>
        <div class="week-bars">${wh.map(h => `<div style="height:100%"><i style="height:${h / max * 100}%"></i></div>`).join('')}</div>
        <div class="week-lbl"><span>mo</span><span>di</span><span>mi</span><span>do</span><span>fr</span></div>
      </div>
      <div class="card" style="display:flex;flex-direction:column;align-items:center">
        <h2 class="sec" style="margin-top:0;width:100%">pflanze <small>${Math.round(total / state.weekTarget * 100)} %</small></h2>
        ${plantSVG(total / state.weekTarget)}
        <p class="muted" style="text-align:center;font-size:.9rem;margin:6px 0 0">sie wächst mit deinen stunden und blüht,<br>wenn dein wochenziel erreicht ist.</p>
      </div>
    </div>
    <h2 class="sec">woche im überblick <small>nach projekt und aufgabe</small></h2>
    <div class="grid-2 pies">${pieCard('projekte', weekSplit(e => odooProject(e.event) ? shortOdoo(odooProject(e.event)) : 'zu klassieren', e => evById(e.event)?.color || (e.event === null ? '#B8B2BE' : '#E6C36A')))}
      ${pieCard('aufgaben', weekSplit(e => shortTask(e.task)))}</div>
    <h2 class="sec">heute erfasst <small class="num">${hhmm(todays.reduce((a, e) => a + e.h, 0))}</small></h2>
    <div class="card" style="padding:6px 10px;overflow-x:auto"><table class="entries"><tr><th>projekt</th><th>aufgabe</th><th>beschreibung</th><th>dauer</th></tr>
      ${todays.map(e => { const p = odooProject(e.event); return `<tr><td>${p ? esc(shortOdoo(p)) : '<span class="warn">⚠ zu klassieren</span>'}</td><td>${esc(shortTask(e.task))}</td><td>${esc(e.desc)}</td><td class="num">${hhmm(e.h)}</td></tr>`; }).join('')}
    </table></div>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:center">
      <button class="btn primary" data-act="export">odoo-export (woche)</button>
      <span class="muted" style="font-size:.88rem">datei mit datum · projekt · aufgabe · beschreibung · menge, mit den langen odoo-namen. einträge „zu klassieren“ werden zurückgehalten.</span>
    </div>`;
  },

  apercu() {
    const chap = [['introduction', 1], ['cadre théorique', .8], ['méthodologie', .9], ['résultats', .4], ['discussion', .1], ['conclusion', 0]];
    const pct = chap.reduce((a, c) => a + c[1], 0) / chap.length;
    return `<h1 class="title">mémoire</h1><p class="subtitle">aperçu — exemple, tes vrais chapitres viendront en phase 4</p>
    <div class="grid-2"><div class="card"><h2 class="sec" style="margin-top:0">avancement par chapitre</h2>
      ${chap.map(([n, p]) => `<div style="margin:8px 0"><div style="display:flex;justify-content:space-between"><span>${n}</span><span class="num muted">${Math.round(p * 100)} %</span></div><div class="progress" style="margin:4px 0"><i style="width:${p * 100}%"></i></div></div>`).join('')}
    </div><div class="card" style="display:flex;flex-direction:column;align-items:center;justify-content:center">${ring(pct)}<div class="muted">avancement global</div></div></div>
    ${soonCard(['dernière version', 'fil rouge des corrections', 'frise jusqu\'à la remise', 'to-do du mémoire'], 4)}`;
  },

  resumen() {
    return `<h1 class="title">resumen</h1><p class="subtitle">tu espacio personal</p>
    <div class="grid">${['tareas', 'facturas pendientes', 'presupuesto', 'plazos'].map(x => `<div class="card"><div class="stat num">--</div><div class="stat-label">${x}</div></div>`).join('')}</div>
    ${soonCard(['tareas', 'facturas pendientes', 'presupuesto (cifrado)', 'calendario y plazos', 'nutrición & deporte', 'medikinet (cifrado)'], 5)}`;
  },
};

/* ---------- camemberts ---------- */
const PIE_COLORS = ['#7E9FD6', '#D98DAE', '#9A86C9', '#9FD8D8', '#E8B98A', '#8FCBA0', '#F2B8CF', '#B8B2BE'];
function weekSplit(keyFn, colorFn) {
  const monday = iso(addDays(TODAY, -mon)), m = new Map();
  state.entries.filter(e => e.date >= monday).forEach(e => {
    const k = keyFn(e), cur = m.get(k) || { h: 0, color: colorFn ? colorFn(e) : null };
    cur.h += e.h; m.set(k, cur);
  });
  return [...m].map(([label, v], i) => ({ label, h: v.h, color: v.color || PIE_COLORS[i % PIE_COLORS.length] })).sort((a, b) => b.h - a.h);
}
function pieCard(title, parts) {
  const total = parts.reduce((a, p) => a + p.h, 0) || 1;
  let a0 = -Math.PI / 2;
  const slices = parts.map(p => {
    const a1 = a0 + p.h / total * 2 * Math.PI, large = a1 - a0 > Math.PI ? 1 : 0;
    const P = a => [60 + 54 * Math.cos(a), 60 + 54 * Math.sin(a)].map(n => n.toFixed(2)).join(' ');
    const d = parts.length === 1 ? 'M60 6 a54 54 0 1 1 -0.01 0z' : `M60 60 L${P(a0)} A54 54 0 ${large} 1 ${P(a1)}z`;
    a0 = a1; return `<path d="${d}" fill="${p.color}" stroke="#fff" stroke-width="2"><title>${esc(p.label)} · ${hhmm(p.h)}</title></path>`;
  }).join('');
  return `<div class="card"><h2 class="sec" style="margin-top:0">${title}</h2><div class="pie-wrap">
    <svg viewBox="0 0 120 120" class="pie">${slices}</svg>
    <ul class="legend">${parts.map(p => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><span class="num muted">${hhmm(p.h)} · ${Math.round(p.h / total * 100)} %</span></li>`).join('')}</ul>
  </div></div>`;
}

/* ---------- calendrier (vue mois) ---------- */
const MONATE = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
function calendar() {
  const m = state.calMonth, first = new Date(m.getFullYear(), m.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const items = state.events.flatMap(e => e.ms.map(([l, dt]) => ({ e, l, dt })));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const day = addDays(start, i), key = iso(day);
    if (i >= 35 && day.getMonth() !== m.getMonth()) break;
    const its = items.filter(x => x.dt === key);
    cells.push(`<div class="cal-day ${day.getMonth() !== m.getMonth() ? 'out' : ''} ${key === iso(TODAY) ? 'today' : ''}">
      <span class="cal-n num">${day.getDate()}</span>
      ${its.map(x => `<span class="cal-it" style="--gc:${x.e.color}" title="${esc(x.e.name)} · ${esc(x.l)}">${esc(x.e.name)} · ${esc(x.l)}</span>`).join('')}</div>`);
  }
  return `<div class="cal-head"><button class="btn small" data-cal="-1">‹</button><b>${MONATE[m.getMonth()]} ${m.getFullYear()}</b><button class="btn small" data-cal="1">›</button></div>
    <div class="cal">${['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map(x => `<div class="cal-wd">${x}</div>`).join('')}${cells.join('')}</div>`;
}

function soonCard(items, ph) {
  const lbl = { 2: 'phase', 3: 'phase', 4: 'phase', 5: 'fase' }[ph] || 'phase';
  return `<div class="soon-card" style="margin-top:18px"><b>${lbl} ${ph}</b><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`;
}
function placeholder(key, label, ph) {
  return `<h1 class="title">${esc(label)}</h1><p class="subtitle">${SPACES[state.space].lang === 'de' ? 'kommt in phase ' + ph : SPACES[state.space].lang === 'es' ? 'llega en la fase ' + ph : 'arrive en phase ' + ph}</p>${soonCard(SOON[key] || [], ph)}`;
}

function taskRow(t) {
  const ev = evById(t.event), dt = t.due ? daysTo(t.due) : null;
  const when = t.rec ? t.rec : dt === null ? 'someday' : dt === 0 ? 'heute' : dt === 1 ? 'morgen' : dt < 0 ? `${-dt} t. überfällig` : fmt(t.due);
  return `<div class="task ${t.done ? 'done' : ''} ${dt !== null && dt < 0 && !t.done ? 'late' : ''}" style="--gc:${ev?.color || '#B8B2BE'}">
    <button class="check" data-check="${t.id}" aria-label="erledigt"></button>
    <span class="nr num">${pad(t.nr, 3)}</span><span class="ttl">${esc(t.title)} ${t.prio === 'dringend' ? '<span class="tag rouge">dringend</span>' : ''}</span>
    <span class="meta">${esc(when)}</span>
    <button class="ico" data-play="${t.id}" title="timer starten">▶</button><button class="ico" data-del="${t.id}" title="löschen">✕</button></div>`;
}

/* ---------- plante ---------- */
function plantSVG(p) {
  p = Math.max(0, Math.min(1.05, p));
  const h = 20 + 105 * Math.min(p, 1), topY = 160 - h;
  const leaves = [[.12, -1], [.25, 1], [.4, -1], [.55, 1], [.7, -1], [.85, 1]];
  const leafSvg = leaves.map(([th, side], i) => {
    const y = 160 - (20 + 105 * th) + 8, show = p >= th;
    return `<path class="leaf" d="M80 ${y} q ${side * 26} -14 ${side * 34} 4 q ${-side * 18} 12 ${-side * 34} -4z" fill="#8FCBA0" opacity="${show ? 1 : 0}" style="transform:scale(${show ? 1 : .3})"/>`;
  }).join('');
  const flower = p >= 1
    ? `<g class="flower">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="80" cy="${topY - 12}" rx="8" ry="14" fill="#F2B8CF" transform="rotate(${a} 80 ${topY})"/>`).join('')}<circle cx="80" cy="${topY}" r="7" fill="#F6D27A"/></g>`
    : p >= .9 ? `<ellipse cx="80" cy="${topY - 4}" rx="7" ry="10" fill="#F2B8CF"/>` : '';
  return `<svg class="plant" viewBox="0 0 160 200" aria-label="pflanze ${Math.round(p * 100)} %">
    <path d="M80 160 L80 ${topY}" stroke="#7DB88F" stroke-width="4" stroke-linecap="round"/>
    ${leafSvg}${flower}
    <path d="M44 158 h72 l-8 36 h-56z" fill="#F6DCE7"/><rect x="40" y="152" width="80" height="10" rx="4" fill="#E9BFD2"/>
  </svg>`;
}
function ring(p) {
  const r = 50, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--acc-pale)" stroke-width="10"/>
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--acc)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 60 60)"/>
    <text x="60" y="66" text-anchor="middle" font-size="22" fill="var(--encre)" font-family="inherit">${Math.round(p * 100)} %</text></svg>`;
}

/* ---------- heures ---------- */
function weekHours() {
  const monday = addDays(TODAY, -mon), out = [0, 0, 0, 0, 0];
  state.entries.forEach(e => { const i = Math.round((new Date(e.date) - monday) / 864e5); if (i >= 0 && i < 5) out[i] += e.h; });
  if (state.timer.running && mon < 5) out[mon] += (Date.now() - state.timer.start) / 36e5;
  return out;
}
function runtimeStr() {
  if (!state.timer.running) return '00:00:00';
  const s = Math.floor((Date.now() - state.timer.start) / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}
function toggleTimer() {
  const t = state.timer;
  if (t.running) {
    const h = Math.max((Date.now() - t.start) / 36e5, 1 / 60);
    const task = state.tasks.find(x => x.id === t.taskId);
    state.entries.push({ date: iso(TODAY), event: t.event, task: t.task, desc: task ? task.title : '', h });
    t.running = false; t.taskId = null;
  } else { t.running = true; t.start = Date.now(); }
  render();
}
function exportOdoo() {
  const monday = iso(addDays(TODAY, -mon));
  const rows = state.entries.filter(e => e.date >= monday && odooProject(e.event));
  const held = state.entries.filter(e => e.date >= monday && !odooProject(e.event)).length;
  const q = v => `"${String(v).replace(/"/g, '""')}"`;
  const csv = ['Datum,Projekt,Aufgabe,Beschreibung,Menge', ...rows.map(e => [e.date, odooProject(e.event), e.task, e.desc, e.h.toFixed(2)].map(q).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
  a.download = `odoo-${monday}.csv`; a.click();
  if (held) alert(`${held} eintrag(e) zurückgehalten : projekt noch nicht in odoo.`);
}

/* ---------- focus ---------- */
function openFocus() {
  if (state.focus) { state.focus = null; render(); return; }
  $('#focusSpaces').innerHTML = Object.entries(SPACES).map(([k, s]) =>
    `<label><input type="radio" name="keep" value="${k}" ${k === state.space ? 'checked' : ''}> <span class="dot" style="width:10px;height:10px;border-radius:50%;background:${s.color};display:inline-block"></span> ${s.label}</label>`).join('');
  const dlg = $('#focusDialog');
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const keep = $('input[name=keep]:checked', dlg).value, dur = +$('input[name=dur]:checked', dlg).value;
    state.focus = { keep, until: dur ? Date.now() + dur * 60000 : null };
    state.space = keep; render();
  };
  dlg.showModal();
}

/* ---------- rendu ---------- */
function render() {
  if (state.focus?.until && Date.now() > state.focus.until) state.focus = null;
  renderTop();
  const pg = state.page[state.space], def = SPACES[state.space].pages.find(p => p[0] === pg);
  $('#main').innerHTML = PAGES[pg] ? PAGES[pg]() : placeholder(pg, def[1], def[2]);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sp) { if (!locked(b.dataset.sp)) { state.space = b.dataset.sp; render(); } return; }
  if (b.dataset.pg) { state.page[state.space] = b.dataset.pg; render(); return; }
  if (b.id === 'focusBtn') return openFocus();
  if (b.dataset.view) { state.termView = b.dataset.view; render(); return; }
  if (b.dataset.cal) { const m = state.calMonth; state.calMonth = new Date(m.getFullYear(), m.getMonth() + +b.dataset.cal, 1); render(); return; }
  if (b.dataset.filter) { state.taskFilter = b.dataset.filter; render(); return; }
  if (b.dataset.check) { const t = state.tasks.find(x => x.id === +b.dataset.check); t.done = !t.done; render(); return; }
  if (b.dataset.del) { state.tasks = state.tasks.filter(x => x.id !== +b.dataset.del); render(); return; }
  if (b.dataset.play) {
    const t = state.tasks.find(x => x.id === +b.dataset.play);
    if (state.timer.running) toggleTimer();
    Object.assign(state.timer, { event: t.event, taskId: t.id }); state.page.work = 'zeit'; toggleTimer(); return;
  }
  if (b.dataset.due !== undefined) { $('#newDue').value = iso(addDays(TODAY, +b.dataset.due)); return; }
  const act = b.dataset.act;
  if (act === 'addTask') {
    const title = $('#newTask').value.trim(); if (!title) return;
    T(title, $('#newEv').value || null, $('#newDue').value || null, $('#newPrio').value); render(); $('#newTask')?.focus(); return;
  }
  if (act === 'clearDone') { state.tasks = state.tasks.filter(t => !t.done); render(); return; }
  if (act === 'toggleTimer') return toggleTimer();
  if (act === 'export') return exportOdoo();
  if (act === 'demo') alert('maquette : cette fonction arrive avec la vraie version.');
});
document.addEventListener('change', e => {
  if (e.target.id === 'tEv') state.timer.event = e.target.value || null;
  if (e.target.id === 'tTask') state.timer.task = e.target.value;
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'newTask') $('[data-act=addTask]').click(); });
setInterval(() => {
  if (state.timer.running) { const r = $('#runtime2'); if (r) r.textContent = runtimeStr(); }
  if (state.focus?.until && Date.now() > state.focus.until) render();
}, 1000);

render();
