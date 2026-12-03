// règles métier partagées entre les pages
import * as db from './db.js';
import { iso, todayIso, mondayOf, today, addDays, INTERN, DEFAULT_TASKS, shortOdoo } from './util.js';

export const settings = () => db.single('settings', { weekTarget: 34, dayTarget: 6.8, odooProjects: [], odooTasks: DEFAULT_TASKS, favTasks: [] });
export const saveSettings = patch => db.putSingle('settings', { ...settings(), ...patch });

export const events = () => db.all('event').sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
export const evById = id => (id ? db.get(id) : null);
export const tasks = () => db.all('task');
export const entries = () => db.all('entry');

/* ---------- tâches ---------- */
export function isDone(t) {
  if (t.rec === 'täglich') return t.lastDone === todayIso();
  if (t.rec === 'wöchentlich') return !!t.lastDone && t.lastDone >= iso(mondayOf(today()));
  return !!t.done;
}
export function toggleTask(t) {
  if (t.rec) db.put('task', { ...t, lastDone: isDone(t) ? null : todayIso() });
  else db.put('task', { ...t, done: !t.done, doneAt: t.done ? null : todayIso() });
}
// date utile pour trier / filtrer (les récurrentes sont « aujourd'hui »)
export const dueOf = t => t.rec ? (isDone(t) ? null : todayIso()) : t.due || null;
export const nextNr = () => tasks().reduce((m, t) => Math.max(m, t.nr || 0), 0) + 1;

/* ---------- heures ---------- */
// projet odoo d'une entrée : choisi directement, sinon celui de l'event
export function projectOf(e) {
  if (e.project) return e.project;
  if (e.event) return evById(e.event)?.odoo || '';
  return '';
}
export const projectLabel = p => p ? shortOdoo(p) : 'zu klassieren';

export const timer = () => db.single('timer', { running: false, start: 0, project: INTERN, event: null, task: DEFAULT_TASKS[0], desc: '', taskId: null });
export function startTimer(patch = {}) {
  if (timer().running) stopTimer();
  db.putSingle('timer', { ...timer(), ...patch, running: true, start: Date.now() });
}
const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export function stopTimer() {
  const t = timer(); if (!t.running) return null;
  const h = Math.max((Date.now() - t.start) / 36e5, 1 / 60);
  const startDay = iso(new Date(t.start));
  const id = db.put('entry', { date: startDay, project: t.project || '', event: t.event || null, task: t.task, desc: t.desc || '', von: hm(new Date(t.start)), bis: hm(new Date()), h: Math.round(h * 100) / 100, exported: false });
  db.putSingle('timer', { ...t, running: false, start: 0, taskId: null });
  return id;
}
export const runningHours = () => { const t = timer(); return t.running ? (Date.now() - t.start) / 36e5 : 0; };

export function weekHours(monday = mondayOf(today())) {
  const out = [0, 0, 0, 0, 0, 0, 0], m0 = iso(monday), end = iso(addDays(monday, 7));
  entries().forEach(e => { if (e.date >= m0 && e.date < end) out[(new Date(e.date + 'T12:00').getDay() + 6) % 7] += e.h; });
  if (timer().running && iso(mondayOf(today())) === m0) out[(new Date().getDay() + 6) % 7] += runningHours();
  return out;
}

// liste des projets proposés : intern + projets des events + liste odoo importée
// séries (zlc, tpv …) : une fiche commune + un modèle ; les courses restent des events
export const series = () => db.all('serie').sort((a, b) => a.name.localeCompare(b.name));
export const serieForProject = p => (p ? series().find(s => s.odoo === p) || null : null);
// course gérée par moi (les courses d'un·e collègue restent visibles mais ne comptent pas)
export const isMine = e => !!e && e.mine !== false;
export const myEvents = () => events().filter(isMine);

// liste odoo utile : « Datasport intern » + projets 2026 et après
export const odooProjects = () => settings().odooProjects.filter(p => p === INTERN || +((p.match(/(20\d\d)\s*$/) || [])[1] || 0) >= 2026);

export function projectOptions() {
  const set = new Set([INTERN]);
  events().forEach(e => e.odoo && set.add(e.odoo));
  series().forEach(s => s.odoo && set.add(s.odoo));
  odooProjects().forEach(p => set.add(p));
  return [...set];
}
export function eventForProject(p) { return events().find(e => e.odoo === p) || null; }

/* ---------- überstunden ---------- */
// saldo = übertrag (au jour de départ) + Σ (heures saisies − soll) jusqu'à hier.
// soll : dayTarget lun–ven ; 0 le week-end et les jours d'absence ferien/krank/feiertag (½ si halb). kompensation : soll reste, 0 h saisie.
export const absenzen = () => db.all('absenz');
export function sollOf(d, abs) {
  const wd = new Date(d + 'T12:00').getDay(), base = wd === 0 || wd === 6 ? 0 : settings().dayTarget;
  const a = abs[d]; if (!a || a.art === 'kompensation') return base;
  return a.halb ? base / 2 : 0;
}
export function ueberSaldo(upto = iso(addDays(today(), -1))) {
  const u = settings().ueber || {}; if (!u.start) return null;
  const abs = {}; absenzen().forEach(a => { abs[a.date] = a; });
  const worked = {}; entries().forEach(e => { if (e.date >= u.start && e.date <= upto) worked[e.date] = (worked[e.date] || 0) + e.h; });
  let s = +u.uebertrag || 0;
  for (let d = new Date(u.start + 'T12:00'); iso(d) <= upto; d = addDays(d, 1)) s += (worked[iso(d)] || 0) - sollOf(iso(d), abs);
  return s;
}

/* ---------- après-course : tâches de suivi pour toutes mes courses ---------- */
// modèle unique `settings.nachRennen` [{ title, offset }] (jours après le jour de course, ou après dateEnd).
// appliqué aux courses à venir ou finies depuis moins de 14 jours ; sans doublon (même titre + même event).
export const NACH_DEFAULT = [{ offset: 1, title: 'ranglisten kontrollieren' }, { offset: 2, title: 'protokoll schreiben' }, { offset: 5, title: 'spesen einreichen' }, { offset: 10, title: 'abrechnung' }];
export function ensureAfterTasks() {
  const tpl = settings().nachRennen ?? NACH_DEFAULT; if (!tpl.length) return 0;
  // seulement les courses des 30 prochains jours (ou finies depuis < 14 j) ; les tâches auto encore ouvertes
  // d'une course plus lointaine sont retirées : elles reviendront toutes seules un mois avant.
  const lim = iso(addDays(today(), -14)), horizon = iso(addDays(today(), 30)); let n = 0;
  tasks().filter(t => t.after && !t.done && t.event).forEach(t => { const e = evById(t.event); if (!e || e.date > horizon) db.del(t.id); });
  const T = tasks(); let nr = nextNr();
  myEvents().filter(e => e.date && (e.dateEnd || e.date) >= lim && e.date <= horizon).forEach(e => {
    tpl.forEach(t => {
      if (T.some(x => x.event === e.id && x.title.toLowerCase() === t.title.toLowerCase())) return;
      db.put('task', { title: t.title, event: e.id, project: e.odoo || '', due: iso(addDays(new Date((e.dateEnd || e.date) + 'T12:00'), +t.offset || 0)), prio: 'normal', rec: null, vorOrt: false, done: false, nr: nr++, after: true, created: iso(today()) });
      n++;
    });
  });
  return n;
}
