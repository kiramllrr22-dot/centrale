// éléments graphiques réutilisables : plante, camembert, anneau, calendrier
import { esc, hhmm, iso, addDays, todayIso } from './util.js';

export function plantSVG(p) {
  p = Math.max(0, Math.min(1.05, p || 0));
  const h = 20 + 105 * Math.min(p, 1), topY = 160 - h;
  const leaves = [[.08, -1], [.2, 1], [.35, -1], [.5, 1], [.65, -1], [.8, 1]];
  const leafSvg = leaves.map(([th, side]) => {
    const y = 160 - (20 + 105 * th) + 8, show = p >= th;
    return `<path class="leaf" d="M80 ${y} q ${side * 26} -14 ${side * 34} 4 q ${-side * 18} 12 ${-side * 34} -4z" fill="#8FCBA0" opacity="${show ? 1 : 0}" style="transform:scale(${show ? 1 : .3})"/>`;
  }).join('');
  const flower = p >= 1
    ? `<g class="flower">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="80" cy="${topY - 12}" rx="8" ry="14" fill="#F2B8CF" transform="rotate(${a} 80 ${topY})"/>`).join('')}<circle cx="80" cy="${topY}" r="7" fill="#F6D27A"/></g>`
    : p >= .9 ? `<ellipse cx="80" cy="${topY - 4}" rx="7" ry="10" fill="#F2B8CF"/>` : '';
  return `<svg class="plant" viewBox="0 0 160 200" role="img" aria-label="pflanze ${Math.round(p * 100)} %">
    <path d="M80 160 L80 ${topY}" stroke="#7DB88F" stroke-width="4" stroke-linecap="round"/>
    ${leafSvg}${flower}
    <path d="M44 158 h72 l-8 36 h-56z" fill="#F6DCE7"/><rect x="40" y="152" width="80" height="10" rx="4" fill="#E9BFD2"/>
  </svg>`;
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

/* ---------- le phare (remplace la plante) ----------
   l'eau monte au pied du phare avec les heures de la semaine (p = 0…1) ; à 100 % le phare s'allume.
   bateaux = jours entiers d'überstunden (saldo / jour), au-delà de 5 : « +n ». couleurs pastel claires. */
export function phareSVG(p, saldo = 0, day = 6.8) {
  p = Math.max(0, p || 0); const lit = p >= 1, sea = 138 - Math.min(p, 1) * 58;
  const boats = saldo > 0 ? Math.floor(saldo / day + 1e-6) : 0, shown = Math.min(boats, 5);
  const wave = (y, a, ph) => { let d = `M-40 ${y}`; for (let x = -40; x <= 380; x += 20) d += ` Q${x + 10} ${y + (((x / 20) + ph) % 2 ? a : -a)} ${x + 20} ${y}`; return d + ' L380 160 L-40 160 Z'; };
  const boat = i => { const x = 30 + i * 36, y = sea - 1; return `<g class="ph-boat" style="animation-delay:${i * .6}s"><path d="M${x - 10} ${y} L${x + 10} ${y} L${x + 6} ${y + 6} L${x - 6} ${y + 6} Z" fill="#8A8FB3"/><path d="M${x} ${y - 1} L${x} ${y - 16} L${x + 8} ${y - 3} Z" fill="#E9B3C9"/><path d="M${x - 1} ${y - 14} L${x - 1} ${y - 2} L${x - 7} ${y - 3} Z" fill="#FBF3E1" stroke="#E6DCC6" stroke-width=".5"/></g>`; };
  const week = lit ? 'woche geschafft – der leuchtturm brennt ✿' : `${Math.round(p * 100)} % der woche`;
  const ueber = boats >= 5 ? 'eine ganze woche überstunden' : boats >= 3 ? 'ein langes wochenende gespart' : boats >= 1 ? `${boats === 1 ? 'ein freier tag' : boats + ' freie tage'} gespart` : '';
  return `<figure class="phare"><svg viewBox="0 0 320 150" role="img" aria-label="${week}${ueber ? ' · ' + ueber : ''}">
    <path d="M0 138 Q80 131 160 136 T320 134 L320 150 L0 150 Z" fill="#F6EFE2"/>
    ${lit ? '<circle cx="262" cy="35" r="26" fill="#F7E3A1" opacity=".35" class="ph-glow"/>' : ''}
    <path d="M230 150 L236 120 Q250 110 268 114 L290 106 Q304 114 310 150 Z" fill="#E6E2EE"/>
    <g transform="translate(262 0)">
      <path d="M-5 30 L5 30 L3 24 L-3 24 Z" fill="#8A8FB3"/><circle cx="0" cy="21" r="2" fill="#8A8FB3"/>
      <rect x="-7" y="30" width="14" height="10" rx="1.5" fill="${lit ? '#F7E3A1' : '#FBF3E1'}" stroke="#8A8FB3" stroke-width="1.5"/>
      <path d="M-9 40 L9 40 L12 114 L-12 114 Z" fill="#8A8FB3"/><path d="M-10 62 L10 62 L10.8 74 L-10.8 74 Z" fill="#E9B3C9"/>
      ${lit ? '<g class="ph-rays" stroke-width="2.2" stroke-linecap="round"><path d="M-9 35 L-42 23" stroke="#7E9FD6"/><path d="M-9 35 L-44 36" stroke="#9A86C9"/><path d="M-9 35 L-42 49" stroke="#D98DAE"/></g>' : ''}
    </g>
    ${p > 0 ? `<g class="ph-sea"><path d="${wave(sea + 3, 3, 1)}" fill="#C6D6F2" opacity=".75"/><path d="${wave(sea + 7, 2.5, 0)}" fill="#A9C0EA" opacity=".7"/></g>` : ''}
    ${p > 0 ? Array.from({ length: shown }, (_, i) => boat(i)).join('') : ''}
    ${boats > 5 && p > 0 ? `<text x="${30 + 5 * 36}" y="${sea + 2}" font-size="11" fill="#8A8FB3">+${boats - 5}</text>` : ''}
  </svg><figcaption>${week}${ueber ? `<br><span class="ph-ueber">${ueber}</span>` : ''}</figcaption></figure>`;
}
