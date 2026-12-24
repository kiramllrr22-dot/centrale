// garmin : lecture des réponses et rapprochement avec les séances de tide (calculs seuls, ni base ni réseau).
// on ne garde qu'un résumé : jamais le parcours, le nom de l'activité (il contient le lieu) ni les coordonnées.
import { SPORTS } from './deporte.js';

const num = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const r1 = v => Math.round(v * 10) / 10;

/* ---------- familles : [reconnaît le type garmin, nom, zones, bonhomme, couleur] ---------- */
export const FAM = {
  yoga: [/yoga|pilates|stretch|mobility/, 'yoga · movilidad', { haut: 1 }, 'ytw', '#9A86C9'],
  nada: [/swim/, 'natación', { epaules: 2, cardio: 2, haut: 1 }, 'hollow', '#7E9FD6'],
  bici: [/cycl|bik|bmx|ride/, 'bici', { cardio: 2, jambes: 2 }, 'squat', '#E2B95C'],
  carrera: [/running|^run|treadmill|obstacle/, 'carrera', { cardio: 2, jambes: 2, chevilles: 1 }, 'run', '#8FCBA0'],
  andar: [/walk|hik|mountaineer|snow_shoe/, 'caminata', { jambes: 1, cardio: .5 }, 'run', '#8A95B5'],
  raqueta: [/squash|tennis|racket|racquet|badminton|padel|pickleball/, 'raqueta', { chevilles: 3, cardio: 3, jambes: 2 }, 'lunge', '#D98DAE'],
  equipo: [/soccer|football|basketball|volleyball|handball|hockey|rugby|team|lacrosse|cricket|softball|baseball|ultimate/, 'deporte de equipo', { cardio: 3, jambes: 2, chevilles: 2 }, 'jump', '#D98DAE'],
  gym: [/strength|hiit|cardio|fitness|crossfit|hyrox|gym|elliptical|row|stair|jump_rope|circuit|boxing|floor_climbing/, 'gimnasio', { cardio: 2, jambes: 1, haut: 1 }, 'jump', '#E6C36A'],
  otro: [/./, 'otro deporte', { cardio: 2, jambes: 1 }, 'jump', '#8A95B5'],
};
const NOMBRE = [[/squash/, 'squash'], [/tennis/, 'tenis'], [/padel/, 'pádel'], [/badminton/, 'bádminton'], [/hik/, 'senderismo'], [/strength/, 'fuerza'], [/hiit/, 'hiit'], [/hyrox/, 'hyrox'], [/crossfit/, 'crossfit'], [/row/, 'remo'], [/trail_run/, 'trail'], [/pilates/, 'pilates'], [/ski|snowboard/, 'nieve'], [/climb|boulder/, 'escalada']];
export const famOf = t => Object.keys(FAM).find(k => FAM[k][0].test(t || 'other'));
export const nombreOf = t => (NOMBRE.find(([re]) => re.test(t || '')) || [])[1] || FAM[famOf(t)][1];

/* ---------- quoi demander à garmin ---------- */
export const pedidos = (desde, hoy) => [
  `/activitylist-service/activities/search/activities?start=0&limit=100&startDate=${desde}&endDate=${hoy}`,
  `/usersummary-service/v2/dailysummaries?startDate=${hoy}&endDate=${hoy}`,
  `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${hoy}&endDate=${hoy}`,
  `/wellness-service/wellness/dailyHeartRate?date=${hoy}`,
  `/weight-service/weight/range/${desde}/${hoy}?includeAll=true`,
];

