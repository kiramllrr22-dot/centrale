// nutrición & deporte (personal, espagnol du venezuela) : l'appli « hybride » de kira, version tide. calculs dans ../deporte.js.
// objet unique `deporte` { eq, min, rest, sports:[{tipo, n, day, time, on}], goals, lv, st, recup, dias } ;
// kinds `dsesion` { date, t, title, ex, feel, antes }, `dextra` { date, txt, z, hit, km, min, i }, `dpeso` { date, kg }
import * as db from '../db.js';
import * as M from '../model.js';
import * as D from '../deporte.js';
import * as GM from './garmin.js';
import { $, esc, fmt, iso, todayIso, today, parseIso, addDays, local, toast, vorOrtIch } from '../util.js';

const DS = ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'], DL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const FEEL = [['facile', 'fácil'], ['ok', 'bien'], ['dur', 'duro']];
const COL = ['#7E9FD6', '#D98DAE', '#8FCBA0', '#E6C36A', '#9A86C9'];
const ui = { tab: 'hoy', off: 0, day: null, ses: false, txt: '', imp: '' };

const cfg = () => D.withDef(db.single('deporte'));
const save = patch => db.putSingle('deporte', { ...db.single('deporte'), ...patch });
const byDate = k => db.all(k).sort((a, b) => a.date.localeCompare(b.date));
// recuperación du jour : ce que donne la montre, corrigé par ce que kira a saisi à la main
function recupHoy(c) {
  const m = c.recup?.d === todayIso() ? c.recup : null, g = GM.on() ? GM.recup(todayIso()) : null;
  return g ? { ...g, ...Object.fromEntries(Object.entries(m || {}).filter(([, v]) => v !== '')) } : m;
}
const logHoy = () => db.all('dsesion').find(l => l.date === todayIso());
// réglages d'un seul jour, sur cet appareil : modes de la séance et ressentis pas encore enregistrés
const hoy = () => { const x = local.get('deporteHoy', {}); return x.d === todayIso() ? x : { d: todayIso(), m15: false, hotel: false, feel: {} }; };
const setHoy = patch => local.set('deporteHoy', { ...hoy(), ...patch });

// jours où je travaille sur une course (et la veille si j'y dors) : pas de séance prévue
function trabajo() {
  const B = {};
  M.myEvents().filter(e => e.date && vorOrtIch(e)).forEach(e => { const end = e.dateEnd > e.date ? e.dateEnd : e.date; for (let d = e.date, i = 0; d <= end && i < 31; d = iso(addDays(parseIso(d), 1)), i++) B[d] = e.name; });
  db.all('einsatz').filter(x => x.date).forEach(x => { const n = M.evById(x.event)?.name || x.name || 'trabajo'; B[x.date] ||= n; if (x.anreise) B[iso(addDays(parseIso(x.date), -1))] ||= 'viaje · ' + n; });
  return B;
}
const hechas = () => Object.fromEntries(db.all('dsesion').map(l => [l.date, l.t]));
const semana = (c, off = 0, B = trabajo()) => D.plan(c, D.lunes(off), B, hechas());
function sesion(c, d, B = trabajo()) {
  const wk = D.plan(c, addDays(parseIso(d), -((parseIso(d).getDay() + 6) % 7)), B, hechas()), i = wk.findIndex(w => w.d === d);
  const next = i < 6 ? wk[i + 1].items[0] : D.plan(c, addDays(parseIso(d), 1), B)[0].items[0], h = hoy();
  return D.session(c, wk[i], next, d === todayIso() ? { m15: h.m15, hotel: h.hotel, recup: recupHoy(c) } : {});
}

const H = (t, r = '') => `<div class="dp-h"><h2>${t}</h2><span>${r}</span></div>`;
const bar = (p, col = 'var(--acc)') => `<div class="progress"><i style="width:${p}%;background:${col}"></i></div>`;
const exRow = (x, i, extra = '') => `<div class="dp-ex"><div class="dp-pic" style="--gc:${COL[i % 5]}">${D.fig(x.fig, 44)}</div><div><b>${esc(x.n)}</b><small>${esc(x.mus)}</small>${extra}</div><span class="dp-dose">${esc(x.dose)}</span></div>`;
const vacio = c => !c.sports.length && !Object.values(c.eq).some(Boolean) && !Object.values(c.lv).some(Boolean);

