// éléments graphiques réutilisables : plante, camembert, anneau, calendrier
import { esc, hhmm, iso, addDays, todayIso } from './util.js';

// ---------- fleurs : une espèce par semaine (même fleur partout pendant la semaine) ----------
const petals = (n, cx, cy, s, rx, ry, fill, off = 0, line = '') => Array.from({ length: n }, (_, i) => `<ellipse cx="${cx}" cy="${cy - 11 * s}" rx="${rx * s}" ry="${ry * s}" fill="${fill}" ${line ? `stroke="${line}" stroke-width="${.7 * s}"` : ''} transform="rotate(${off + i * 360 / n} ${cx} ${cy})"/>`).join('');
export const FLOWERS = [
  ['gänseblümchen', (x, y, s) => petals(12, x, y, s, 3.2, 9, '#FFFBF4', 0, '#E3D3BD') + `<circle cx="${x}" cy="${y}" r="${5.5 * s}" fill="#F6D27A"/>`],
  ['tulpe', (x, y, s) => `<path d="M${x - 10 * s} ${y - 6 * s} Q${x - 11 * s} ${y + 10 * s} ${x} ${y + 10 * s} Q${x + 11 * s} ${y + 10 * s} ${x + 10 * s} ${y - 6 * s} L${x + 5 * s} ${y} L${x} ${y - 10 * s} L${x - 5 * s} ${y} Z" fill="#F2A7BF"/><path d="M${x - 4 * s} ${y - 1 * s} L${x} ${y - 10 * s} L${x + 4 * s} ${y - 1 * s} Q${x} ${y + 8 * s} ${x - 4 * s} ${y - 1 * s}" fill="#E98BAA"/>`],
  ['mohn', (x, y, s) => petals(4, x, y, s, 9, 10, '#F4A08F', 45) + `<circle cx="${x}" cy="${y}" r="${4 * s}" fill="#5B5470"/>`],
  ['rose', (x, y, s) => `<circle cx="${x}" cy="${y}" r="${12 * s}" fill="#F2B8CF"/><circle cx="${x + 1.5 * s}" cy="${y - 1 * s}" r="${8 * s}" fill="#EC9DBB"/><circle cx="${x - 1 * s}" cy="${y + 1 * s}" r="${4.5 * s}" fill="#E07FA5"/><path d="M${x - 6 * s} ${y + 2 * s} q${6 * s} ${-9 * s} ${12 * s} 0" stroke="#F7D3E1" stroke-width="${1.2 * s}" fill="none"/>`],
  ['lavendel', (x, y, s) => Array.from({ length: 7 }, (_, i) => `<ellipse cx="${x + (i % 2 ? 3 : -3) * s}" cy="${y + (8 - i * 4) * s}" rx="${3.2 * s}" ry="${2.6 * s}" fill="${i % 2 ? '#A996D6' : '#B9A8E0'}"/>`).join('')],
  ['kosmee', (x, y, s) => petals(8, x, y, s, 4, 10, '#D7B6EA', 0) + `<circle cx="${x}" cy="${y}" r="${4.5 * s}" fill="#F6D27A"/>`],
  ['anemone', (x, y, s) => petals(6, x, y, s, 6.5, 10, '#A9C0EA', 0) + `<circle cx="${x}" cy="${y}" r="${5 * s}" fill="#4A4E69"/>`],
  ['stiefmütterchen', (x, y, s) => petals(2, x, y, s, 8, 10, '#9A86C9', -35) + petals(3, x, y, s, 8, 9, '#F6D27A', 120) + `<circle cx="${x}" cy="${y}" r="${3 * s}" fill="#4A4E69"/>`],
];
const weekNo = mondayIso => Math.round(Date.parse(mondayIso + 'T12:00:00Z') / 604800000);
export const flowerOf = mondayIso => FLOWERS[((weekNo(mondayIso) % 8) + 8) % 8];
export const flowerSVG = (mondayIso, size = 34) => `<svg viewBox="-24 -24 48 72" width="${size}" height="${size * 1.5}" aria-hidden="true"><path d="M0 6 L0 48" stroke="#7DB88F" stroke-width="3" stroke-linecap="round"/><path d="M0 34 q10 -8 14 -2 q-6 6 -14 2z" fill="#8FCBA0"/>${flowerOf(mondayIso)[1](0, 0, 1)}</svg>`;
const BUTTERFLY = (x, y) => `<g class="pl-bfly"><ellipse cx="${x - 5}" cy="${y - 3}" rx="5" ry="6" fill="#F6C9A8"/><ellipse cx="${x + 5}" cy="${y - 3}" rx="5" ry="6" fill="#F2B8CF"/><ellipse cx="${x - 4}" cy="${y + 4}" rx="3.5" ry="4" fill="#F6C9A8"/><ellipse cx="${x + 4}" cy="${y + 4}" rx="3.5" ry="4" fill="#F2B8CF"/><path d="M${x} ${y - 7} L${x} ${y + 7}" stroke="#4A4E69" stroke-width="1.6" stroke-linecap="round"/></g>`;
const BEE = (x, y) => `<g class="pl-bee"><ellipse cx="${x - 2}" cy="${y - 6}" rx="3.5" ry="2.5" fill="#E6EEFA"/><ellipse cx="${x + 2}" cy="${y - 6}" rx="3.5" ry="2.5" fill="#E6EEFA"/><ellipse cx="${x}" cy="${y}" rx="6" ry="4.5" fill="#F6D27A"/><path d="M${x - 1.5} ${y - 4} v8 M${x + 2} ${y - 4} v8" stroke="#4A4E69" stroke-width="1.4"/></g>`;

