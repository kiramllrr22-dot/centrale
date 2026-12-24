// règles métier partagées entre les pages
import * as db from './db.js';
import { feiertagAm } from './feiertage.js';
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
// tâches bloquées : une attente ouverte (`warten.task`) les retire des listes. rien n'est écrit sur la tâche,
// donc elle réapparaît dès que l'attente est close ou supprimée.
export const waitingIds = () => new Set(db.all('warten').filter(w => !w.done && w.task).map(w => w.task));
export const activeTasks = () => { const W = waitingIds(); return tasks().filter(t => !W.has(t.id)); };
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
// soll : dayTarget lun–ven ; 0 le week-end, les jours fériés validés et les jours d'absence ferien/krank/feiertag (½ si halb). kompensation : soll reste, 0 h saisie.
// férié de la liste + « feiertag » saisi à la main le même jour = compté une seule fois.
export const absenzen = () => db.all('absenz');
export function sollOf(d, abs) {
  const wd = new Date(d + 'T12:00').getDay(), base = wd === 0 || wd === 6 ? 0 : settings().dayTarget;
  const a = abs[d], f = feiertag(d), wert = x => !x ? 0 : x.halb ? .5 : 1, frei = wert(f);
  if (!a || a.art === 'kompensation') return base * (1 - frei);
  return base * (1 - (a.art === 'feiertag' ? Math.max(frei, wert(a)) : Math.min(1, frei + wert(a))));
}
// objectif de chaque jour de la semaine (lun–dim) et de la semaine : heures par semaine moins ce que les fériés et absences enlèvent
export function weekSoll(monday = mondayOf(today())) {
  const abs = {}; absenzen().forEach(a => { abs[a.date] = a; });
  return [0, 1, 2, 3, 4, 5, 6].map(i => sollOf(iso(addDays(monday, i)), abs));
}
export function weekZiel(monday) {
  const { weekTarget, dayTarget } = settings(), frei = 5 * dayTarget - weekSoll(monday).reduce((a, b) => a + b, 0);
  return Math.max(0, frei > 5 * dayTarget - 1e-6 ? 0 : weekTarget - frei);
}
export const weekQuote = (h, ziel) => ziel > 0 ? h / ziel : 1; // semaine entièrement libre = objectif atteint
// vacances : ce qu'un jour « ferien » coûte vraiment (0 le week-end ou un férié, au plus ½ si férié l'après-midi)
export const feiertag = d => feiertagAm(settings().feiertage, d);
export function ferienWert(a) {
  if ([0, 6].includes(new Date(a.date + 'T12:00').getDay())) return 0;
  const f = feiertag(a.date), v = a.halb ? .5 : 1;
  return !f ? v : f.halb ? Math.min(v, .5) : 0;
}
// par année civile : anspruch (settings.ferien, défaut 20 = 4 semaines), pris, prévus, restants
export function ferienJahr(y) {
  const td = todayIso(), list = absenzen().filter(a => a.art === 'ferien' && a.date.startsWith(String(y))), sum = L => L.reduce((s, a) => s + ferienWert(a), 0);
  const ans = (settings().ferien || {})[y] ?? 20, taken = sum(list.filter(a => a.date <= td)), plan = sum(list.filter(a => a.date > td));
  return { ans, taken, plan, rest: ans - taken - plan };
}
export function ueberSaldo(upto = iso(addDays(today(), -1))) {
  const u = settings().ueber || {}; if (!u.start) return null;
  const abs = {}; absenzen().forEach(a => { abs[a.date] = a; });
  const worked = {}; entries().forEach(e => { if (e.date >= u.start && e.date <= upto) worked[e.date] = (worked[e.date] || 0) + e.h; });
  let s = +u.uebertrag || 0;
  for (let d = new Date(u.start + 'T12:00'); iso(d) <= upto; d = addDays(d, 1)) s += (worked[iso(d)] || 0) - sollOf(iso(d), abs);
  // aujourd'hui : on compte déjà ce qui dépasse le soll du jour (ex. un samedi travaillé), sans le retirer tant que la journée n'est pas finie
  const td = iso(today());
  if (upto < td) { const w = entries().filter(e => e.date === td).reduce((a, e) => a + e.h, 0); s += Math.max(0, w - sollOf(td, abs)); }
  return s;
}

