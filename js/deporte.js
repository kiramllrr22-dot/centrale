// deporte : le moteur repris de l'appli « hybride » de kira (calculs seuls, ni base ni affichage).
// semaine = séances fixes d'abord, puis renfo et course placés autour (jambes lourdes jamais deux jours de suite si possible).
import { iso, parseIso, addDays, mondayOf, pad } from './util.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const toS = t => { const m = String(t || '').match(/^\s*(\d+):(\d{1,2})\s*$/); return m ? +m[1] * 60 + +m[2] : NaN; };
export const toT = s => { const r = Math.round(s); return Math.floor(r / 60) + ':' + pad(r % 60); };
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
const dayNo = d => { const x = parseIso(d); return Math.round(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5); };

/* ---------- les bonshommes : [tracé, tête x, tête y] ---------- */
const FIG = {
  susp: ['M10 8H46M22 8L26 26M34 8L30 26M28 26V40M28 40L25 52M28 40L31 52', 28, 20],
  row: ['M4 50H52M30 16H52M8 48L34 31M33 31L38 17', 38, 27],
  neg: ['M10 16H46M22 16L26 24M34 16L30 24M28 17V36M28 36L25 48M28 36L31 48M44 26V44M40 40L44 44L48 40', 28, 11],
  pull: ['M10 16H46M22 16L26 24M34 16L30 24M28 17V36M28 36L25 48M28 36L31 48', 28, 11],
  push: ['M4 46H52M12 34L44 42M14 35V46M44 42L50 45', 8, 31],
  rollout: ['M4 53H52M30 45H50M10 51L18 42L34 36M34 36L38 45M32 49a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M44 49a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 38, 31],
  squat: ['M24 17L18 32L32 33L30 48M24 20L40 22M4 50H52', 24, 12],
  lunge: ['M26 16V32M26 32L36 40L36 50M26 32L16 44L8 48M4 52H52', 26, 11],
  plank: ['M4 46H52M12 34L44 40M12 34V46M12 46H18M44 40L48 46', 8, 31],
  hollow: ['M4 48H52M16 36Q28 44 40 36M40 36L50 30M16 36L6 28', 11, 32],
  ytw: ['M4 46H52M14 40H38M38 40L50 42M14 39L4 30M15 39L8 28', 10, 36],
  bridge: ['M12 46L26 36L38 40L42 48M4 50H52', 8, 44],
  calf: ['M28 15V34M28 34L27 47M28 34L29 47M24 47H32M28 20L22 30M28 20L34 30M4 52H52', 28, 10],
  jump: ['M28 15V30M28 18L20 8M28 18L36 8M28 30L22 38L26 44M28 30L34 38L30 44M10 52H46M18 48H22M34 48H38', 28, 10],
  run: ['M28 15L26 30M26 30L34 38L30 48M26 30L18 38L12 36M28 18L36 24L40 18M28 18L20 24', 29, 10],
};
export const fig = (k, size, sw = 3) => { const f = FIG[k] || FIG.plank; return `<svg class="dp-fig" width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true"><g stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${f[0]}"/><circle cx="${f[1]}" cy="${f[2]}" r="4"/></g></svg>`; };

/* ---------- exercices : id, nom, famille, muscles, matériel, dose, bonhomme ---------- */
const RAW = [
  ['susp-p', 'colgarse de la barra', 'tirage', 'dorsales · antebrazos', 'barre', '3 × 30 s', 'susp'],
  ['susp-a', 'colgarse activa (escápulas)', 'tirage', 'dorsales · trapecio bajo', 'barre', '4 × 20 s', 'susp'],
  ['row-a', 'remo australiano', 'tirage', 'dorsales · romboides · bíceps', 'table', '4 × 8', 'row'],
  ['neg', 'dominada negativa', 'tirage', 'dorsales · bíceps · bajar en 5 s', 'barre', '4 × 3', 'neg'],
  ['tr1', 'primera dominada', 'tirage', 'dorsales · bíceps', 'barre', '5 × 1', 'pull'],
  ['tr5', '5 dominadas', 'tirage', 'dorsales · bíceps', 'barre', '4 × 3–5', 'pull'],
  ['mu', 'muscle-up', 'tirage', 'dorsales · pectorales · tríceps', 'barre', '5 × 1', 'pull'],
  ['p-mur', 'flexiones en la pared', 'pompes', 'pectorales · tríceps', '', '3 × 12', 'push'],
  ['p-incl', 'flexiones inclinadas (mesa)', 'pompes', 'pectorales · tríceps', 'table', '3 × 10', 'push'],
  ['p-gen', 'flexiones de rodillas', 'pompes', 'pectorales · tríceps', '', '3 × 10', 'push'],
  ['p', 'flexiones', 'pompes', 'pectorales · tríceps · abdomen', '', '4 × 8', 'push'],
  ['p-diam', 'flexiones diamante', 'pompes', 'tríceps · pectorales', '', '4 × 6', 'push'],
  ['p-arch', 'flexiones arquero', 'pompes', 'pectorales · un brazo a la vez', '', '4 × 4 / lado', 'push'],
  ['sk-mc', 'escaladores deslizados', 'skate', 'abdomen · caderas · pies en la patineta', 'skate', '3 × 30 s', 'rollout'],
  ['sk-rg', 'roll-out en patineta (rodillas)', 'skate', 'abdomen · manos en la patineta', 'skate', '3 × 8', 'rollout'],
  ['sk-kt', 'rodillas al pecho en patineta', 'skate', 'abdomen · hombros · pies en la patineta', 'skate', '3 × 10', 'rollout'],
  ['sk-pk', 'pike en patineta', 'skate', 'abdomen · hombros · isquios', 'skate', '3 × 8', 'rollout'],
  ['sk-rd', 'roll-out de pie en patineta', 'skate', 'todo el abdomen', 'skate', '3 × 5', 'rollout'],
  ['sq', 'sentadillas', 'jambes', 'cuádriceps · glúteos', '', '3 × 15', 'squat'],
  ['f-arr', 'zancadas atrás', 'jambes', 'cuádriceps · glúteos · equilibrio', '', '3 × 10 / lado', 'lunge'],
  ['bulg', 'zancadas búlgaras', 'jambes', 'cuádriceps · glúteos · pie de atrás en una silla', '', '3 × 8 / lado', 'lunge'],
  ['pist-a', 'pistol squat con ayuda', 'jambes', 'cuádriceps · tobillos', '', '3 × 5 / lado', 'squat'],
  ['pist', 'pistol squat', 'jambes', 'cuádriceps · glúteos · tobillos', '', '3 × 4 / lado', 'squat'],
  ['planche', 'plancha', 'gainage', 'abdomen', '', '3 × 40 s', 'plank'],
  ['deadbug', 'dead bug', 'gainage', 'abdomen profundo', '', '3 × 10 / lado', 'hollow'],
  ['hollow', 'hollow hold', 'gainage', 'abdomen', '', '3 × 30 s', 'hollow'],
  ['lsit', 'l-sit en el suelo', 'gainage', 'abdomen · tríceps', '', '5 × 10 s', 'hollow'],
  ['ytw', 'y-t-w en el suelo', 'prev', 'manguito rotador · cuida los hombros', '', '2 × 10', 'ytw'],
  ['rot-el', 'rotaciones externas con elástico', 'prev', 'manguito rotador', 'elastique', '3 × 12', 'ytw'],
  ['scap-p', 'flexiones escapulares', 'prev', 'serratos · estabilidad de los hombros', '', '2 × 12', 'push'],
  ['superman', 'superman', 'prev', 'lumbares · parte de atrás de los hombros', '', '3 × 10', 'hollow'],
  ['sk-flat', 'zancadas laterales deslizadas', 'uni', 'aductores · glúteos · pie en la patineta', 'skate', '3 × 8 / lado', 'lunge'],
  ['sk-ham', 'curl de isquios en patineta', 'uni', 'isquios · glúteos · talones en la patineta', 'skate', '3 × 10', 'bridge'],
  ['pont1', 'puente de glúteos a una pierna', 'uni', 'glúteos · isquios', '', '3 × 10 / lado', 'bridge'],
  ['copen', 'plancha copenhague', 'uni', 'aductores · rodillas', '', '3 × 15 s / lado', 'plank'],
  ['mollet1', 'pantorrillas a una pierna', 'chev', 'pantorrillas · tobillos', '', '3 × 15 / lado', 'calf'],
  ['equil', 'equilibrio a una pierna, ojos cerrados', 'chev', 'tobillos · propiocepción', '', '3 × 30 s / lado', 'calf'],
  ['s-lat', 'saltos laterales', 'plio', 'tobillos · reactividad', '', '3 × 20', 'jump'],
  ['sq-saut', 'sentadillas con salto', 'plio', 'cuádriceps · explosividad', '', '3 × 8', 'jump'],
  ['f-saut', 'zancadas con salto', 'plio', 'piernas · explosividad', '', '3 × 6 / lado', 'jump'],
  ['burpee', 'burpees', 'cardio', 'todo el cuerpo · cardio', '', '40 s', 'jump'],
  ['jj', 'jumping jacks', 'cardio', 'cardio', '', '40 s', 'jump'],
  ['mc', 'escaladores', 'cardio', 'abdomen · cardio', '', '40 s', 'plank']];
export const E = {};
RAW.forEach(([id, n, cat, mus, eq, dose, f]) => { E[id] = { id, n, cat, mus, eq: eq ? [eq] : [], dose, fig: f }; });
// arbres de progression (du plus facile au plus dur)
export const CH = { tirage: ['susp-p', 'susp-a', 'row-a', 'neg', 'tr1', 'tr5', 'mu'], pompes: ['p-mur', 'p-incl', 'p-gen', 'p', 'p-diam', 'p-arch'], skate: ['sk-mc', 'sk-rg', 'sk-kt', 'sk-pk', 'sk-rd'], jambes: ['sq', 'f-arr', 'bulg', 'pist-a', 'pist'], gainage: ['planche', 'deadbug', 'hollow', 'lsit'] };
export const CHN = { tirage: 'dominadas', pompes: 'flexiones', skate: 'patineta', jambes: 'piernas', gainage: 'abdomen' };
export const EQN = { barre: 'barra de dominadas', table: 'mesa', skate: 'patineta', elastique: 'elástico' };

/* ---------- sports fixes au choix : z = charge par zone, duro = jambes lourdes ---------- */
export const SPORTS = {
  hyrox: { n: 'hyrox', z: { jambes: 3, cardio: 3, epaules: 1 }, duro: 1, fig: 'run', why: 'cuenta para el volumen de carrera y la carga de piernas.' },
  crossfit: { n: 'crossfit', z: { jambes: 2, cardio: 2, haut: 2, epaules: 2 }, duro: 1, fig: 'jump', why: 'todo el cuerpo : el resto de la semana se organiza alrededor.' },
  squash: { n: 'squash', z: { chevilles: 3, cardio: 3, jambes: 2 }, duro: 1, fig: 'lunge', why: 'cambios de dirección : el día antes, nada de piernas pesadas.' },
  kinball: { n: 'kin-ball', z: { epaules: 3, jambes: 2, chevilles: 2, cardio: 1 }, duro: 1, fig: 'jump', why: 'explosividad y hombros : la fuerza de la semana te protege los hombros.' },
  equipo: { n: 'deporte de equipo', z: { cardio: 3, jambes: 2, chevilles: 2 }, duro: 1, fig: 'jump', why: 'cardio y cambios de dirección.' },
  natation: { n: 'natación', z: { epaules: 2, cardio: 2, haut: 1 }, fig: 'hollow', why: 'cardio suave para los hombros y la recuperación.' },
  bici: { n: 'bici', z: { cardio: 2, jambes: 2 }, fig: 'squat', why: 'cardio sin impacto.' },
  yoga: { n: 'yoga · movilidad', z: { haut: 1 }, fig: 'ytw', why: 'movilidad y recuperación.' },
  otro: { n: 'otro', z: { cardio: 2, jambes: 1, haut: 1 }, fig: 'jump', why: '' },
};
const ZL = { 'c-frac': { cardio: 3, jambes: 2, chevilles: 1 }, 'c-long': { cardio: 2, jambes: 2, chevilles: 1 }, 'r-tirage': { haut: 3, epaules: 1 }, 'r-uni': { jambes: 3, chevilles: 2 }, 'r-push': { haut: 2, epaules: 2 }, circuit: { cardio: 2, jambes: 1, haut: 1 } };
const NOM = { 'c-frac': 'series de carrera', 'c-long': 'carrera larga', 'r-uni': 'piernas', 'r-tirage': 'tirón', 'r-push': 'empuje', circuit: 'circuito' };
const DURO = ['c-frac', 'c-long', 'r-uni'];
export const KM = { 'c-frac': 9, 'c-long': 12 };
export const ZN = { jambes: ['piernas', '#D98DAE'], cardio: ['cardio', '#7E9FD6'], haut: ['espalda y brazos', '#8A95B5'], epaules: ['hombros', '#E2B95C'], chevilles: ['tobillos', '#8FCBA0'] };
const duro = x => (x.fixed ? !!SPORTS[x.type]?.duro : DURO.includes(x.type));
export const colorOf = x => (x.fixed ? '#D98DAE' : x.type.startsWith('c-') ? '#8FCBA0' : x.type === 'circuit' ? '#E6C36A' : '#7E9FD6');
export const nameOf = x => (x.fixed ? x.n : NOM[x.type]);
export const figOf = x => (x.fixed ? SPORTS[x.type]?.fig || 'jump' : { 'c-frac': 'run', 'c-long': 'run', 'r-uni': 'lunge', 'r-tirage': 'pull', 'r-push': 'push', circuit: 'jump' }[x.type]);

// réglages vides (les valeurs de kira sont seulement dans sa base)
export const DEF = { eq: { barre: false, table: false, skate: false, elastique: false }, min: 35, rest: 1, sports: [], goals: { target: '', current: '', start: '', loss: '', km: '' }, lv: { tirage: 0, pompes: 0, skate: 0, jambes: 0, gainage: 0 }, st: {}, recup: null, dias: {} };
export const withDef = s => ({ ...DEF, ...s, eq: { ...DEF.eq, ...s.eq }, goals: { ...DEF.goals, ...s.goals }, lv: { ...DEF.lv, ...s.lv }, st: { ...s.st }, dias: { ...s.dias }, sports: s.sports || [] });

/* ---------- la semaine ---------- */
// hechas : { jour: type } = séances déjà terminées, elles ne bougent plus quand la semaine se réorganise
// blocked : { 'aaaa-mm-jj': nom de la course } ; cfg.dias : { jour: 'libre' (entraînement quand même) | 'descanso' }
export function plan(cfg, monday, blocked = {}, hechas = {}) {
  const wk = Array.from({ length: 7 }, (_, i) => { const d = iso(addDays(monday, i)), o = cfg.dias?.[d]; return { d, items: [], work: o !== 'libre' && blocked[d] || null, off: o === 'descanso' }; });
  const closed = x => !!(x.work || x.off);
  cfg.sports.filter(s => s.on !== false).forEach(s => { const w = wk[s.day]; if (w && !closed(w)) w.items.push({ type: SPORTS[s.tipo] ? s.tipo : 'otro', fixed: true, time: s.time || '', n: s.n || SPORTS[s.tipo]?.n || 'deporte' }); });
  wk.forEach(w => w.items.sort((a, b) => a.time.localeCompare(b.time)));
  wk.forEach(w => { if (NOM[hechas[w.d]] && !w.items.length) { w.items.push({ type: hechas[w.d] }); w.work = null; w.off = false; } });
  const has = (i, f) => i >= 0 && i < 7 && wk[i].items.some(f), is = (...t) => x => t.includes(x.type);
  let rest = cfg.rest - wk.filter(w => w.off).length; // un jour de repos choisi à la main compte comme repos
  for (const t of ['r-tirage', 'c-long', 'c-frac', 'r-uni', 'r-push', 'circuit']) {
    if (wk.some(w => w.items.some(x => x.type === t))) continue;
    const free = wk.filter(w => !w.items.length && !closed(w)).length;
    if (free <= Math.max(0, rest)) break;
    const hv = DURO.includes(t); let best = -1, bp = 1e9;
    for (let i = 0; i < 7; i++) {
      if (wk[i].items.length || closed(wk[i])) continue;
      let p = i * .01;
      if (hv) { if (has(i - 1, duro)) p += 6; if (has(i + 1, duro)) p += 6; }
      if (t === 'c-long') p += i >= 5 ? -3 : 2;
      if (t === 'c-frac' && has(i - 1, is('hyrox'))) p += 4;
      if (t === 'r-tirage') { if (has(i + 1, is('hyrox', 'squash'))) p -= 3; if (has(i - 1, is('kinball')) || has(i + 1, is('kinball'))) p += 2; }
      if (t === 'r-push' && has(i + 1, is('kinball'))) p += 3;
      if (p < bp) { bp = p; best = i; }
    }
    if (best >= 0) wk[best].items.push({ type: t });
  }
  return wk;
}

/* ---------- la séance d'un jour ---------- */
const avail = (ex, eq) => ex.eq.every(k => eq[k]);
export function chainEx(cfg, ch, off, eq) { const c = CH[ch]; for (let i = clamp(cfg.lv[ch] + off, 0, c.length - 1); i >= 0; i--) if (avail(E[c[i]], eq)) return E[c[i]]; return null; }
function pick(cat, r, eq) { const l = Object.values(E).filter(x => x.cat === cat && avail(x, eq)); return l.length ? l[Math.floor(r() * l.length)] : null; }
export const bajo = rc => !!rc && ((+rc.bb && +rc.bb < 35) || (+rc.sl && +rc.sl < 6));

// opts : { m15, hotel, recup } — seulement pour aujourd'hui ; next = premier sport du lendemain
export function session(cfg, day, next, opts = {}) {
  const it = day.items[0]; if (!it) return null;
  const t = it.type;
  if (it.fixed) return { t, fixed: true, title: it.n, kick: 'sesión fija' + (it.time ? ' · ' + it.time : ''), why: SPORTS[t].why ? [SPORTS[t].why] : [], ex: [], fig: SPORTS[t].fig };
  const eq = opts.hotel ? {} : cfg.eq, r = rng(dayNo(day.d) * 7 + 1), light = bajo(opts.recup), on = id => cfg.sports.some(s => s.tipo === id && s.on !== false);
  const nEx = opts.m15 ? 3 : cfg.min <= 25 ? 4 : 5;
  let dur = opts.m15 ? 15 : cfg.min, ex = [], title; const why = [];
  const add = x => { if (x && !ex.some(e => e.id === x.id)) ex.push(x); };
  const core = () => (eq.skate ? chainEx(cfg, 'skate', 0, eq) : chainEx(cfg, 'gainage', 0, eq));
  if (t === 'r-tirage') {
    const main = chainEx(cfg, 'tirage', 0, eq);
    if (main) {
      title = 'tirón + abdomen'; add(main); add(chainEx(cfg, 'tirage', -1, eq)); add(core());
      why.push(`${main.n} : tu etapa de ahora${cfg.lv.tirage < 4 ? ' hacia la primera dominada' : ''}.`);
    } else { title = 'espalda + abdomen'; add(E.superman); add(chainEx(cfg, 'pompes', 0, eq)); why.push('sin barra ni mesa : trabajo de espalda en el suelo.'); }
    if (on('kinball')) { add(E.ytw); why.push('y-t-w cuida tus hombros para el kin-ball.'); }
    if (main) add(chainEx(cfg, 'tirage', -2, eq)); add(core()); add(chainEx(cfg, 'gainage', 0, eq)); add(E.ytw);
    if (next && duro(next)) why.push(`solo la parte de arriba : piernas frescas para mañana (${nameOf(next)}).`);
  } else if (t === 'r-uni') {
    title = light ? 'piernas + equilibrio' : 'piernas + saltos';
    add(chainEx(cfg, 'jambes', 0, eq)); add(eq.skate ? E['sk-flat'] : pick('uni', r, eq)); add(pick('chev', r, eq));
    if (!light) add(pick('plio', r, eq)); add(eq.skate ? E['sk-ham'] : E.copen); add(chainEx(cfg, 'gainage', 0, eq));
    why.push(on('squash') ? 'apoyo en una pierna y cambios de dirección : tobillos y rodillas fuertes para el squash.' : 'fuerza en una pierna y tobillos reactivos.');
  } else if (t === 'r-push') {
    title = 'empuje + abdomen';
    add(chainEx(cfg, 'pompes', 0, eq)); add(E['scap-p']); add(core()); add(E.superman); add(chainEx(cfg, 'gainage', 0, eq));
    why.push('equilibra el trabajo de tirón y estabiliza los hombros.');
  } else if (t === 'circuit') {
    title = 'circuito emom'; add(chainEx(cfg, 'pompes', 0, eq)); if (!light) add(pick('plio', r, eq)); add(pick('cardio', r, eq)); add(chainEx(cfg, 'gainage', 0, eq));
    why.push('cardio corto, fácil de recuperar.');
  } else {
    const tg = toS(cfg.goals.target), pace = x => (isNaN(tg) ? null : toT((tg + x) / 10) + '/km');
    if (t === 'c-frac') {
      title = 'series de carrera'; dur = 55;
      ex = [{ id: 'run1', n: 'calentamiento', mus: 'trote fácil', dose: '15 min', fig: 'run' }, { id: 'run2', n: light ? '4 × 800 m' : '6 × 800 m', mus: `${pace(-90) ? 'a ' + pace(-90) : 'rápido, pero parejo'}, 2 min de trote entre cada uno`, dose: light ? '4 × 800' : '6 × 800', fig: 'run' }, { id: 'run3', n: 'vuelta a la calma', mus: 'trote muy fácil', dose: '10 min', fig: 'run' }];
      why.push(pace(0) ? `un poco más rápido que tu ritmo objetivo (${pace(0)}) : así sube tu velocidad en 10 km.` : 'sube tu velocidad. pon tu tiempo de 10 km en objetivos y te calculo el ritmo.');
    } else {
      title = 'carrera larga'; dur = 70;
      ex = [{ id: 'run4', n: 'carrera larga', mus: pace(500) ? `fácil, a ${pace(500)} más o menos` : 'fácil : puedes hablar mientras corres', dose: light ? '8 km' : '12 km', fig: 'run' }];
      why.push('resistencia de base : la salida más importante para aguantar el ritmo.');
    }
    if (light) why.push('dormiste poco o tienes poca batería : hoy, más corto y más suave.');
    return { t, title, kick: dur + ' min', why, ex, fig: 'run', dur };
  }
  if (t !== 'circuit') [E.superman, E['scap-p']].forEach(x => { if (ex.length < Math.min(4, nEx)) add(x); }); // premiers niveaux : assez d'exercices quand même
  ex = ex.slice(0, nEx).map(x => ({ ...x, dose: opts.m15 ? x.dose.replace(/^\d+ ×/, '2 ×') : light ? x.dose.replace(/^(\d+) ×/, (m, a) => Math.max(2, a - 1) + ' ×') : x.dose }));
  if (light) why.push('recuperación baja : una serie menos y sin saltos.');
  if (opts.hotel) why.push('sin material : solo ejercicios en el suelo.');
  return { t, title, kick: dur + ' min', why, ex, fig: figOf(it), dur };
}

/* ---------- charge et km de la semaine ---------- */
// une séance racontée remplace la séance fixe ou la course prévue ce jour-là (sinon elle compterait deux fois).
// montre garmin : `unidas` = { jour: [{ g, extra?, item? }] } (js/garmin.js) — reconnue = complète la séance, sinon = séance en plus.
export function carga(wk, extras, unidas = {}) {
  const z = { jambes: 0, cardio: 0, haut: 0, epaules: 0, chevilles: 0 }; let km = 0;
  const suma = (Z, i) => { for (const k in Z) z[k] = (z[k] || 0) + Z[k] * (i >= 8 ? 1 : .6); };
  const corre = g => (/running|^run|treadmill/.test(g.tipo) ? +g.km || 0 : 0);
  wk.forEach(w => {
    const X = extras.filter(e => e.date === w.d), U = unidas[w.d] || [];
    w.items.forEach(x => {
      const g = U.find(u => u.item === x)?.g;
      if (!g && (x.fixed ? X.length : KM[x.type] && X.some(e => e.km))) return;
      const m = (x.fixed ? SPORTS[x.type].z : ZL[x.type]) || {};
      for (const k in m) z[k] += m[k];
      km += g ? corre(g) : (!x.fixed && KM[x.type]) || 0;
    });
    X.forEach(e => { const g = U.find(u => u.extra === e)?.g; suma(e.z, e.i); km += (g && corre(g)) || +e.km || 0; });
    U.filter(u => !u.extra && !u.item).forEach(u => { suma(u.g.z, u.g.i); km += corre(u.g); });
  });
  const t = Object.values(z).reduce((a, b) => a + b, 0);
  return { z, km: Math.round(km * 10) / 10, nivel: t > 38 ? 'alta' : t > 26 ? 'moderada' : 'ligera' };
}

/* ---------- raconter une séance (mots-clés, en espagnol ou en français) ---------- */
const PAL = [
  [/\bkm\b|\bcorr(er|í|i|ida)|\bcarrera|\btrot|\bcourse|\brun\b|\bfooting|\bcour(u|ir)/, { cardio: 2, jambes: 1 }, 'carrera'],
  [/\bsled|\btrineo|\btraîneau|\bluge/, { jambes: 2 }, 'sled'], [/\bwall ?ball/, { jambes: 1, epaules: 2 }, 'wall balls'],
  [/\bzancada|\bfente|\blunge/, { jambes: 2 }, 'zancadas'], [/\bsentadilla|\bsquats?\b/, { jambes: 2 }, 'sentadillas'],
  [/\bburpee/, { cardio: 2, haut: 1 }, 'burpees'], [/\bski ?erg|\bski\b/, { cardio: 2, haut: 1 }, 'ski erg'], [/\bremo\b|\brameur|\brow(er|ing)?\b/, { cardio: 2, haut: 1 }, 'remo'],
  [/\bfarmer|\bcarry|\bporté/, { haut: 2 }, 'farmers carry'], [/\bsalto|\bsaut|\bjump|\bbox\b/, { chevilles: 2, jambes: 1 }, 'saltos'],
  [/\bflexion|\bpompe|\bpush[ -]?up/, { haut: 2 }, 'flexiones'], [/\bdominada|\btraction|\bpull[ -]?up/, { haut: 2 }, 'dominadas'],
  [/\bnad(é|ar|ando)|\bnataci|\bnatation|\bnag/, { epaules: 2, cardio: 2, haut: 1 }, 'natación'], [/\bbici|\bvélo|\bvelo\b/, { cardio: 2, jambes: 2 }, 'bici']];
export function parse(txt) {
  const s = ' ' + txt.toLowerCase().normalize('NFC') + ' ', z = {}, hit = [];
  PAL.forEach(([re, m, n]) => { if (re.test(s)) { for (const k in m) z[k] = (z[k] || 0) + m[k]; hit.push(n); } });
  const num = x => parseFloat(x.replace(',', '.'));
  // « 4 x 1 km » ou « 4 vueltas de 1 km » : les tours multiplient la distance (si une seule distance est écrite)
  const tours = +(s.match(/(\d+)\s*(vueltas|rondas|tours|x|×)(?![a-z])/) || [])[1] || 1, K = [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*km\b/g)].map(m => num(m[1]));
  const km = K.length === 1 ? K[0] * tours : K.reduce((a, b) => a + b, 0);
  const h = s.match(/(\d+)\s*h\s*(\d{1,2})?(?![a-z])/), m = s.match(/(\d+)\s*(min|')/);
  const min = h ? +h[1] * 60 + +(h[2] || 0) + (!h[2] && m ? +m[1] : 0) : m ? +m[1] : null;
  const i = /muert|reventad|agotad|muy dur|intens|cramé|\bmort|explos|très dur|\btué|\bvidé/.test(s) ? 9 : /\bdur[oa]?\b|difícil|dificil|difficile/.test(s) ? 8 : /fácil|facil|suave|tranquil|léger|liger/.test(s) ? 4 : 6;
  if (!hit.length) Object.assign(z, { cardio: 2, jambes: 1 });
  return { z, hit, km: Math.round(km * 10) / 10, min, i };
}

/* ---------- progression : 2 × facile = étape suivante, 2 × dur = étape d'avant ---------- */
export function progress(cfg, ex, feel) {
  const lv = { ...cfg.lv }, st = JSON.parse(JSON.stringify(cfg.st || {})), msg = [];
  ex.forEach(x => {
    const ch = Object.keys(CH).find(c => CH[c][cfg.lv[c]] === x.id), f = feel[x.id]; if (!ch || !f) return;
    const k = st[ch] ||= { e: 0, h: 0 };
    if (f === 'facile') { k.e++; k.h = 0; if (k.e >= 2 && lv[ch] < CH[ch].length - 1) { lv[ch]++; k.e = 0; msg.push(`nivel nuevo : ${E[CH[ch][lv[ch]]].n}`); } }
    else if (f === 'dur') { k.h++; k.e = 0; if (k.h >= 2 && lv[ch] > 0) { lv[ch]--; k.h = 0; msg.push(`bajamos un paso : ${E[CH[ch][lv[ch]]].n}`); } }
    else { k.e = 0; k.h = 0; }
  });
  return { lv, st, msg };
}

/* ---------- reprendre les données copiées depuis l'appli « hybride » ---------- */
const W0 = new Date(2026, 0, 5); // lundi de la semaine 0 de l'appli
const isDate = d => /^\d{4}-\d\d-\d\d$/.test(d || '');
export function fromHybride(txt) {
  let j; try { j = JSON.parse(String(txt).trim()); } catch { throw new Error('esto no parece ser la copia de tu app.'); }
  const S = j?.app === 'hybride' ? j.data : j;
  if (!S || typeof S !== 'object' || !S.lv || !Array.isArray(S.sports)) throw new Error('esto no parece ser la copia de tu app.');
  const n = (v, a, b, d) => (Number.isFinite(+v) ? clamp(Math.round(+v), a, b) : d), g = S.goals || {}, str = v => String(v ?? '').slice(0, 80);
  const cfg = withDef({
    eq: Object.fromEntries(Object.keys(DEF.eq).map(k => [k, !!S.eq?.[k]])), min: n(S.min, 15, 90, 35), rest: n(S.rest, 0, 3, 1),
    sports: S.sports.map(s => ({ tipo: SPORTS[s.id] ? s.id : 'otro', n: str(s.n), day: n(s.day, 0, 6, 0), time: str(s.time), on: s.on !== false })),
    goals: { target: str(g.target), current: str(g.current), start: str(g.start), loss: +g.loss || '', km: +g.hyroxKm || '' },
    lv: Object.fromEntries(Object.keys(CH).map(k => [k, n(S.lv[k], 0, CH[k].length - 1, 0)])),
    st: Object.fromEntries(Object.keys(CH).filter(k => S.st?.[k]).map(k => [k, { e: n(S.st[k].e, 0, 9, 0), h: n(S.st[k].h, 0, 9, 0) }])),
  });
  const zone = z => Object.fromEntries(Object.keys(ZN).filter(k => +z?.[k]).map(k => [k, +z[k]]));
  return {
    cfg,
    pesos: (g.weights || []).filter(w => isDate(w.d) && +w.kg > 0).map(w => ({ date: w.d, kg: +w.kg })),
    extras: (S.ext || []).filter(e => Number.isFinite(+e.wk)).map(e => ({ date: iso(addDays(W0, e.wk * 7 + n(e.day, 0, 6, 0))), txt: String(e.txt || '').slice(0, 1000), z: zone(e.z), hit: (e.hit || []).map(str), km: +e.km || 0, min: +e.min || null, i: n(e.i, 1, 10, 6) })),
    logs: (S.logs || []).filter(l => isDate(l.d)).map(l => ({ date: l.d, t: str(l.t), feel: Object.fromEntries(Object.entries(l.feel || {}).filter(([k, v]) => E[k] && ['facile', 'ok', 'dur'].includes(v))) })),
  };
}
export const lunes = (off = 0) => addDays(mondayOf(new Date(new Date().setHours(0, 0, 0, 0))), off * 7);