// p = part de la semaine (1 = 100 %), extra = heures au-delà de l'objectif, monday = lundi de la semaine (choisit la fleur)
export function plantSVG(p, extra = 0, monday = null) {
  p = Math.max(0, Math.min(1.05, p || 0));
  const h = 20 + 105 * Math.min(p, 1), topY = 160 - h, fl = monday ? flowerOf(monday) : FLOWERS[0];
  const leaves = [[.08, -1], [.2, 1], [.35, -1], [.5, 1], [.65, -1], [.8, 1]];
  const leafSvg = leaves.map(([th, side]) => {
    const y = 160 - (20 + 105 * th) + 8, show = p >= th;
    return `<path class="leaf" d="M80 ${y} q ${side * 26} -14 ${side * 34} 4 q ${-side * 18} 12 ${-side * 34} -4z" fill="#8FCBA0" opacity="${show ? 1 : 0}" style="transform:scale(${show ? 1 : .3})"/>`;
  }).join('');
  const flower = p >= 1 ? `<g class="flower">${fl[1](80, topY, 1)}</g>` : p >= .9 ? `<ellipse cx="80" cy="${topY - 4}" rx="7" ry="10" fill="#F2B8CF"/>` : '';
  // une petite fleur par heure en plus, sur des branches autour de la tige ; papillon dès 6 h, abeille dès 8 h
  const n = p >= 1 ? Math.min(8, Math.floor(extra + 1e-6)) : 0;
  const SPOTS = [[46, 62], [114, 56], [40, 96], [120, 90], [50, 126], [112, 122], [62, 40], [100, 36]];
  const extras = SPOTS.slice(0, n).map(([x, y], i) => { const sx = x < 80 ? 1 : -1, by = y + 12; return `<g class="pl-extra" style="animation-delay:${i * .08}s"><path d="M80 ${by + 8} Q${x + sx * 10} ${by + 4} ${x} ${y + 6}" stroke="#7DB88F" stroke-width="2.2" fill="none" stroke-linecap="round"/>${fl[1](x, y, .55)}</g>`; }).join('');
  const deco = (extra >= 6 && p >= 1 ? BUTTERFLY(132, 28) : '') + (extra >= 8 && p >= 1 ? BEE(26, 36) : '');
  return `<svg class="plant" viewBox="0 0 160 200" role="img" aria-label="pflanze ${Math.round(p * 100)} %${p >= 1 ? ' · ' + fl[0] : ''}${n ? ' · +' + n + ' blüten' : ''}">
    <path d="M80 160 L80 ${topY}" stroke="#7DB88F" stroke-width="4" stroke-linecap="round"/>
    ${leafSvg}${extras}${flower}${deco}
    <path d="M44 158 h72 l-8 36 h-56z" fill="#F6DCE7"/><rect x="40" y="152" width="80" height="10" rx="4" fill="#E9BFD2"/>
  </svg>`;
}