/* ---------- lire les réponses ---------- */
export function actividad(a) {
  const date = String(a?.startTimeLocal || '').slice(0, 10), tipo = String(a?.activityType?.typeKey || 'other');
  if (!a?.activityId || !/^\d{4}-\d\d-\d\d$/.test(date) || /breath|meditation|transition/.test(tipo)) return null;
  const s = num(a.duration) || num(a.elapsedDuration) || 0, fam = famOf(tipo), min = Math.round(s / 60);
  if (min < 5) return null; // montre lancée par erreur
  const te = Math.max(num(a.aerobicTrainingEffect) || 0, num(a.anaerobicTrainingEffect) || 0);
  const peso = Math.max(.3, Math.min(1.5, min / 60)); // 15 min de vélo ne comptent pas comme une heure
  const o = { gid: String(a.activityId), date, hora: String(a.startTimeLocal).slice(11, 16), tipo, min, i: te ? Math.max(1, Math.min(10, Math.round(te * 2))) : 6, z: Object.fromEntries(Object.entries(FAM[fam][2]).map(([k, v]) => [k, r1(v * peso)])) };
  const km = num(a.distance), fc = num(a.averageHR);
  if (km >= 100) o.km = r1(km / 1000);
  if (fc) o.fc = Math.round(fc);
  return o;
}
export function leer(results, hoy) {
  const d = i => results?.[i]?.data, list = v => (Array.isArray(v) ? v : []);
  const A = list(Array.isArray(d(0)) ? d(0) : d(0)?.activityList).map(actividad).filter(Boolean);
  const dia = list(d(1)?.data ?? d(1)).find(x => x?.calendarDate === hoy) || {}, noche = list(d(2)).find(x => x?.calendarDate === hoy) || {};
  const rec = { date: hoy }, bb = num(dia.bodyBattery?.maxValue), sl = num(noche.sleepTimeSeconds), fc = num(d(3)?.restingHeartRate) || num(dia.heartRate?.restingValue);
  if (bb) rec.bb = Math.round(bb); // le plus haut du jour = la charge au réveil
  if (sl) rec.sl = Math.round(sl / 36) / 100;
  if (fc) rec.fc = Math.round(fc);
  const pesos = list(d(4)?.dailyWeightSummaries).map(w => ({ date: w?.summaryDate, kg: r1((num(w?.latestWeight?.weight) || 0) / 1000) })).filter(w => /^\d{4}-\d\d-\d\d$/.test(w.date || '') && w.kg > 20 && w.kg < 300);
  return { actividades: A, rec: rec.bb || rec.sl || rec.fc ? rec : null, pesos, fallos: (results || []).filter(r => r.status >= 400 || !r.status).length };
}

/* ---------- la même séance ? (pour ne jamais compter deux fois) ---------- */
const FIJO = { hyrox: ['gym', 'carrera', 'otro'], crossfit: ['gym', 'otro'], squash: ['raqueta', 'gym', 'otro'], kinball: ['equipo', 'gym', 'otro'], equipo: ['equipo', 'gym', 'otro'], natation: ['nada'], bici: ['bici'], yoga: ['yoga'], otro: Object.keys(FAM).filter(k => k !== 'andar') };
const PLAN = { 'c-frac': ['carrera'], 'c-long': ['carrera'], 'r-uni': ['gym'], 'r-tirage': ['gym'], 'r-push': ['gym'], circuit: ['gym'] };
const SOLO = { carrera: 'carrera', 'natación': 'nada', bici: 'bici' };
function mismoTexto(g, e) {
  const fam = famOf(g.tipo), hit = e.hit || [], solo = hit.length === 1 && SOLO[hit[0]];
  if (fam === 'andar' && hit.length) return false;
  if (e.min && g.min && (g.min / e.min > 2 || g.min / e.min < .5)) return false;
  if (!hit.length) return true;
  if (solo) return fam === solo;
  const f = Object.keys(SOLO).find(k => SOLO[k] === fam);
  return !f || hit.includes(f);
}
// jour → [{ g, extra?, item? }] : à quelle séance racontée (extra) ou prévue (item) correspond chaque activité.
// `sep` (posé par kira avec « no es la misma ») = toujours à part.
export function unir(items, extras, garmin) {
  const E = [...extras], I = items.filter(x => !x.fixed || SPORTS[x.type]);
  const R = [...garmin].sort((a, b) => b.min - a.min).map(g => {
    if (g.sep) return { g };
    const e = E.findIndex(x => mismoTexto(g, x));
    if (e >= 0) return { g, extra: E.splice(e, 1)[0] };
    const i = I.findIndex(x => (x.fixed ? FIJO[x.type] : PLAN[x.type] || []).includes(famOf(g.tipo)));
    return i >= 0 ? { g, item: I.splice(i, 1)[0] } : { g };
  });
  return R.sort((a, b) => String(a.g.hora).localeCompare(String(b.g.hora)));
}