/* ---------- hoy ---------- */
function hero(c, w, s, log, U = []) {
  const h = hoy();
  if (log) return `<section class="dp-hero s5"><div>${D.fig('jump', 130, 2.4)}<span class="dp-kick">hoy</span><h2>${esc(log.title || 'sesión')} ✓</h2><p>sesión guardada. bien hecho.</p></div><div class="dp-btns"><button class="dp-gh" data-act="dpDeshacer" data-id="${log.id}">deshacer</button></div></section>`;
  if (w.work) return `<section class="dp-hero s5"><div>${D.fig('run', 130, 2.4)}<span class="dp-kick">hoy</span><h2>día de trabajo</h2><p>${esc(w.work)}. nada previsto : ya caminas bastante.</p></div><div class="dp-btns"><button class="dp-gh" data-act="dpDia" data-d="${w.d}" data-v="libre">entrenar igual</button></div></section>`;
  if (!s) return `<section class="dp-hero s5"><div>${D.fig('hollow', 130, 2.4)}<span class="dp-kick">hoy</span><h2>descanso</h2><p>nada previsto. 10 min de movilidad si te provoca.</p></div>${w.off ? `<div class="dp-btns"><button class="dp-gh" data-act="dpDia" data-d="${w.d}" data-v="">quitar el descanso</button></div>` : ''}</section>`;
  const u = (s.fixed || s.t.startsWith('c-')) && U.find(x => x.item === w.items[0]); // la montre a déjà vu le sport ou la course du jour
  if (u) return `<section class="dp-hero s5"><div>${D.fig(s.fig, 130, 2.4)}<span class="dp-kick">hoy · ⌚ garmin</span><h2>${esc(s.title)} ✓</h2><p>${GM.resumen(u.g)}. bien hecho.</p></div><div class="dp-btns"><button class="dp-gh" data-act="dpContar">contar cómo fue</button></div></section>`;
  return `<section class="dp-hero s5"><div>${D.fig(s.fig, 130, 2.4)}<span class="dp-kick">hoy · ${esc(s.kick)}</span><h2>${esc(s.title)}</h2>${s.why.map(x => `<p>${esc(x)}</p>`).join('')}</div>
    <div class="dp-btns">${s.fixed ? '<button class="dp-go" data-act="dpContar">contar cómo fue</button>'
    : `<button class="dp-go" data-act="dpStart">▶ empezar</button>${s.t.startsWith('c-') ? '' : `<button class="dp-gh ${h.m15 ? 'on' : ''}" data-act="dpModo" data-v="m15" aria-pressed="${!!h.m15}">solo 15 min</button><button class="dp-gh ${h.hotel ? 'on' : ''}" data-act="dpModo" data-v="hotel" aria-pressed="${!!h.hotel}">sin material</button>`}`}</div></section>`;
}
function dia(w, i, logs) {
  const x = w.items[0], hecho = logs.has(w.d);
  return `<button class="dp-d ${x && !w.work ? '' : 'nada'} ${w.d === todayIso() ? 'hoy' : ''} ${ui.day === w.d ? 'sel' : ''}" style="--gc:${x ? D.colorOf(x) : 'transparent'}" data-act="dpVer" data-d="${w.d}" aria-expanded="${ui.day === w.d}">
    <span class="fx"><small>${DS[i]}</small> <span class="num">${+w.d.slice(8)}</span></span>${x ? D.fig(D.figOf(x), 44) : `<span class="sg">${w.work ? '⚑' : '☾'}</span>`}
    <span>${x ? w.items.map(y => esc(D.nameOf(y))).join(' + ') : w.work ? 'trabajo' : 'descanso'}${hecho ? ' ✓' : ''}</span>${x?.time ? `<small class="hr">${esc(x.time)}</small>` : ''}</button>`;
}
function detalle(c, w, B) {
  const s = w.items.length ? sesion(c, w.d, B) : null, i = (parseIso(w.d).getDay() + 6) % 7;
  const b = (v, l) => `<button class="btn small" data-act="dpDia" data-d="${w.d}" data-v="${v}">${l}</button>`;
  return `<div class="dp-panel"><b>${DL[i]} ${fmt(w.d)}${s ? ' · ' + esc(s.title) : w.work ? ' · ' + esc(w.work) : ' · descanso'}</b>
    ${s?.ex.length ? `<p>${s.ex.map(x => `${esc(x.n)} <span class="muted">${esc(x.dose)}</span>`).join(' · ')}</p>` : ''}${w.items.slice(1).map(x => `<p>+ ${esc(x.n)} ${esc(x.time)}</p>`).join('')}${s?.why.length ? `<p class="muted">${s.why.map(esc).join(' ')}</p>` : ''}
    <div class="dp-btns" style="margin-top:8px">${w.work ? b('libre', 'entrenar igual') : w.off ? b('', 'quitar el descanso') : (c.dias[w.d] === 'libre' ? b('', 'volver a día de trabajo') : '') + b('descanso', 'descansar este día')}</div></div>`;
}
function vHoy(c) {
  if (ui.ses) { const v = vSesion(c); if (v) return v; }
  const B = trabajo(), wk = semana(c, ui.off, B), now = semana(c, 0, B), w = now.find(x => x.d === todayIso()), s = sesion(c, todayIso(), B), log = logHoy(), rc = recupHoy(c);
  const extras = byDate('dextra'), U = GM.unidas(wk, extras), cg = D.carga(wk, extras, U), logs = new Set(db.all('dsesion').map(l => l.date)), sel = wk.find(x => x.d === ui.day);
  const X = extras.filter(e => e.date >= wk[0].d && e.date <= wk[6].d), P = D.clamp;
  Object.entries(U).forEach(([d, L]) => { if (L.some(u => u.item)) logs.add(d); }); // ✓ sur le jour : la montre a vu la séance
  const gm = GM.on(), Uh = GM.unidas([w], extras)[w.d] || [], conEx = s && !s.fixed && !log && !Uh.some(u => u.item && s.t.startsWith('c-'));
  const textos = X.filter(e => !Object.values(U).some(L => L.some(u => u.extra === e))), filas = GM.lista(wk, U) + textos.map(contada).join('');
  const amanecer = gm ? H('¿cómo amaneciste?', rc?.hora ? 'garmin · ' + rc.hora : '⌚ garmin') + GM.aros(rc || {}) + `<p class="muted" style="margin:0">${D.bajo(rc) ? 'recuperación baja : hoy, más suave.' : rc?.bb || rc?.sl ? 'bien : sesión normal.' : 'todavía sin datos de hoy : sincroniza tu reloj.'}</p><details><summary class="muted">corregir a mano</summary>${recupForm(rc)}</details>` : H('¿cómo amaneciste?') + recupForm(rc);
  const tIdx = D.CH.tirage.indexOf('tr1'), tp = pTiron(c);
  return `${vacio(c) ? primera() : ''}${GM.aviso()}<div class="dp-grid">${hero(c, w, s, log, Uh)}
    <section class="card s7">${conEx ? H('los ejercicios', s.ex.length) + s.ex.map((x, i) => exRow(x, i)).join('') : amanecer}</section>
    <section class="card">${H(ui.off ? `semana del ${fmt(wk[0].d)}` : 'esta semana', `<button class="dp-link" data-act="dpOff" data-v="-1" aria-label="semana anterior">‹</button> &nbsp; ${ui.off ? '<button class="dp-link" data-act="dpOff" data-v="0">hoy</button> &nbsp; ' : ''}<button class="dp-link" data-act="dpOff" data-v="1" aria-label="semana siguiente">›</button>`)}
      <div class="dp-wk">${wk.map((x, i) => dia(x, i, logs)).join('')}</div>${sel ? detalle(c, sel, B) : ''}</section>
    ${gm ? `${conEx ? `<section class="card s5">${amanecer}</section>` : ''}<section class="card ${conEx ? 's7' : ''}">${H('lo que hiciste', ui.off ? 'esa semana' : 'esta semana')}${filas || '<p class="muted">nada todavía. tus actividades llegan solas.</p>'}</section>` : ''}
    <section class="card ${gm ? 's6' : 's4'}">${H('carga de la semana', cg.nivel)}${Object.entries(D.ZN).map(([k, [n, col]]) => `<div class="dp-z" style="--gc:${col}"><span>${n}</span>${bar(Math.round(P(cg.z[k] / 14, 0, 1) * 100), col)}</div>`).join('')}</section>
    <section class="card ${gm ? 's6' : 's4'}">${H('objetivo', '<button class="dp-link" data-act="dpTab" data-v="objetivos">objetivos ›</button>')}<div class="stat">${tp}%</div><b>${c.lv.tirage >= tIdx ? 'dominadas' : 'primera dominada'}</b><div class="muted" style="margin-bottom:8px">etapa ${c.lv.tirage + 1} de 7</div>${bar(tp)}<div class="muted">ahora : ${D.E[D.CH.tirage[c.lv.tirage]].n}</div></section>
    ${gm ? '' : `<section class="card s4">${conEx ? amanecer : H('recuperación') + `<p class="muted">${D.bajo(rc) ? 'baja : hoy, suave.' : 'escucha tu cuerpo, el descanso también cuenta.'}</p>`}</section>`}
    <section class="card" id="dpContar">${H('cuenta tu sesión', 'se analiza aquí, por palabras clave')}
      <form data-form="dpExtra" class="add"><textarea name="txt" data-input="dpTxt" rows="2" placeholder="ej. 4 vueltas de 1 km + sled + wall balls, 70 min, muy duro">${esc(ui.txt)}</textarea>
      <div class="add-row"><select name="day" aria-label="día">${wk.map((x, i) => `<option value="${x.d}" ${x.d === todayIso() || (ui.off && !i) ? 'selected' : ''}>${DL[i]} ${+x.d.slice(8)}</option>`).join('')}</select><button class="btn primary">añadir</button></div></form>
      ${gm ? '' : filas}</section></div>`;
}
const contada = e => `<div class="dp-ex"><div><b>${DS[(parseIso(e.date).getDay() + 6) % 7]} ${+e.date.slice(8)} · ${esc((e.hit || []).join(' · ') || 'sesión')}</b><small>${[e.km ? e.km + ' km' : '', e.min ? e.min + ' min' : '', 'intensidad ' + e.i + '/10'].filter(Boolean).join(' · ')}</small></div><button class="ico dp-dose" data-act="dpDel" data-id="${e.id}" aria-label="borrar">×</button></div>`;
const recupForm = rc => `<form data-form="dpRecup"><div class="dp-rec"><label>body battery<input type="text" inputmode="numeric" name="bb" value="${esc(rc?.bb)}" placeholder="–"></label><label>horas de sueño<input type="text" inputmode="decimal" name="sl" value="${esc(rc?.sl)}" placeholder="–"></label><label>pulso en reposo<input type="text" inputmode="numeric" name="fc" value="${esc(rc?.fc)}" placeholder="–"></label></div>
  <div class="dlg-actions"><span class="muted" style="font-size:.82rem;margin-right:auto">${rc ? 'guardado hoy' : 'si es bajo, la sesión se suaviza'}</span><button class="btn small">guardar</button></div></form>`;
