// tide (dépôt « centrale ») — coquille : espaces, navigation, focus, connexion, rendu des pages
import * as db from './db.js';
import * as M from './model.js';
import { $, esc, local, toast, applyTheme } from './util.js';
import uebersicht from './pages/uebersicht.js';
import events from './pages/events.js';
import aufgaben from './pages/aufgaben.js';
import zeit, { runtimeStr } from './pages/zeit.js';
import reglages from './pages/reglages.js';
import finanzen from './pages/finanzen.js';
import spesen from './pages/spesen.js';
import serien from './pages/serien.js';
import durchfuehrung from './pages/durchfuehrung.js';
import protokolle from './pages/protokolle.js';
import prios from './pages/prios.js';
import stnr from './pages/stnr.js';
import { apercuPage, versionPage, filrougePage, frisePage, refsPage } from './pages/akad.js';
import resumen from './pages/resumen.js';
import { timelinePage, facturasP, calendarioP } from './pages/perso.js';
import presupuestoP from './pages/presupuesto.js';
import casa from './pages/casa.js';
import ideas from './pages/ideas.js';
import listas from './pages/listas.js';
import boda from './pages/boda.js';
import espanol from './pages/espanol.js';
import salud from './pages/deporte.js';
import ssm from './pages/ssm.js';
import wiki from './pages/wiki.js';
import saison from './pages/saison.js';

const SPACES = {
  work: { label: 'workspace', lang: 'de', color: '#7E9FD6', pages: [
    ['uebersicht', 'übersicht'], ['events', 'events'], ['saison', 'saison'], ['serien', 'serien'], ['aufgaben', 'aufgaben'], ['zeit', 'zeit'],
    ['finanzen', 'finanzen'], ['spesen', 'spesen'], ['durchfuehrung', 'durchführung'], ['stnr', 'stnr-produktion'],
    ['protokolle', 'protokolle'], ['wiki', 'wiki']] },
  acad: { label: 'académique', lang: 'fr', color: '#9A86C9', pages: [
    ['apercu', 'aperçu'], ['version', 'dernière version'], ['filrouge', 'fil rouge'], ['frise', 'frise & to-do'], ['refs', 'références']] },
  perso: { label: 'personal', lang: 'es', color: '#D98DAE', pages: [
    ['resumen', 'resumen'], ['listas', 'listas'], ['timeline', 'timeline'], ['facturas', 'facturas'], ['calendario', 'calendario & plazos'],
    ['presupuesto', 'presupuesto'], ['casa', 'casa'], ['ideas', 'ideas'], ['boda', 'boda'], ['salud', 'nutrición & deporte'], ['espanol', 'español']] },
};
const PAGES = { espanol, salud, listas, uebersicht, ssm, wiki, saison, casa, ideas, boda, events, serien, aufgaben, zeit, finanzen, spesen, durchfuehrung, protokolle, prios, stnr, reglages, apercu: apercuPage, version: versionPage, filrouge: filrougePage, frise: frisePage, refs: refsPage, resumen, timeline: timelinePage, facturas: facturasP, calendario: calendarioP, presupuesto: presupuestoP };
const SOON = {
  finanzen: ['einsätze & pauschalen aus den events (rolle → betrag automatisch)', 'tarife trainee bis 31.07.26 / junior ab 01.08.26', 'kuchendiagramme pro monat & jahr, vergleich mit 100 %-lohn', 'spesen : ticket fotografieren → formular .xlsx herunterladen'],
  durchfuehrung: ['ein blatt pro event, aus einer vorlage erzeugt', 'füllt sich automatisch mit „vor ort“-punkten und aufgaben', 'pdf für den einsatz'],
  stnr: ['dein stnr-statistik-tool, übernommen', 'excel / emm-exporte direkt hier einlesen'],
  protokolle: ['protokolle aller rennen (auch von kolleg·innen)', 'suche + tags : rundenrennen, teams, virtuelle teams, etappen …', 'erste einträge : ste-catherine, yb stadionlauf, zlc, jurace'],
  ssm: ['protokolle der ssm-meetings, verbessert', 'offene punkte pro person, verlauf'],
  prios: ['mail einfügen → prio & status werden erkannt', 'eine tabelle mit dem aktuellen stand jeder prio und software'],
  apercu: ['avancement global et par chapitre (calculé automatiquement)'], version: ['ta dernière version du mémoire, toujours au même endroit'],
  filrouge: ['les corrections à faire, cochables, reprises de ton fil rouge'], frise: ['frise chronologique jusqu\'à la remise', 'to-do du mémoire'],
  resumen: ['tu espacio personal'], tareas: ['lista de tareas personales'], facturas: ['facturas pendientes con fecha límite'], presupuesto: ['seguimiento del presupuesto (cifrado)'],
  calendario: ['calendario personal'], plazos: ['plazos importantes'],
};

