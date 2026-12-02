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