const primera = () => `<section class="card" style="margin-bottom:14px"><b>primera vez</b><p style="margin:4px 0 10px">trae lo que ya tienes en tu app, o empieza de cero : tu material, tus deportes y tus objetivos.</p><button class="btn primary" data-act="dpTab" data-v="ajustes">abrir ajustes</button></section>`;

/* ---------- la séance en cours ---------- */
function vSesion(c) {
  const s = sesion(c, todayIso()); if (!s || s.fixed || logHoy()) { ui.ses = false; return ''; }
  const f = hoy().feel || {};
  return `<div class="dp-grid"><section class="dp-hero s5"><div>${D.fig(s.fig, 110, 2.4)}<span class="dp-kick">${esc(s.kick)}</span><h2>${esc(s.title)}</h2><p>di cómo te fue en cada ejercicio : así avanza tu nivel.</p></div>
    <div class="dp-btns"><button class="dp-go" data-act="dpFin">terminar</button><button class="dp-gh" data-act="dpPausa">pausa 90 s</button><button class="dp-gh" data-act="dpSalir">volver</button></div></section>
    <section class="card s7">${s.ex.map((x, i) => exRow(x, i, s.t.startsWith('c-') ? '' : `<div class="dp-feel" role="group" aria-label="${esc(x.n)}">${FEEL.map(([k, l]) => `<button class="${f[x.id] === k ? 'on' : ''}" data-act="dpFeel" data-x="${x.id}" data-v="${k}" aria-pressed="${f[x.id] === k}">${l}</button>`).join('')}</div>`)).join('')}</section></div>`;
}