const nav = local.get('nav', { space: 'work', page: { work: 'uebersicht', acad: 'apercu', perso: 'resumen' } });
let focus = local.get('focus', null); // { keep, until }
const hidden = sp => sp === 'perso' && local.get('workDevice', false);
const locked = sp => !!focus && focus.keep !== sp;

const ctx = {
  render,
  go(space, page) { nav.space = space; if (page) nav.page[space] = page; local.set('nav', nav); render(); window.scrollTo(0, 0); },
};

/* ---------- en-tête ---------- */
function renderTop() {
  if (hidden(nav.space)) nav.space = 'work';
  if (nav.page[nav.space] !== 'reglages' && !SPACES[nav.space].pages.some(p => p[0] === nav.page[nav.space])) nav.page[nav.space] = SPACES[nav.space].pages[0][0];
  const sp = nav.space, settingsOpen = nav.page[sp] === 'reglages';
  document.body.dataset.space = sp; applyBg(sp);
  document.documentElement.lang = settingsOpen ? 'fr' : SPACES[sp].lang;
  const dateLang = { de: 'de-CH', fr: 'fr-CH', es: 'es-VE' }[SPACES[sp].lang];
  $('#today').textContent = new Date().toLocaleDateString(dateLang, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#spaces').innerHTML = Object.entries(SPACES).filter(([k]) => !hidden(k)).map(([k, s]) =>
    `<button class="space-tab ${k === sp ? 'on' : ''} ${locked(k) ? 'locked' : ''}" data-act="space" data-sp="${k}" ${locked(k) ? 'aria-disabled="true"' : ''}>
      <span class="dot" style="background:${s.color}"></span>${locked(k) ? '🔒 ' : ''}${s.label}</button>`).join('');
  $('#pages').innerHTML = SPACES[sp].pages.map(([k, l, ph]) =>
    `<button class="page-tab ${nav.page[sp] === k ? 'on' : ''}" data-act="page" data-pg="${k}">${l}${ph ? `<span class="soon">· p${ph}</span>` : ''}</button>`).join('');
  const fb = $('#focusBanner'), btn = $('#focusBtn');
  if (focus) {
    const rest = focus.until ? Math.max(0, Math.ceil((focus.until - Date.now()) / 60000)) + ' min' : 'sans limite';
    fb.hidden = false; fb.textContent = `focus sur ${SPACES[focus.keep].label} · ${rest} · clique sur focus pour arrêter`;
    btn.classList.add('on'); btn.textContent = '◉ focus';
  } else { fb.hidden = true; btn.classList.remove('on'); btn.textContent = '◎ focus'; }
  const s = db.status, dot = $('#syncDot');
  dot.className = 'sync-dot ' + (!db.configured ? 'local' : s.error ? 'err' : s.syncing || db.pending() ? 'busy' : 'ok');
  dot.title = !db.configured ? 'mode local' : s.error ? 'erreur de synchro : ' + s.error : s.syncing ? 'synchro…' : db.pending() ? 'changements en attente' : 'synchronisé';
}

function placeholder(key, label, ph) {
  const lang = SPACES[nav.space].lang;
  const sub = lang === 'de' ? 'kommt in phase ' + ph : lang === 'es' ? 'llega en la fase ' + ph : 'arrive en phase ' + ph;
  return `<h1 class="title">${esc(label)}</h1><p class="subtitle">${sub}</p>
    <div class="soon-card"><b>${lang === 'es' ? 'fase' : 'phase'} ${ph}</b><ul>${(SOON[key] || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`;
}

function current() { return PAGES[nav.page[nav.space]] || null; }
let afterChecked = 0;
function render() {
  // tâches automatiques : seulement après la 1re synchro (sinon chaque appareil crée ses propres copies)
  if ((!db.status.user || db.status.lastSync) && Date.now() - afterChecked > 60000) { afterChecked = Date.now(); try { M.ensureAfterTasks(); } catch (e) { console.warn(e); } }
  if (focus?.until && Date.now() > focus.until) { focus = null; local.set('focus', null); }
  renderTop();
  const key = nav.page[nav.space], page = PAGES[key];
  const def = SPACES[nav.space].pages.find(p => p[0] === key) || ['', key, 1];
  $('#main').innerHTML = page ? page.render(ctx) : placeholder(key, def[1], def[2]);
  pending = false; formDirty = false;
}