/* ---------- après-course : tâches de suivi pour toutes mes courses ---------- */
// modèle standard de kira pour toutes ses courses (`settings.rennVorlage`), d'après sa frise du 09|12|26.
// bezug : 'onreg' = date « anmeldung/onreg offen » de la course (partie 1, sautée si pas de date),
//         'rennen' = jour de course (dateEnd pour les jours après), 'woche' = lundi de la semaine de course + n (1 = mardi).
// zeigen = jours avant l'échéance où la tâche sort du sommeil (aufgaben « jetzt »). vorOrt = seulement si j'y vais.
export const STD_VORLAGE = [
  { bezug: 'onreg', offset: -28, lead: 14, title: 'protokoll, einsatzdoku & debrief der letzten jahre durchlesen' },
  { bezug: 'onreg', offset: -21, lead: 7, title: 'email an OK (vorlage)' },
  { bezug: 'onreg', offset: -14, lead: 5, title: 'testen (OK + SSM)' },
  { bezug: 'onreg', offset: -7, lead: 5, title: 'EO mitteilen' },
  { bezug: 'onreg', offset: 0, lead: 3, title: 'onreg kontrollieren · startliste prüfen · online prüfen' },
  { bezug: 'rennen', offset: -90, lead: 14, title: 'EM : material, personal, produktion' },
  { bezug: 'rennen', offset: -60, lead: 7, title: 'GzD' },
  { bezug: 'rennen', offset: -30, lead: 14, title: 'race result · einsatzdoku (speaker, rangliste, rennverlauf)' },
  { bezug: 'rennen', offset: -14, lead: 5, title: 'produktion vorbereiten · rangliste OK ? · welcome mail vorbereiten' },
  { bezug: 'woche', offset: 1, lead: 3, title: 'aufgebot versenden · produktion' },
  { bezug: 'woche', offset: 2, lead: 3, title: 'einsatzdoku versenden' },
  { bezug: 'rennen', offset: -1, lead: 2, title: 'abschlussarbeiten · welcome mail' },
  { bezug: 'rennen', offset: 0, lead: 2, title: 'durchführung (tools)', vorOrt: true },
  { bezug: 'rennen', offset: 1, lead: 1, title: 'rangliste kontrollieren' },
  { bezug: 'rennen', offset: 7, lead: 7, title: 'protokoll · rangliste · EMM report · rechnung · spesen' },
  { bezug: 'rennen', offset: 14, lead: 7, title: 'feedback → anpassungen fürs nächste jahr' },
];
export const NACH_DEFAULT = STD_VORLAGE; // ancien nom
const ONREG_RE = /(anmeldung|onreg|online).*(offen|öffn|start|auf)|^anmeldung$|^onreg$/i;
export const onregDate = e => (e.ms || []).find(m => m.date && ONREG_RE.test(m.label || ''))?.date || null;
export function stdDue(e, t) {
  const p = d => new Date(d + 'T12:00');
  if (t.bezug === 'onreg') { const o = onregDate(e); return o ? iso(addDays(p(o), +t.offset || 0)) : null; }
  if (t.bezug === 'woche') return iso(addDays(mondayOf(p(e.date)), +t.offset || 0));
  return iso(addDays(p(+t.offset > 0 ? (e.dateEnd || e.date) : e.date), +t.offset || 0));
}
// crée les tâches du modèle pour mes courses à venir. chaque titre n'est créé qu'une fois par course
// (`event.auto` garde la liste) : une tâche supprimée ne revient pas. une échéance déjà passée n'est pas créée.
// chaque semaine : une tâche « odoo-import » pour le vendredi (créée une seule fois par semaine, cochée toute seule à l'export)
export function ensureOdooTask() {
  const m = iso(mondayOf(today()));
  const id = stableId('odoo|' + m);
  if (settings().odooWeek === m || db.known(id) || tasks().some(t => t.odooWeek === m)) return;
  db.put('task', { id, title: 'zeiten in odoo importieren', due: iso(addDays(mondayOf(today()), 4)), lead: 1, odooWeek: m, prio: 'normal', nr: nextNr() });
  saveSettings({ odooWeek: m });
}
// id fixe calculé depuis un texte : le même sur tous les appareils → une tâche auto n'existe qu'une fois
export function stableId(s) {
  const h = seed => { let x = seed >>> 0; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x.toString(16).padStart(8, '0'); };
  const a = h(2166136261) + h(84696351) + h(3432918353) + h(461845907);
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-4${a.slice(13, 16)}-8${a.slice(17, 20)}-${a.slice(20, 32)}`;
}
// doublons créés en parallèle sur plusieurs appareils (avant 21|12|26) : on garde une seule tâche par course + titre
// course saisie en double (même jour + un mot commun de 5 lettres ou plus) → id de la « vraie » (le plus petit id)
function twinOf() {
  const evs = events(), words = e => new Set((e.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 5));
  const map = {};
  evs.forEach(e => { const w = words(e); map[e.id] = evs.filter(x => x.date === e.date && [...words(x)].some(y => w.has(y))).map(x => x.id).sort()[0] || e.id; });
  return id => map[id] || id;
}
function dedupeAuto() {
  // une course saisie en double (même jour + un mot commun de 5 lettres ou plus) compte comme la même course
  const evKey = twinOf();
  const groups = {};
  tasks().filter(t => (t.auto && t.event) || t.odooWeek).forEach(t => { const k = t.odooWeek ? 'odoo|' + t.odooWeek : evKey(t.event) + '|' + t.title.toLowerCase() + '|' + (t.due || ''); (groups[k] = groups[k] || []).push(t); });
  let n = 0;
  Object.values(groups).forEach(g => {
    if (g.length < 2) return;
    const keep = g.find(t => t.done) || g.sort((a, b) => (a.nr || 0) - (b.nr || 0))[0];
    g.forEach(t => { if (t !== keep && !t.done) { db.del(t.id); n++; } });
  });
  return n;
}
export function ensureAfterTasks() {
  try { dedupeAuto(); } catch (e) { console.warn(e); }
  try { ensureOdooTask(); } catch (e) { console.warn(e); }
  const st = settings(), tpl = st.rennVorlage ?? STD_VORLAGE; let n = 0;
  if (!st.stdMigrated) { tasks().filter(t => t.after && !t.done).forEach(t => db.del(t.id)); saveSettings({ stdMigrated: true }); } // anciennes tâches d'après-course
  if (!tpl.length) return 0;
  const td = todayIso(), lim = iso(addDays(today(), -14)); let nr = nextNr();
  const twin = twinOf();
  myEvents().filter(e => e.date && (e.dateEnd || e.date) >= lim && twin(e.id) === e.id).forEach(e => { // une course en double : tâches seulement pour l'originale
    const done = new Set(e.auto || []), add = [];
    const vor = e.rolle !== 'SSM';
    tpl.forEach(t => {
      const key = t.title.toLowerCase(); if (done.has(key) || (t.vorOrt && !vor)) return;
      const due = stdDue(e, t); if (!due) return; // pas encore de date d'onreg : on réessaiera plus tard
      add.push(key);
      if (due < td) return; // déjà passé : on ne crée pas, mais on le note
      const id = stableId('auto|' + e.id + '|' + key);
      if (db.known(id) || tasks().some(x => x.event && twin(x.event) === e.id && x.title.toLowerCase() === key)) return;
      db.put('task', { id, title: t.title, event: e.id, project: e.odoo || '', due, lead: +t.lead || 0, prio: 'normal', rec: null, vorOrt: !!t.vorOrt, done: false, nr: nr++, auto: true, created: td });
      n++;
    });
    if (add.length) db.put('event', { ...e, auto: [...done, ...add] });
  });
  return n;
}