// jardin : une fleur par semaine où l'objectif a été atteint (calculé depuis les heures saisies)
export function gardenHTML(weeks) {
  if (!weeks.length) return '<p class="muted" style="font-size:.9rem">noch leer – jede woche, in der deine pflanze blüht, wächst hier eine blume ✿</p>';
  return `<div class="garden">${weeks.map(w => `<span class="gd-f" title="kw ${w.kw} · ${FLOWERS[0] && flowerOf(w.monday)[0]} · ${hhmm(w.h)}${w.extra >= 1 ? ' · +' + Math.floor(w.extra) + ' h' : ''}">${flowerSVG(w.monday, 30 + Math.min(4, Math.floor(w.extra)) * 3)}<small>${w.kw}</small></span>`).join('')}</div>`;
}

const PIE_COLORS = ['#7E9FD6', '#D98DAE', '#9A86C9', '#9FD8D8', '#E8B98A', '#8FCBA0', '#F2B8CF', '#B8B2BE'];
// parts : [{ label, h, color? }]
export function pieCard(title, parts, empty = 'noch nichts erfasst', f = hhmm) {
  parts = parts.filter(p => p.h > 0).map((p, i) => ({ ...p, color: p.color || PIE_COLORS[i % PIE_COLORS.length] }));
  const total = parts.reduce((a, p) => a + p.h, 0);
  if (!total) return `<div class="card"><h2 class="sec" style="margin-top:0">${title}</h2><p class="muted">${empty}</p></div>`;
  let a0 = -Math.PI / 2;
  const P = a => [60 + 54 * Math.cos(a), 60 + 54 * Math.sin(a)].map(n => n.toFixed(2)).join(' ');
  const slices = parts.map(p => {
    const a1 = a0 + p.h / total * 2 * Math.PI, large = a1 - a0 > Math.PI ? 1 : 0;
    const d = parts.length === 1 ? 'M60 6 a54 54 0 1 1 -0.01 0z' : `M60 60 L${P(a0)} A54 54 0 ${large} 1 ${P(a1)}z`;
    a0 = a1; return `<path d="${d}" fill="${p.color}" stroke="#fff" stroke-width="2"><title>${esc(p.label)} · ${f(p.h)}</title></path>`;
  }).join('');
  return `<div class="card"><h2 class="sec" style="margin-top:0">${title}</h2><div class="pie-wrap">
    <svg viewBox="0 0 120 120" class="pie">${slices}</svg>
    <ul class="legend">${parts.map(p => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><span class="num muted">${f(p.h)} · ${Math.round(p.h / total * 100)} %</span></li>`).join('')}</ul>
  </div></div>`;
}

export function ring(p) {
  const r = 50, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--acc-pale)" stroke-width="10"/>
    <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--acc)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 60 60)"/>
    <text x="60" y="66" text-anchor="middle" font-size="22" fill="var(--encre)" font-family="inherit">${Math.round(p * 100)} %</text></svg>`;
}

const MONATE = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
// items : [{ date, label, color }]
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function calendar(month, items, lang = 'de') {
  const es = lang === 'es';
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -((first.getDay() + 6) % 7)), t = todayIso();
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const day = addDays(start, i), key = iso(day);
    if (i >= 35 && day.getMonth() !== month.getMonth()) break;
    const its = items.filter(x => x.date === key);
    cells.push(`<div class="cal-day ${day.getMonth() !== month.getMonth() ? 'out' : ''} ${key === t ? 'today' : ''}">
      <span class="cal-n num">${day.getDate()}</span>
      ${its.map(x => `<span class="cal-it" style="--gc:${x.color}" title="${esc(x.label)}">${esc(x.label)}</span>`).join('')}</div>`);
  }
  return `<div class="cal-head"><button class="btn small" data-act="calMove" data-n="-1" aria-label="vorheriger monat">‹</button><b>${(es ? MESES : MONATE)[month.getMonth()]} ${month.getFullYear()}</b><button class="btn small" data-act="calMove" data-n="1" aria-label="nächster monat">›</button></div>
    <div class="cal">${(es ? ['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'] : ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so']).map(x => `<div class="cal-wd">${x}</div>`).join('')}${cells.join('')}</div>`;
}