/* ---------- re-rendu quand la synchro apporte du nouveau, sans casser une saisie ---------- */
// on ne redessine pas la page pendant une saisie : seulement quand un autre appareil a envoyé du nouveau,
// et jamais si un formulaire contient du texte pas encore enregistré.
let pending = false, formDirty = false;
const typing = () => { const a = document.activeElement; return a && $('#main').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName); };
document.addEventListener('input', e => { if ($('#main').contains(e.target) && e.target.closest('form')) formDirty = true; }, true);
let lastRemote = db.status.remoteVersion;
db.onChange(() => {
  renderTop();
  if (db.status.remoteVersion !== lastRemote) { lastRemote = db.status.remoteVersion; if (formDirty || typing()) pending = true; else render(); }
});
document.addEventListener('focusout', () => setTimeout(() => { if (pending && !formDirty && !typing()) render(); }, 150));

/* ---------- événements ---------- */
document.addEventListener('centrale:render', () => render());
document.addEventListener('centrale:toast', e => toast(e.detail, 8000));
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act;
  if (act === 'space') { if (!locked(el.dataset.sp)) ctx.go(el.dataset.sp); return; }
  if (act === 'page') { if (nav.page[nav.space] === el.dataset.pg) current()?.reset?.(); nav.page[nav.space] = el.dataset.pg; local.set('nav', nav); render(); return; }
  if (act === 'focus') return openFocus();
  if (act === 'notes') return openNotes();
  if (act === 'settings') { nav.page[nav.space] = nav.page[nav.space] === 'reglages' ? SPACES[nav.space].pages[0][0] : 'reglages'; render(); return; }
  const page = current();
  if (page?.actions?.[act]) { if (el.tagName === 'BUTTON' && el.type !== 'submit') e.preventDefault(); page.actions[act](el, ctx, e); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault(); current()?.forms?.[f.dataset.form]?.(f, ctx);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.change && t.files?.[0]) { const fs = [...t.files]; current()?.files?.[t.dataset.change]?.(fs[0], ctx, fs, t); t.value = ''; return; }
  if (t.dataset.change && current()?.changes?.[t.dataset.change]) return current().changes[t.dataset.change](t, ctx);
  const f = t.closest('[data-form]');
  if (f && current()?.changes?.[f.dataset.form]) current().changes[f.dataset.form](f, ctx);
});
document.addEventListener('input', e => { const k = e.target.dataset.input; if (k) current()?.inputs?.[k]?.(e.target, ctx); });
document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.dataset?.edit && (e.key === 'Enter' || e.key === 'Escape')) { if (e.key === 'Escape') t.value = ''; t.blur(); }
});
document.addEventListener('focusout', e => { const t = e.target; if (t.dataset?.edit) current()?.edits?.commit?.(t, ctx); });

/* ---------- focus ---------- */
function openFocus() {
  if (focus) { focus = null; local.set('focus', null); render(); return; }
  $('#focusSpaces').innerHTML = Object.entries(SPACES).filter(([k]) => !hidden(k)).map(([k, s]) =>
    `<label><input type="radio" name="keep" value="${k}" ${k === nav.space ? 'checked' : ''}> <span class="dot" style="background:${s.color}"></span> ${s.label}</label>`).join('');
  const dlg = $('#focusDialog');
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const keep = $('input[name=keep]:checked', dlg).value, dur = +$('input[name=dur]:checked', dlg).value;
    focus = { keep, until: dur ? Date.now() + dur * 60000 : null }; local.set('focus', focus);
    ctx.go(keep);
  };
  dlg.showModal();
}

/* ---------- fond : lignes ondulées (couleur de l'espace) ou photo de kira (objet unique `bg`) ---------- */
function applyBg(sp) {
  const b = db.single('bg')?.[sp], ph = $('#bgLayer .photo');
  if (!ph) return;
  ph.style.backgroundImage = b?.img ? `url(${b.img})` : '';
  document.body.dataset.bg = b?.img ? 'photo' : 'waves';
  document.body.dataset.veil = b?.veil || 'mittel';
}