/* ---------- objetivos ---------- */
const est = days => (days <= 0 ? 'logrado ✓' : '≈ ' + fmt(iso(addDays(today(), Math.round(days)))));
function pTiron(c) { const n = D.CH.tirage.indexOf('tr1'); return Math.round(D.clamp((c.lv.tirage + ((c.st.tirage || {}).e || 0) * .4) / n, 0, 1) * 100); }
function spark(W) {
  if (W.length < 2) return '';
  const t = W.map(w => +parseIso(w.date)), k = W.map(w => w.kg), a = Math.min(...k), b = Math.max(...k), x = i => 4 + (t[i] - t[0]) / (t[t.length - 1] - t[0] || 1) * 292, y = i => 46 - (k[i] - a) / (b - a || 1) * 38;
  return `<svg class="dp-sp" viewBox="0 0 300 54" preserveAspectRatio="none" aria-hidden="true"><polyline points="${W.map((_, i) => x(i).toFixed(1) + ',' + y(i).toFixed(1)).join(' ')}" fill="none" stroke="#8FCBA0" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
function vObj(c) {
  const g = c.goals, st = D.toS(g.start), cur = D.toS(g.current), tg = D.toS(g.target), W = byDate('dpeso'), last = W[W.length - 1];
  const kOk = !isNaN(cur) && !isNaN(tg), kp = !kOk ? 0 : cur <= tg ? 100 : isNaN(st) || st <= tg ? 0 : Math.round(D.clamp((st - cur) / (st - tg), 0, 1) * 100);
  const lost = W.length ? W[0].kg - last.kg : 0, sp = W.length > 1 ? (parseIso(last.date) - parseIso(W[0].date)) / 864e5 : 0, rate = sp >= 7 && lost > 0 ? lost / sp : .07;
  const wk = semana(c), ex = db.all('dextra'), cg = D.carga(wk, ex, GM.unidas(wk, ex)), lv = c.lv.tirage, n = D.CH.tirage.indexOf('tr1'), tp = pTiron(c), dias = (n - lv) * 14 - ((c.st.tirage || {}).e || 0) * 5;
  const card = (t, date, p, info, col, more = '') => `<section class="card s6 dp-obj">${H(t, date)}<div class="stat">${p}%</div>${bar(p, col)}<div class="muted">${info}</div>${more}</section>`;
  const falta = '<button class="dp-link" data-act="dpTab" data-v="ajustes">poner mi objetivo ›</button>';
  return `<div class="dp-grid">
    ${card(lv >= n ? 'dominadas' : 'primera dominada', lv >= n ? 'logrado ✓' : est(Math.max(1, dias)), tp, `etapa ${lv + 1} de 7 · ${D.E[D.CH.tirage[lv]].n}`, 'var(--acc)', '<button class="dp-link" style="justify-self:start" data-act="dpTab" data-v="progresion">ver el camino ›</button>')}
    ${card(isNaN(tg) ? '10 km' : `10 km en menos de ${esc(g.target)}`, kOk ? est(cur > tg ? Math.ceil(Math.log(cur / tg) / Math.log(1.005)) * 7 : 0) : '', kp, isNaN(tg) ? falta : `${isNaN(cur) ? 'todavía sin tiempo' : `ahora ${esc(g.current)} (${D.toT(cur / 10)}/km)`} · objetivo ${D.toT(tg / 10)}/km`, '#7E9FD6',
      '<form data-form="dpK10"><input type="text" name="v" placeholder="nuevo tiempo, ej. 58:30" aria-label="nuevo tiempo en 10 km"><button class="btn">ok</button></form>')}
    ${card('volumen de carrera', 'esta semana', g.km ? Math.round(D.clamp(cg.km / g.km, 0, 1) * 100) : 0, g.km ? `${cg.km} de ${g.km} km · previsto + contado` : `${cg.km} km previstos · ${falta}`, '#9A86C9')}
    ${card('peso', g.loss && W.length ? est((g.loss - lost) / rate) : '', g.loss ? Math.round(D.clamp(lost / g.loss, 0, 1) * 100) : 0, `${last ? `${last.kg} kg el ${fmt(last.date)}` : 'todavía sin peso'}${g.loss ? ` · objetivo −${g.loss} kg` : ' · ' + falta}`, '#8FCBA0',
      `${spark(W)}<form data-form="dpKg"><input type="text" inputmode="decimal" name="v" placeholder="peso de hoy (kg)" aria-label="peso de hoy en kg"><button class="btn">ok</button></form>${last ? `<button class="dp-link" style="justify-self:start" data-act="dpDel" data-id="${last.id}">borrar el último</button>` : ''}`)}</div>`;
}

/* ---------- progresión ---------- */
const vProg = c => `<p class="muted">toca la etapa donde estás de verdad.</p><div class="dp-grid">${Object.keys(D.CH).map(ch => `<section class="card s4">${H(D.CHN[ch], `${c.lv[ch]} / ${D.CH[ch].length} ✓`)}<div class="dp-tree">${D.CH[ch].map((id, i) => {
  const x = D.E[id], k = i < c.lv[ch] ? 'ok' : i === c.lv[ch] ? 'ya' : 'no';
  return `<button class="dp-st ${k}" data-act="dpNivel" data-ch="${ch}" data-v="${i}"><i>${k === 'ok' ? '✓' : i + 1}</i><span><b>${esc(x.n)}</b><small>${k === 'ya' ? 'ahora · ' : ''}${x.dose}</small></span>${D.fig(x.fig, 36)}</button>`; }).join('')}</div></section>`).join('')}</div>`;

/* ---------- cronómetro ---------- */
const T = { mode: 'emom', n: 12, rest: 90, t: 0, base: 0, at: 0, run: false, iv: null, ac: null, last: null, lock: null };
const OPT = { pausa: [60, 90, 120, 180], emom: [10, 12, 16, 20], amrap: [8, 12, 15, 20], tabata: [] };
const tot = () => (T.mode === 'pausa' ? T.rest : T.mode === 'tabata' ? 240 : T.n * 60);
function fase() {
  const all = tot(), t = Math.min(T.t, all), fin = t >= all;
  if (fin) return { rem: 0, frac: 1, lab: 'listo ✓', key: 'fin', mi: 0 };
  if (T.mode === 'pausa' || T.mode === 'amrap') return { rem: all - t, frac: t / all, lab: T.mode === 'pausa' ? 'pausa' : 'amrap', key: 0 };
  if (T.mode === 'tabata') { const c = t % 30, w = c < 20; return { rem: w ? 20 - c : 30 - c, frac: w ? c / 20 : (c - 20) / 10, lab: `${w ? 'dale' : 'descansa'} · ${Math.floor(t / 30) + 1} / 8`, key: Math.floor(t / 30) * 2 + (w ? 0 : 1) }; }
  const mi = Math.floor(t / 60) + 1; return { rem: 60 - t % 60, frac: (t % 60) / 60, lab: `minuto ${mi} / ${T.n}`, key: mi, mi };
}
const mmss = s => { s = Math.ceil(s); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function beep(f = 880, d = .18) { try { const o = T.ac.createOscillator(), g = T.ac.createGain(); o.frequency.value = f; g.gain.value = .15; o.connect(g); g.connect(T.ac.destination); o.start(); o.stop(T.ac.currentTime + d); } catch { /* sans son */ } }
function draw() {
  const r = $('#dpRing'); if (!r) return; const s = fase();
  r.setAttribute('stroke-dashoffset', 100 * s.frac); $('#dpRem').textContent = mmss(s.rem); $('#dpLab').textContent = s.lab;
  const p = $('#dpPlay'); p.textContent = T.run ? '❚❚' : '▶'; p.setAttribute('aria-label', T.run ? 'pausar' : 'empezar');
  document.querySelectorAll('[data-emo]').forEach(e => { e.style.opacity = !s.mi || s.mi % 2 === +e.dataset.emo ? 1 : .4; });
}
function parar() { if (T.run) T.t = Math.min(tot(), T.base + (Date.now() - T.at) / 1000); clearInterval(T.iv); T.run = false; T.lock?.release?.().catch(() => { }); T.lock = null; }
function tick() {
  T.t = T.base + (Date.now() - T.at) / 1000; const s = fase();
  if (s.key === 'fin') { parar(); beep(660, .6); } else if (T.last !== null && s.key !== T.last) beep();
  T.last = s.key; draw();
}
function andar() {
  try { T.ac ||= new (window.AudioContext || window.webkitAudioContext)(); T.ac.resume?.(); } catch { /* sans son */ }
  if (T.t >= tot()) T.t = 0;
  clearInterval(T.iv); T.base = T.t; T.at = Date.now(); T.run = true; T.last = fase().key; T.iv = setInterval(tick, 250);
  navigator.wakeLock?.request('screen').then(l => { if (T.run) T.lock = l; else l.release(); }).catch(() => { }); // l'écran du téléphone reste allumé
}
const cero = () => { parar(); T.t = 0; T.last = null; };
function vCrono(c) {
  const s = fase(), v = T.mode === 'pausa' ? T.rest : T.n, a = D.chainEx(c, 'pompes', 0, c.eq) || D.E.p, b = D.E['sq-saut'];
  return `<section class="dp-hero dp-tm"><div class="dp-btns">${Object.keys(OPT).map(m => `<button class="dp-gh ${T.mode === m ? 'on' : ''}" data-act="dpTm" data-v="${m}">${m}</button>`).join('')}</div>
    <div class="dp-btns">${OPT[T.mode].map(o => `<button class="dp-gh ${v === o ? 'on' : ''}" data-act="dpTv" data-v="${o}">${o} ${T.mode === 'pausa' ? 's' : 'min'}</button>`).join('') || '<span>8 vueltas · 20 s dale, 10 s descansa</span>'}</div>
    <div class="dp-ring"><svg viewBox="0 0 250 250" aria-hidden="true"><circle cx="125" cy="125" r="108" fill="none" stroke="#5B6D92" stroke-width="13"/><circle id="dpRing" cx="125" cy="125" r="108" fill="none" stroke="#F4C6D9" stroke-width="13" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 * s.frac}" transform="rotate(-90 125 125)"/></svg><div><b id="dpRem">${mmss(s.rem)}</b><small id="dpLab">${s.lab}</small></div></div>
    <div class="dp-btns"><button class="dp-gh" data-act="dpCero">a cero</button><button class="dp-play" id="dpPlay" data-act="dpPlay" aria-label="${T.run ? 'pausar' : 'empezar'}">${T.run ? '❚❚' : '▶'}</button><button class="dp-gh" data-act="dpSkip">saltar</button></div>
    ${ui.ses ? '<button class="dp-go" data-act="dpTab" data-v="hoy">volver a la sesión</button>' : ''}</section>
    ${T.mode === 'emom' ? `<section class="card" style="max-width:520px;margin:14px auto 0">${H('un minuto, un ejercicio')}<div data-emo="1">${exRow({ ...a, mus: 'minutos impares', dose: '8' }, 0)}</div><div data-emo="0">${exRow({ ...b, mus: 'minutos pares', dose: '10' }, 1)}</div></section>` : ''}`;
}

/* ---------- ajustes ---------- */
function vAjustes(c) {
  const g = c.goals, opt = (L, v) => L.map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${l}</option>`).join('');
  return `<div class="dp-grid">${GM.tarjeta()}<section class="card s6">${H('mi material')}<div class="dp-chips">${Object.entries(D.EQN).map(([k, l]) => `<button class="chip ${c.eq[k] ? 'on' : ''}" data-act="dpEq" data-v="${k}" aria-pressed="${!!c.eq[k]}">${c.eq[k] ? '✓ ' : ''}${l}</button>`).join('')}</div></section>
    <section class="card s6">${H('mi ritmo')}<div class="fgrid"><label>duración de una sesión<select data-change="dpNum" data-k="min">${opt([15, 25, 35, 45].map(v => [v, v + ' min']), c.min)}</select></label><label>días de descanso por semana<select data-change="dpNum" data-k="rest">${opt([0, 1, 2, 3].map(v => [v, v]), c.rest)}</select></label></div></section>
    <section class="card">${H('deportes con hora fija', '<button class="dp-link" data-act="dpSpAdd">+ añadir</button>')}${c.sports.map((s, i) => `<div class="dp-sp-row"><select data-change="dpSp" data-i="${i}" data-k="tipo" aria-label="tipo">${opt(Object.entries(D.SPORTS).map(([k, x]) => [k, x.n]), s.tipo)}</select>
      <input type="text" data-change="dpSp" data-i="${i}" data-k="n" value="${esc(s.n)}" placeholder="nombre (opcional)" aria-label="nombre"><select data-change="dpSp" data-i="${i}" data-k="day" aria-label="día">${opt(DL.map((n, j) => [j, n]), s.day)}</select><input type="time" data-change="dpSp" data-i="${i}" data-k="time" value="${esc(s.time)}" aria-label="hora">
      <button class="chip ${s.on !== false ? 'on' : ''}" data-act="dpSpOn" data-i="${i}">${s.on !== false ? 'activo' : 'en pausa'}</button><button class="ico" data-act="dpSpDel" data-i="${i}" aria-label="borrar">×</button></div>`).join('') || '<p class="muted">ninguno todavía. el resto de la semana se organiza alrededor de ellos.</p>'}</section>
    <section class="card">${H('mis objetivos')}<form data-form="dpGoals"><div class="fgrid"><label>10 km : tiempo que quiero<input type="text" name="target" value="${esc(g.target)}" placeholder="mm:ss"></label><label>10 km : tiempo al empezar<input type="text" name="start" value="${esc(g.start)}" placeholder="mm:ss"></label><label>km de carrera por semana<input type="text" inputmode="numeric" name="km" value="${esc(g.km)}"></label><label>peso a perder (kg, opcional)<input type="text" inputmode="decimal" name="loss" value="${esc(g.loss)}"></label></div><div class="dlg-actions"><button class="btn primary">guardar</button></div></form></section>
    <section class="card dp-imp">${H('traer los datos de mi app')}<p style="margin:0 0 8px">en tu app « hybride » : ajustes (la rueda) → « copier mes données ». luego pega aquí.</p><form data-form="dpImp" class="add"><textarea name="txt" placeholder="pega aquí" aria-label="datos de la app"></textarea><div class="dlg-actions"><button class="btn primary">traer</button></div></form></section></div>`;
}

