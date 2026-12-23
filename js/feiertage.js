// jours fériés et ponts : calculs seulement (pas de base, pas d'affichage).
import { iso, addDays, parseIso } from './util.js';

// dimanche de pâques (calendrier grégorien)
export function ostern(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
  const i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, n % 31 + 1);
}

// liste de départ : export odoo « feiertag » de kira pour 2026 (23|12|26). les autres années sont calculées ; à comparer quand odoo donne la nouvelle liste.
// o = jours après pâques · md = date fixe chaque année · date = une seule fois. on = compte, halb = demi-jour.
export const STD_FEIERTAGE = [
  { k: 'neujahr', name: 'neujahr', md: '01-01', on: true },
  { k: 'berchtold', name: 'berchtoldstag', md: '01-02', on: true },
  { k: 'karfreitag', name: 'karfreitag', o: -2, on: true },
  { k: 'ostermontag', name: 'ostermontag', o: 1, on: true },
  { k: 'mai', name: '1. mai', md: '05-01', on: true, halb: true, info: 'nachmittag' },
  { k: 'auffahrt', name: 'auffahrt', o: 39, on: true },
  { k: 'pfingstmontag', name: 'pfingstmontag', o: 50, on: true },
  { k: 'fronleichnam', name: 'fronleichnam', o: 60, on: true },
  { k: 'august', name: '1. august', md: '08-01', on: true },
  { k: 'maria', name: 'mariä himmelfahrt', md: '08-15', on: true },
  { k: 'allerheiligen', name: 'allerheiligen', md: '11-01', on: true },
  { k: 'heiligabend', name: 'heiliger abend', md: '12-24', on: true, halb: true, info: 'nachmittag' },
  { k: 'weihnachten', name: 'weihnachten', md: '12-25', on: true },
  { k: 'stephan', name: 'stephanstag', md: '12-26', on: true },
];
export function datumIn(f, y) {
  if (f.date) return f.date.startsWith(String(y)) ? f.date : null;
  return f.md ? `${y}-${f.md}` : iso(addDays(ostern(y), f.o));
}

// { date: { name, halb } } d'une année, gardé en mémoire tant que la liste ne change pas
let memoRef = null, memo = {};
function jahr(fe, y) {
  if (memoRef !== fe) { memoRef = fe; memo = {}; }
  if (memo[y]) return memo[y];
  const out = {};
  fe.list.filter(f => f.on).forEach(f => {
    const d = datumIn(f, y); if (!d || d < fe.ab) return;
    if (!out[d] || (out[d].halb && !f.halb)) out[d] = { name: f.name, halb: !!f.halb };
  });
  return memo[y] = out;
}
// férié de ce jour, ou null (rien tant que la liste n'est pas validée, ni avant sa date de départ)
export const feiertagAm = (fe, d) => fe?.ab && fe.list && d >= fe.ab ? jahr(fe, +d.slice(0, 4))[d] || null : null;

/* ---------- ponts ---------- */
const istWe = d => [0, 6].includes(parseIso(d).getDay());
// ctx : fei(date) → { name, halb } | null · abs { date: absence } · gesperrt { date: raison } · rest { année: jours de vacances restants } · ab (premier jour possible) · max (jours posés par proposition)
// une proposition = période continue sans jour bloqué, avec au moins un férié en semaine, qui rapporte plus qu'une semaine normale (5 jours posés = 9 libres).
export function bruecken(y, ctx) {
  const days = [];
  for (let d = new Date(y - 1, 11, 20); iso(d) <= `${y + 1}-01-12`; d = addDays(d, 1)) {
    const k = iso(d), f = ctx.fei(k), a = ctx.abs[k], we = istWe(k);
    const halbFei = !we && !!f?.halb;
    let cost = we || (f && !f.halb) || (a && !a.halb) ? 0 : 1, zu = k < ctx.ab || !!ctx.gesperrt[k];
    if (cost && (halbFei || a)) cost = .5;
    if (cost && a && (a.art !== 'ferien' || halbFei)) zu = true; // demi-journée déjà prise par autre chose : une seule absence par jour
    days.push({ k, cost, zu, fei: !we && f ? f.name : null });
  }
  // une période commence et finit par un jour libre (ou un demi-férié), sauf si le jour d'à côté est bloqué : pas de jour posé « en plus » au bord
  const rand = (x, n) => x.cost < 1 || !n || n.zu;
  const best = {};
  for (let i = 0; i < days.length; i++) {
    if (days[i].zu || (i && !days[i - 1].zu && !days[i - 1].cost)) continue; // commence au plus tôt : le jour d'avant est travaillé ou bloqué
    const cost = {}; let sum = 0, run = 0, frei = 0, first = null; const fei = [], nehmen = [];
    for (let j = i; j < days.length && !days[j].zu; j++) {
      const x = days[j];
      if (x.cost) { sum += x.cost; run = 0; const yy = x.k.slice(0, 4); cost[yy] = (cost[yy] || 0) + x.cost; first = first || x.k; nehmen.push(x.k); }
      else { run++; frei = Math.max(frei, run); }
      if (x.fei) fei.push(x.fei);
      if (sum > ctx.max || Object.entries(cost).some(([yy, n]) => n > ctx.rest(yy))) break;
      const next = days[j + 1];
      if (next && !next.zu && !next.cost) continue; // finit au plus tard
      if (!rand(days[i], days[i - 1]) || !rand(x, next)) continue;
      if (!sum || !fei.length || first.slice(0, 4) !== String(y)) continue;
      const len = j - i + 1, wert = (len - frei) / sum; // jours gagnés par jour posé
      if (wert <= 1.4 + 1e-9) continue;
      const key = fei.join(' + ');
      (best[key] = best[key] || []).push({ von: days[i].k, bis: x.k, tage: sum, frei: len, wert, fei: [...fei], nehmen: [...nehmen], hinweise: ctx.hinweise ? ctx.hinweise(days[i].k, x.k, nehmen) : [] });
    }
  }
  // par férié : on enlève ce qui coûte plus pour le même résultat, puis les 2 meilleures
  const cmp = (a, b) => b.frei / b.tage - a.frei / a.tage || a.hinweise.length - b.hinweise.length || b.frei - a.frei || a.von.localeCompare(b.von);
  return Object.values(best).flatMap(L => {
    L.sort(cmp); const keep = [];
    L.forEach(p => { if (!keep.some(q => q.tage <= p.tage && q.frei >= p.frei)) keep.push(p); });
    return keep.slice(0, 2);
  }).sort(cmp);
}