/* ---------- bloc-notes par espace (kind `notiz` { space, text, copied }) ---------- */
function openNotes() {
  const dlg = $('#notesDialog'), sp = nav.space, ta = $('#notesForm textarea');
  const list = () => db.all('notiz').filter(n => n.space === sp).sort((a, b) => (a.created || '').localeCompare(b.created || ''));
  const draw = () => {
    $('#notesTitle').textContent = 'bloc-notes · ' + SPACES[sp].label;
    $('#notesList').innerHTML = list().map(n => `<div class="note-row ${n.copied ? 'copied' : ''}"><small class="num muted note-date">${(n.created || '').slice(8, 10)}|${(n.created || '').slice(5, 7)}</small><span>${esc(n.text).replace(/\n/g, '<br>')}</span><button class="ico" data-nid="${n.id}" aria-label="supprimer">×</button></div>`).join('') || '<p class="muted">rien pour l’instant.</p>';
  };
  const add = () => { const t = ta.value.trim(); if (!t) return; db.put('notiz', { space: sp, text: t, copied: false, created: new Date().toISOString() }); ta.value = ''; draw(); };
  $('#notesForm').onsubmit = e => { e.preventDefault(); add(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } };
  $('#notesList').onclick = e => { const b = e.target.closest('[data-nid]'); if (b) { db.del(b.dataset.nid); draw(); } };
  $('#notesCopy').onclick = async () => {
    const L = list(); if (!L.length) return;
    const txt = `notes tide · ${SPACES[sp].label} · ${new Date().toLocaleDateString('fr-CH')}\n` + L.map((n, i) => `${i + 1}. (${(n.created || '').slice(0, 10).split('-').reverse().join('.')}) ${n.text}`).join('\n');
    try { await navigator.clipboard.writeText(txt); } catch (e) { prompt('copie ce texte :', txt); }
    L.forEach(n => db.put('notiz', { ...n, copied: true })); toast('notes copiées ✿'); draw();
  };
  $('#notesClear').onclick = () => { list().filter(n => n.copied).forEach(n => db.del(n.id)); draw(); };
  $('#notesClose').onclick = () => dlg.close();
  draw(); dlg.showModal(); ta.focus();
}

/* ---------- horloge : timer + fin du focus ---------- */
setInterval(() => {
  const r = $('#runtime'); if (r) r.textContent = runtimeStr();
  if (focus?.until && Date.now() > focus.until) { toast('focus terminé ✿'); render(); }
}, 1000);

/* ---------- connexion ---------- */
function showLogin(msg = '') {
  $('#login').hidden = false; $('#app').hidden = true;
  $('#loginMsg').textContent = msg;
  $('#loginForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = ev.target; f.querySelector('button').disabled = true; $('#loginMsg').textContent = '';
    try { await db.login(f.email.value.trim(), f.password.value); start(); }
    catch (e) { $('#loginMsg').textContent = /invalid/i.test(e.message) ? 'email ou mot de passe incorrect.' : 'connexion impossible : ' + e.message; }
    finally { f.querySelector('button').disabled = false; }
  };
}
applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
function start() { $('#login').hidden = true; $('#app').hidden = false; shortcut(); render(); db.sync(); }
// raccourcis : ?go=gasto | notiz | timer | aufgabe | idea | listas (icône de l'app, ou raccourci ios « ouvrir l'url »)
function shortcut() {
  const go = new URLSearchParams(location.search).get('go'); if (!go) return;
  history.replaceState(null, '', location.pathname);
  const to = { listas: ['perso', 'listas', null], idea: ['perso', 'ideas', '[data-form=iSave] [name=titulo]'], gasto: ['perso', 'presupuesto', '[data-form=gastoAdd] [name=monto]'], timer: ['work', 'zeit', null], aufgabe: ['work', 'aufgaben', '[data-form] [name=title]'] }[go];
  if (go === 'notiz') return setTimeout(openNotes, 300);
  if (!to) return;
  nav.space = to[0]; nav.page[to[0]] = to[1]; local.set('nav', nav);
  if (to[2]) setTimeout(() => document.querySelector(to[2])?.focus(), 400);
}

(async () => {
  await db.ready; // copie locale (indexeddb) chargée avant le premier affichage
  // ansteuerungen archivées depuis tools/stnr.html (file d'attente localStorage, même origine) → base synchronisée
  const drainAns = () => {
    let q = []; try { q = JSON.parse(localStorage.getItem('tide-ans-queue') || '[]'); } catch (e) { q = []; }
    let q2 = []; try { q2 = JSON.parse(localStorage.getItem('tide-auf-queue') || '[]'); } catch (e) { q2 = []; }
    if (!q.length && !q2.length) return;
    q.forEach(it => db.put('ansteuerung', it)); localStorage.removeItem('tide-ans-queue');
    q2.forEach(it => db.put('auftrag', it)); localStorage.removeItem('tide-auf-queue'); // auftrags printcenter (modèle pour l'année suivante)
    try { render(); } catch (e) { /* pas encore prêt */ }
  };
  drainAns(); window.addEventListener('focus', drainAns);
  try { new BroadcastChannel('tide').onmessage = m => { if (m.data === 'ans') drainAns(); }; } catch (e) { /* ancien navigateur */ }
  if (!db.configured) return start();
  try {
    const user = await db.init();
    if (user) start(); else showLogin();
  } catch (e) {
    // hors ligne au démarrage : on travaille avec la copie locale
    start(); toast('hors ligne — les changements seront envoyés plus tard');
  }
})();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