/* ---------- page ---------- */
const TABS = [['hoy', 'hoy'], ['objetivos', 'objetivos'], ['progresion', 'progresión'], ['crono', 'cronómetro'], ['ajustes', 'ajustes']];
function render() {
  GM.auto();
  const c = cfg();
  return `<h1 class="title">nutrición & deporte</h1><p class="subtitle">tu semana se organiza sola alrededor de tus deportes y tu trabajo</p>
    <div class="filters" style="margin-top:0">${TABS.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-act="dpTab" data-v="${k}">${l}${k === 'crono' && T.run ? ' ●' : ''}</button>`).join('')}</div>
    ${{ hoy: vHoy, objetivos: vObj, progresion: vProg, crono: vCrono, ajustes: vAjustes }[ui.tab](c)}`;
}
const dec = v => parseFloat(String(v || '').replace(',', '.'));
const sport = (i, patch) => save({ sports: cfg().sports.map((s, j) => (j === +i ? { ...s, ...patch } : s)) });

export default {
  render,
  reset() { ui.ses = false; ui.tab = 'hoy'; ui.off = 0; ui.day = null; },
  actions: {
    ...GM.actions,
    dpTab(el, ctx) { ui.tab = el.dataset.v; ctx.render(); window.scrollTo(0, 0); },
    dpOff(el, ctx) { ui.off = el.dataset.v === '0' ? 0 : ui.off + +el.dataset.v; ui.day = null; ctx.render(); },
    dpVer(el, ctx) { ui.day = ui.day === el.dataset.d ? null : el.dataset.d; ctx.render(); },
    dpDia(el, ctx) {
      const lim = iso(addDays(today(), -60)), dias = Object.fromEntries(Object.entries(cfg().dias).filter(([d]) => d >= lim));
      if (el.dataset.v) dias[el.dataset.d] = el.dataset.v; else delete dias[el.dataset.d];
      save({ dias }); ctx.render(); toast('semana reorganizada ✿');
    },
    dpModo(el, ctx) { setHoy({ [el.dataset.v]: !hoy()[el.dataset.v] }); ctx.render(); },
    dpStart(el, ctx) { ui.ses = true; ctx.render(); window.scrollTo(0, 0); },
    dpSalir(el, ctx) { ui.ses = false; ctx.render(); },
    dpContar() { const f = $('#dpContar textarea'); f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); },
    dpFeel(el, ctx) { const f = { ...hoy().feel }, k = el.dataset.x; if (f[k] === el.dataset.v) delete f[k]; else f[k] = el.dataset.v; setHoy({ feel: f }); ctx.render(); },
    dpPausa(el, ctx) { cero(); T.mode = 'pausa'; T.rest = 90; andar(); ui.tab = 'crono'; ctx.render(); window.scrollTo(0, 0); },
    dpFin(el, ctx) {
      const c = cfg(), s = sesion(c, todayIso()); if (!s || logHoy()) return;
      const feel = hoy().feel || {}, r = D.progress(c, s.ex, feel);
      db.put('dsesion', { id: M.stableId('dsesion|' + todayIso()), date: todayIso(), t: s.t, title: s.title, ex: s.ex.map(x => x.n), feel, antes: { lv: c.lv, st: c.st } });
      save({ lv: r.lv, st: r.st }); setHoy({ feel: {} }); ui.ses = false; ctx.render(); window.scrollTo(0, 0);
      toast(r.msg.length ? r.msg.join(' · ') + ' ✿' : 'sesión guardada ✿ bien hecho', 5000);
    },
    dpDeshacer(el, ctx) { const l = db.get(el.dataset.id); if (!l) return; if (l.antes) save(l.antes); setHoy({ feel: l.feel || {} }); db.del(l.id); ctx.render(); },
    dpDel(el, ctx) { if (confirm('¿borrar?')) { db.del(el.dataset.id); ctx.render(); } },
    dpNivel(el, ctx) { const c = cfg(), ch = el.dataset.ch, i = +el.dataset.v; save({ lv: { ...c.lv, [ch]: i }, st: { ...c.st, [ch]: { e: 0, h: 0 } } }); ctx.render(); toast('nivel : ' + D.E[D.CH[ch][i]].n); },
    dpEq(el, ctx) { const c = cfg(); save({ eq: { ...c.eq, [el.dataset.v]: !c.eq[el.dataset.v] } }); ctx.render(); },
    dpSpAdd(el, ctx) { save({ sports: [...cfg().sports, { tipo: 'otro', n: '', day: 0, time: '18:00', on: true }] }); ctx.render(); },
    dpSpOn(el, ctx) { sport(el.dataset.i, { on: cfg().sports[+el.dataset.i].on === false }); ctx.render(); },
    dpSpDel(el, ctx) { if (!confirm('¿borrar este deporte?')) return; save({ sports: cfg().sports.filter((_, j) => j !== +el.dataset.i) }); ctx.render(); },
    dpTm(el, ctx) { cero(); T.mode = el.dataset.v; if (!OPT[T.mode].includes(T.n)) T.n = 12; ctx.render(); },
    dpTv(el, ctx) { cero(); if (T.mode === 'pausa') T.rest = +el.dataset.v; else T.n = +el.dataset.v; ctx.render(); },
    dpPlay() { if (T.run) parar(); else andar(); draw(); },
    dpCero() { cero(); draw(); },
    dpSkip() { const was = T.run, st = T.mode === 'tabata' ? 30 : 60; parar(); T.t = T.mode === 'emom' || T.mode === 'tabata' ? Math.min(tot(), (Math.floor(T.t / st) + 1) * st) : tot(); if (was && T.t < tot()) andar(); draw(); },
  },
  inputs: { dpTxt(el) { ui.txt = el.value; } },
  changes: {
    ...GM.changes,
    dpNum(el, ctx) { save({ [el.dataset.k]: +el.value }); ctx.render(); toast('guardado'); },
    dpSp(el, ctx) { const k = el.dataset.k; sport(el.dataset.i, { [k]: k === 'day' ? +el.value : el.value.trim() }); if (el.tagName === 'SELECT') ctx.render(); },
  },
  forms: {
    dpRecup(f, ctx) { save({ recup: { d: todayIso(), bb: f.bb.value.trim(), sl: f.sl.value.trim().replace(',', '.').replace(/^(\d+)\s*[h:]\s*(\d+)$/, (m, a, b) => String(Math.round((+a + b / 60) * 100) / 100)), fc: f.fc.value.trim() } }); ctx.render(); toast(D.bajo(cfg().recup) ? 'recuperación baja : sesión más suave' : 'guardado ✿'); },
    dpExtra(f, ctx) {
      const txt = f.txt.value.trim(); if (!txt) return toast('escribe primero lo que hiciste');
      db.put('dextra', { ...D.parse(txt), txt, date: f.day.value, created: new Date().toISOString() }); ui.txt = ''; ctx.render(); toast('añadida a la carga de la semana ✿');
    },
    dpK10(f, ctx) { const v = f.v.value.trim(), g = cfg().goals; if (isNaN(D.toS(v))) return toast('escribe el tiempo así : 58:30'); save({ goals: { ...g, current: v, start: g.start || v } }); ctx.render(); },
    dpKg(f, ctx) { const v = dec(f.v.value); if (!(v > 20 && v < 300)) return toast('escribe tu peso en kg'); db.put('dpeso', { id: M.stableId('dpeso|' + todayIso()), date: todayIso(), kg: v }); ctx.render(); },
    dpGoals(f, ctx) {
      const t = f.target.value.trim(), s = f.start.value.trim(); if ((t && isNaN(D.toS(t))) || (s && isNaN(D.toS(s)))) return toast('escribe los tiempos así : 58:30');
      save({ goals: { ...cfg().goals, target: t, start: s, km: dec(f.km.value) || '', loss: dec(f.loss.value) || '' } }); ctx.render(); toast('guardado ✿');
    },
    dpImp(f, ctx) {
      let r; try { r = D.fromHybride(f.txt.value); } catch (e) { return toast(e.message, 6000); }
      if (!vacio(cfg()) && !confirm('ya tienes ajustes aquí. ¿reemplazarlos por los de tu app? (tus sesiones y pesos se quedan)')) return;
      const { dias, recup } = cfg(); save({ ...r.cfg, dias, recup });
      // id fixe par contenu : importer deux fois ne crée pas de doublon, et ce qui existe déjà dans tide n'est pas remplacé
      const put = (k, key, o) => { const id = M.stableId(k + '|' + key); if (!db.get(id)) db.put(k, { ...o, id }); };
      r.pesos.forEach(p => put('dpeso', p.date, p)); r.logs.forEach(l => put('dsesion', l.date, l)); r.extras.forEach(e => put('dextra', e.date + '|' + e.txt, e));
      ui.tab = 'hoy'; ctx.render(); window.scrollTo(0, 0); toast(`listo ✿ ${r.cfg.sports.length} deportes · ${r.logs.length} sesiones · ${r.extras.length} contadas · ${r.pesos.length} pesos`, 7000);
    },
  },
};
