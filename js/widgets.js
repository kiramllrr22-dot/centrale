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

// ---------- dinos : un œuf qui éclot à 100 %, une espèce par semaine (origine aux pieds, ~60 × 60) ----------
const INK = '#4A4E69';
const eye = (x, y) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${INK}"/><circle cx="${x + .9}" cy="${y - .9}" r=".9" fill="#FFFBF4"/><ellipse cx="${x + 1.2}" cy="${y + 4.2}" rx="2.6" ry="1.6" fill="#F2A7BF" opacity=".8"/>`;
const legs4 = (c, d, h = 12) => `<rect x="-15" y="${-h}" width="6" height="${h}" rx="2.5" fill="${d}"/><rect x="5" y="${-h}" width="6" height="${h}" rx="2.5" fill="${d}"/><rect x="-10" y="${-h}" width="6" height="${h}" rx="2.5" fill="${c}"/><rect x="10" y="${-h}" width="6" height="${h}" rx="2.5" fill="${c}"/>`;
const tail = (c, x2 = -32, y2 = -8) => `<path d="M-14 -24 Q-26 -20 ${x2} ${y2} Q-22 -10 -12 -13 Z" fill="${c}"/>`;
const legs2 = (c, d) => `<rect x="-7" y="-15" width="6" height="15" rx="2.5" fill="${d}"/><rect x="1" y="-15" width="6" height="15" rx="2.5" fill="${c}"/>`;
export const DINOS = [
  ['triceratops', () => { const c = '#A9C0EA', d = '#8FA9DA'; return tail(c) + legs4(c, d) + `<ellipse cx="0" cy="-20" rx="18" ry="11" fill="${c}"/><circle cx="14" cy="-28" r="10" fill="${d}"/><ellipse cx="21" cy="-21" rx="9" ry="7" fill="${c}"/><path d="M28 -22 L36 -25 L29 -18 Z M17 -27 L20 -37 L22 -27 Z M22 -27 L27 -35 L26 -25 Z" fill="#FFFBF4" stroke="#E3D3BD" stroke-width=".6"/>` + eye(21, -23); }],
  ['stegosaurus', () => { const c = '#9CCFA8', d = '#82BC91', pl = '#F2A7BF'; return `<path d="M-14 -22 Q-26 -18 -34 -12 Q-24 -10 -12 -14 Z" fill="${c}"/><path d="M-30 -14 l-4 -6 l2 7 Z M-26 -15 l-2 -7 l3 7 Z" fill="${pl}"/>` + [-12, -5, 2, 9].map((x, i) => `<path d="M${x - 4} -27 L${x} ${-38 + (i % 2) * 3} L${x + 4} -27 Z" fill="${pl}"/>`).join('') + legs4(c, d) + `<ellipse cx="0" cy="-20" rx="17" ry="10" fill="${c}"/><path d="M14 -22 Q20 -18 22 -15" stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"/><ellipse cx="24" cy="-14" rx="6.5" ry="5" fill="${c}"/>` + eye(25, -16); }],
  ['brachiosaurus', () => { const c = '#D7B6EA', d = '#C29FDA'; return tail(c, -30, -10) + legs4(c, d, 14) + `<ellipse cx="0" cy="-22" rx="17" ry="11" fill="${c}"/><path d="M10 -26 Q16 -40 18 -50" stroke="${c}" stroke-width="8" stroke-linecap="round" fill="none"/><ellipse cx="22" cy="-52" rx="8" ry="5.5" fill="${c}"/><circle cx="2" cy="-24" r="2.5" fill="${d}"/><circle cx="-6" cy="-20" r="2" fill="${d}"/>` + eye(23, -54); }],
  ['ankylosaurus', () => { const c = '#E8B98A', d = '#D29E6C'; return `<path d="M-16 -16 Q-26 -14 -32 -12" stroke="${c}" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="-33" cy="-12" r="4.5" fill="${d}"/>` + legs4(c, d, 8) + `<ellipse cx="0" cy="-15" rx="20" ry="9" fill="${c}"/>` + [-12, -4, 4, 12, -8, 0, 8].map((x, i) => `<circle cx="${x}" cy="${i < 4 ? -21 : -16}" r="2.2" fill="${d}"/>`).join('') + `<ellipse cx="23" cy="-12" rx="7" ry="5" fill="${c}"/>` + eye(24, -14); }],
  ['diplodocus', () => { const c = '#9FD8D8', d = '#82C4C4'; return `<path d="M-14 -24 Q-30 -20 -44 -6 Q-28 -12 -12 -14 Z" fill="${c}"/>` + legs4(c, d) + `<ellipse cx="0" cy="-20" rx="17" ry="10" fill="${c}"/><path d="M12 -24 Q24 -30 32 -38" stroke="${c}" stroke-width="6" stroke-linecap="round" fill="none"/><ellipse cx="35" cy="-39" rx="6.5" ry="4.5" fill="${c}"/>` + eye(36, -41); }],
  ['t-rex', () => { const c = '#F4B9A0', d = '#E39E83'; return `<path d="M-6 -26 Q-22 -24 -32 -12 Q-18 -14 -4 -16 Z" fill="${c}"/>` + legs2(c, d) + `<ellipse cx="0" cy="-26" rx="12" ry="14" fill="${c}" transform="rotate(-20 0 -26)"/><ellipse cx="13" cy="-43" rx="12" ry="8.5" fill="${c}"/><path d="M18 -38 q4 1 7 -1" stroke="${INK}" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M9 -28 q4 1 5 4" stroke="${d}" stroke-width="2.5" stroke-linecap="round" fill="none"/>` + eye(14, -46); }],
  ['parasaurolophus', () => { const c = '#F2B8CF', d = '#E39BB9'; return `<path d="M-6 -24 Q-22 -22 -32 -10 Q-18 -12 -4 -15 Z" fill="${c}"/>` + legs2(c, d) + `<ellipse cx="0" cy="-25" rx="12" ry="12" fill="${c}"/><path d="M8 -34 Q12 -40 14 -42" stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M14 -48 Q4 -56 -4 -58" stroke="${d}" stroke-width="4.5" stroke-linecap="round" fill="none"/><ellipse cx="18" cy="-45" rx="8" ry="5.5" fill="${c}"/><path d="M8 -26 q4 1 5 4" stroke="${d}" stroke-width="2.5" stroke-linecap="round" fill="none"/>` + eye(19, -47); }],
  ['spinosaurus', () => { const c = '#B9A8E0', d = '#9A86C9'; return `<path d="M-10 -24 Q-24 -22 -34 -10 Q-20 -12 -8 -15 Z" fill="${c}"/><path d="M-12 -26 Q-4 -48 8 -28 Z" fill="#F6C9A8"/><path d="M-6 -28 L-5 -42 M0 -28 L1 -40" stroke="#E8B98A" stroke-width="1.2"/>` + legs2(c, d) + `<ellipse cx="0" cy="-23" rx="15" ry="10" fill="${c}"/><path d="M12 -26 Q16 -30 18 -32" stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"/><ellipse cx="25" cy="-33" rx="10" ry="5" fill="${c}"/>` + eye(24, -35); }],
];
const DINO_COL = { triceratops: '#A9C0EA', stegosaurus: '#9CCFA8', brachiosaurus: '#D7B6EA', ankylosaurus: '#E8B98A', diplodocus: '#9FD8D8', 't-rex': '#F4B9A0', parasaurolophus: '#F2B8CF', spinosaurus: '#B9A8E0' };
export const eggText = p => p >= 1 ? '' : p >= .85 ? 'fast da !' : p >= .65 ? 'hallo ! gleich ist es draussen' : p >= .45 ? 'da schaut jemand raus …' : p >= .3 ? 'es wackelt …' : p >= .2 ? 'erster riss !' : 'das ei wird gewärmt';
export const dinoOf = mondayIso => DINOS[((weekNo(mondayIso) % 8) + 8) % 8];
const dinoAt = (d, x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${d[1]()}</g>`;
export const dinoSVG = (mondayIso, size = 40) => `<svg viewBox="-46 -62 92 66" width="${size * 1.4}" height="${size}" aria-hidden="true">${dinoOf(mondayIso)[1]()}</svg>`;
const PTERO = (x, y) => `<g class="pl-bfly"><path d="M${x - 16} ${y - 4} Q${x - 6} ${y - 10} ${x} ${y} Q${x + 6} ${y - 10} ${x + 16} ${y - 4} L${x} ${y + 4} Z" fill="#D7B6EA"/><ellipse cx="${x + 2}" cy="${y + 1}" rx="5" ry="3.5" fill="#C29FDA"/><path d="M${x + 6} ${y - 1} L${x + 14} ${y + 1} L${x + 6} ${y + 2} Z M${x + 5} ${y - 1} L${x - 1} ${y - 6}" fill="#F6D27A" stroke="#C29FDA" stroke-width="1.5"/><circle cx="${x + 6}" cy="${y - 0.5}" r="1" fill="${INK}"/></g>`;
const FERN = (x, y, i) => `<g class="pl-extra" style="animation-delay:${i * .08}s"><path d="M${x} ${y} Q${x + (i % 2 ? -3 : 3)} ${y - 12} ${x} ${y - 22}" stroke="#7DB88F" stroke-width="1.8" fill="none" stroke-linecap="round"/>${[4, 9, 14, 19].map(k => `<ellipse cx="${x - 4}" cy="${y - k}" rx="4" ry="1.8" fill="#8FCBA0" transform="rotate(25 ${x - 4} ${y - k})"/><ellipse cx="${x + 4}" cy="${y - k}" rx="4" ry="1.8" fill="#8FCBA0" transform="rotate(-25 ${x + 4} ${y - k})"/>`).join('')}</g>`;

// œuf : grandit avec les heures, se fissure à 60 % / 85 %, bouge à 90 % ; à 100 % le dino de la semaine sort.
// extra = heures au-delà de l'objectif → une fougère par heure (max 8), ptérodactyle dès 6 h, bébé dino dès 8 h
export function eggSVG(p, extra = 0, monday = null) {
  p = Math.max(0, Math.min(1.05, p || 0));
  const d = monday ? dinoOf(monday) : DINOS[0], G = 166;
  const nest = `<ellipse cx="80" cy="${G + 4}" rx="44" ry="11" fill="#E8B98A"/><path d="M40 ${G + 2} q20 8 40 2 q20 6 40 -2 M44 ${G + 8} q18 -6 36 0 q18 4 36 -2" stroke="#D29E6C" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  const col = DINO_COL[d[0]] || '#A9C0EA', cy = G - 38;
  const shellFill = 'fill="#FFFBF4" stroke="#E3D3BD" stroke-width="1.2"';
  const zig = dir => Array.from({ length: 9 }, (_, i) => `L${50 + (i + 1) * 6.67} ${cy + (i % 2 ? 0 : dir * 6)}`).join(' ');
  const bottom = `<path d="M50 ${cy} ${zig(-1)} A30 40 0 0 1 50 ${cy} Z" ${shellFill}/><ellipse cx="66" cy="${cy + 20}" rx="5" ry="3.5" fill="#A9C0EA" opacity=".7"/><ellipse cx="94" cy="${cy + 26}" rx="4" ry="3" fill="#F2B8CF" opacity=".8"/>`;
  const hat = (tr) => `<path d="M50 ${cy} A30 40 0 0 1 110 ${cy} ${Array.from({ length: 9 }, (_, i) => `L${110 - (i + 1) * 6.67} ${cy + (i % 2 ? 0 : 6)}`).join(' ')} Z" ${shellFill} transform="${tr}"/>`;
  const face = (x, y) => `<circle cx="${x}" cy="${y}" r="17" fill="${col}"/>` + eye(x - 7, y - 2) + eye(x + 6, y - 2) + `<path d="M${x - 3} ${y + 6} q3 3 6 0" stroke="${INK}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
  let mid;
  if (p < .45) {
    // l'œuf grandit, se tache, se fissure (20 %), bouge (30 %), 2e fissure (35 %)
    const sc = .6 + .4 * p / .45, rx = 30 * sc, ry = 40 * sc, ey = G - ry + 2, sp = Math.min(1, p / .15);
    const crack = (p >= .2 ? `<path d="M${80 - rx * .8} ${ey - 2} l6 -5 l5 6 l6 -6" stroke="${INK}" stroke-width="1.3" fill="none" stroke-linejoin="round"/>` : '') + (p >= .35 ? `<path d="M${80 + rx * .1} ${ey - 4} l5 5 l5 -6 l${rx * .45} 4" stroke="${INK}" stroke-width="1.3" fill="none" stroke-linejoin="round"/>` : '');
    mid = `<g class="${p >= .3 ? 'egg-wob' : ''}"><ellipse cx="80" cy="${ey}" rx="${rx}" ry="${ry}" ${shellFill}/><ellipse cx="${80 - rx * .35}" cy="${ey + ry * .3}" rx="${rx * .22 * sp}" ry="${ry * .14 * sp}" fill="#A9C0EA" opacity=".7"/><ellipse cx="${80 + rx * .4}" cy="${ey - ry * .25}" rx="${rx * .18 * sp}" ry="${ry * .12 * sp}" fill="#F2B8CF" opacity=".8"/><ellipse cx="${80 - rx * .1}" cy="${ey - ry * .55}" rx="${rx * .14 * sp}" ry="${ry * .09 * sp}" fill="#D7B6EA" opacity=".8"/>${crack}</g>`;
  } else if (p < .85) {
    // la tête sort petit à petit, coquille en chapeau ; dès 65 % les petites mains sur le bord
    const t = Math.min(1, (p - .45) / .3), hy = cy - 2 - 22 * t;
    const hands = p >= .65 ? `<ellipse cx="64" cy="${cy + 1}" rx="5" ry="4" fill="${col}"/><ellipse cx="96" cy="${cy + 1}" rx="5" ry="4" fill="${col}"/>` : '';
    mid = `<g class="egg-wob">${face(80, hy)}${hat(`translate(${3 + 3 * t} ${hy - 13 - cy}) rotate(${-10 - 8 * t} 80 ${cy})`)}${bottom}${hands}</g>`;
  } else if (p < 1) {
    // presque là : le vrai dino de la semaine, assis dans la coquille
    mid = `<path d="M112 ${G - 2} l4 -12 l4 5 l5 -6 l5 5 q2 6 -2 9 z" ${shellFill} transform="rotate(14 120 ${G - 6})"/><g class="egg-wob">${dinoAt(d, 76, cy + 16, 1.25)}${bottom}</g>`;
  } else {
    const shell = `<path d="M34 ${G} q0 -16 10 -20 l3 6 l4 -7 l4 6 q4 6 2 15 z" ${shellFill}/><path d="M112 ${G - 2} l4 -12 l4 5 l5 -6 l5 5 q2 6 -2 9 z" ${shellFill} transform="rotate(14 120 ${G - 6})"/>`;
    mid = shell + `<g class="flower">${dinoAt(d, 78, G, 1.7)}</g>`;
  }
  const n = p >= 1 ? Math.min(8, Math.floor(extra + 1e-6)) : 0;
  const ferns = [[22, G + 2], [140, G + 2], [10, G - 4], [151, G - 4], [32, G - 8], [128, G - 10], [4, G - 2], [157, G + 2]].slice(0, n).map(([x, y], i) => FERN(x, y, i)).join('');
  const deco = (extra >= 6 && p >= 1 ? PTERO(126, 58) : '') + (extra >= 8 && p >= 1 ? `<g class="pl-extra">${dinoAt(d, 140, G + 10, .55)}</g>` : '');
  return `<svg class="plant" viewBox="0 0 160 190" role="img" aria-label="ei ${Math.round(p * 100)} %${p >= 1 ? ' · ' + d[0] : ''}${n ? ' · +' + n + ' farne' : ''}">${ferns}${nest}${mid}${deco}</svg>`;
}

export function parkHTML(weeks) {
  if (!weeks.length) return '<p class="muted" style="font-size:.9rem">noch leer – jede woche, in der dein ei schlüpft, zieht hier ein dino ein</p>';
  return `<div class="garden">${weeks.map(w => `<span class="gd-f" title="kw ${w.kw} · ${dinoOf(w.monday)[0]} · ${hhmm(w.h)}${w.extra >= 1 ? ' · +' + Math.floor(w.extra) + ' h' : ''}">${dinoSVG(w.monday, 30 + Math.min(4, Math.floor(w.extra)) * 4)}<small>${w.kw}</small></span>`).join('')}</div>`;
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
