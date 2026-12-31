// resumen (personal, en espagnol) : tout l'espace perso d'un coup d'œil. lit les données des autres pages, n'enregistre rien de nouveau.
// cartes : semaine du presupuesto, alcancías, 14 prochains jours, week-ends libres, prochaine factura, boda, une idea.
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, today, todayIso, addDays, mondayOf, parseIso, daysTo, toast } from '../util.js';
import { facturasP, cuando, pendientes, abiertos } from './perso.js';
import { huchas, saldoHucha, semanaActual } from './presupuesto.js';
import { vorOrtTage } from './ferien.js';
import ideas from './ideas.js';
import boda from './boda.js';
import { on as webOn, datos, tareasBoda, refresca } from '../bodaweb.js';

const DIAS = ['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá'], DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const COL = { factura: '#D98DAE', plazo: '#9A86C9', boda: '#E8B98A' };
const ui = { idea: 0 };
const chf0 = n => Math.round(+n || 0).toLocaleString('de-CH');
const dia = d => +d.slice(8);
const head = (t, pg, l = pg) => `<div class="re-h"><h2>${t}</h2><button data-act="rGo" data-pg="${pg}">${l} ›</button></div>`;
const tareas = () => tareasBoda().filter(t => !t.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));

/* ---------- presupuesto ---------- */
function semanaCard() {
  const s = semanaActual(), queda = s.budget - s.spent, p = s.budget > 0 ? Math.min(1, s.spent / s.budget) : 1, c = 2 * Math.PI * 50, mal = queda < 0;
  const body = s.ingreso <= 0 ? '<p class="muted">entra tu ingreso en finanzen para ver cuánto te queda por semana.</p>'
    : `<div class="re-row"><svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="var(--acc-pale)" stroke-width="11"/>
        ${p > 0 ? `<circle cx="60" cy="60" r="50" fill="none" stroke="${mal ? '#C0587E' : 'var(--acc)'}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 60 60)"/>` : ''}
        <text x="60" y="67" text-anchor="middle" font-size="22" fill="var(--encre)" font-family="inherit">${s.budget > 0 ? Math.round(s.spent / s.budget * 100) + ' %' : '—'}</text></svg>
      <div><div class="re-big" ${mal ? 'style="color:#C0587E"' : ''}>${mal ? `${chf0(-queda)} chf de más` : `te quedan ${chf0(queda)} chf`}</div>
        <div class="muted">${chf0(s.spent)} de ${chf0(Math.max(0, s.budget))} gastados<br>hasta el ${DIAS_L[parseIso(s.to).getDay()]}</div></div></div>`;
  return `<div class="card">${head('esta semana', 'presupuesto')}${body}</div>`;
}
function tarro(h) {
  const s = saldoHucha(h), p = h.objetivo ? Math.max(0, Math.min(1, s / h.objetivo)) : 0, alto = 68 * p, id = 'tr' + h.id;
  return `<div class="re-jar"><svg viewBox="0 0 70 92" aria-hidden="true"><clipPath id="${id}"><rect x="8" y="18" width="54" height="68" rx="13"/></clipPath>
      <rect x="8" y="18" width="54" height="68" rx="13" fill="${esc(h.color)}" opacity=".15"/><rect clip-path="url(#${id})" x="8" y="${86 - alto}" width="54" height="${alto}" fill="${esc(h.color)}"/>
      <rect x="8" y="18" width="54" height="68" rx="13" fill="none" stroke="${esc(h.color)}" stroke-width="2"/><rect x="15" y="8" width="40" height="9" rx="4" fill="${esc(h.color)}"/></svg>
    <b>${esc(h.nombre)}</b><small class="num muted">${chf0(s)}${h.objetivo ? ' / ' + chf0(h.objetivo) : ' chf'}</small></div>`;
}
function alcanciasCard() {
  const H = huchas();
  return `<div class="card re-w4">${head('alcancías', 'presupuesto')}<div class="re-jars">${H.map(tarro).join('') || '<p class="muted">crea tu primera alcancía en presupuesto</p>'}</div></div>`;
}

/* ---------- 14 días ---------- */
function diasCard() {
  const items = [...pendientes().filter(f => f.vence).map(f => ({ k: 'factura', d: f.vence, t: f.titulo + (f.monto ? ' · ' + chf0(f.monto) : '') })),
    ...abiertos().map(p => ({ k: 'plazo', d: p.date, t: p.titulo })), ...tareas().filter(t => t.due).map(t => ({ k: 'boda', d: t.due, t: t.titulo }))].sort((a, b) => a.d.localeCompare(b.d));
  const chip = (i, f) => `<span style="--gc:${COL[i.k]}"><b class="num">${f}</b> ${esc(i.t)}</span>`;
  const tarde = items.filter(i => daysTo(i.d) < 0), pronto = items.filter(i => daysTo(i.d) >= 0 && daysTo(i.d) < 14), luego = items.filter(i => i.k === 'plazo' && daysTo(i.d) >= 14 && daysTo(i.d) <= 30);
  const corto = d => fmt(d).slice(0, 5);
  const days = [...Array(14)].map((_, n) => {
    const x = addDays(today(), n), d = iso(x), L = pronto.filter(i => i.d === d);
    return `<div class="re-d ${n ? '' : 'hoy'} ${x.getDay() % 6 ? '' : 'we'}"><small>${n ? DIAS[x.getDay()] : 'hoy'}</small><span class="num">${x.getDate()}</span>${L.slice(0, 2).map(i => `<i style="--gc:${COL[i.k]}" title="${esc(i.t)}">${esc(i.t)}</i>`).join('')}${L.length > 2 ? `<small>+${L.length - 2}</small>` : ''}</div>`;
  }).join('');
  return `<div class="card re-w6">${head('próximos 14 días', 'calendario')}
    ${tarde.length ? `<div class="re-chips"><b class="warn">atrasado</b>${tarde.slice(0, 6).map(i => chip(i, corto(i.d))).join('')}${tarde.length > 6 ? `<small class="muted">+${tarde.length - 6}</small>` : ''}</div>` : ''}
    <div class="re-dias">${days}</div>
    ${pronto.length ? `<div class="re-chips movil">${pronto.map(i => chip(i, dia(i.d))).join('')}</div>` : ''}
    ${luego.length ? `<div class="re-chips"><small class="muted">más adelante</small>${luego.map(i => chip(i, corto(i.d))).join('')}</div>` : ''}
    <div class="re-leg muted"><span><i style="background:${COL.factura}"></i>facturas</span><span><i style="background:${COL.plazo}"></i>plazos</span><span><i style="background:${COL.boda}"></i>boda</span></div></div>`;
}

/* ---------- fines de semana libres : 6 meses, rangés au mois du samedi ---------- */
export function finesDeSemana(meses = 6) {
  const T = vorOrtTage(), fecha = M.settings().boda?.fecha, abs = Object.fromEntries(M.absenzen().map(a => [a.date, a])), t0 = today();
  // lundi ou vendredi entièrement libre (férié validé ou vacances) = week-end long
  const libre = d => { const f = M.feiertag(d), a = abs[d]; return (f && !f.halb) || (!!a && !a.halb && a.art !== 'krank'); };
  const fin = new Date(t0.getFullYear(), t0.getMonth() + meses, 1), out = [];
  for (let s = addDays(mondayOf(t0), 5); s < fin; s = addDays(s, 7)) {
    const sa = iso(s), so = iso(addDays(s, 1)), b = d => d === fecha ? 'boda' : T[d] || '';
    const larga = [addDays(s, -1), addDays(s, 2)].map(iso).filter(d => !T[d] && libre(d));
    out.push({ sa, so, ocSa: b(sa), ocSo: b(so), larga: !b(sa) && !b(so) && larga.length > 0 });
  }
  return out;
}
function findesCard() {
  const W = finesDeSemana(), libres = W.filter(w => !w.ocSa && !w.ocSo), grupos = [...new Set(W.map(w => w.sa.slice(0, 7)))];
  const fila = w => {
    const que = [...new Set([w.ocSa, w.ocSo].filter(Boolean))].join(' · '), medio = !w.ocSa !== !w.ocSo;
    const txt = !que ? (w.larga ? 'libre · largo' : 'libre') : medio ? `${w.ocSa ? 'do' : 'sá'} libre · ${que}` : que;
    return `<div class="re-fs ${!que ? 'libre' : medio ? 'medio' : ''}" title="${esc(txt)}"><span class="num">${dia(w.sa)}–${dia(w.so)}</span><span>${esc(txt)}</span></div>`;
  };
  return `<div class="card re-w6"><div class="re-h"><h2>fines de semana libres</h2><span class="muted">${libres.length} de ${W.length}</span></div>
    <div class="re-meses">${grupos.map(g => `<div><b>${MESES[+g.slice(5) - 1]}</b>${W.filter(w => w.sa.startsWith(g)).map(fila).join('')}</div>`).join('')}</div>
    <p class="muted re-nota">según tus carreras y einsätze en tide. tus citas de timetree no aparecen aquí.</p></div>`;
}

/* ---------- factura, boda, idea ---------- */
function facturaCard() {
  const P = pendientes(), f = P[0], sum = {};
  P.filter(x => x.vence && daysTo(x.vence) <= 14).forEach(x => { const m = x.moneda || 'CHF'; sum[m] = (sum[m] || 0) + (+x.monto || 0); });
  const total = Object.entries(sum).map(([m, v]) => `${chf0(v)} ${m}`).join(' + '), late = f?.vence && daysTo(f.vence) < 0;
  return `<div class="card">${head('próxima factura', 'facturas')}${!f ? '<p class="muted">todo pagado ✿</p>' : `
    <div class="stat num">${f.monto == null ? '—' : chf0(f.monto)} ${esc(f.moneda || 'CHF')}</div><div class="re-big">${esc(f.titulo)}</div>
    <div class="${late ? 'warn' : 'muted'}">${f.vence ? `${fmt(f.vence)} · ${cuando(f.vence)}` : 'sin fecha'}</div>
    <div class="muted re-nota">${P.length} pendiente${P.length > 1 ? 's' : ''}${total ? ` · ${total} en 14 días` : ''}</div>
    <div class="re-next" style="--gc:${COL.factura}"><button class="check" data-act="rPagar" data-id="${f.id}" aria-label="marcar como pagada : ${esc(f.titulo)}"></button><span>marcar como pagada</span></div>`}</div>`;
}
function bodaCard() {
  const fecha = M.settings().boda?.fecha, d = fecha ? daysTo(fecha) : null, T = tareasBoda(), W = webOn() && datos(), hechas = T.filter(t => t.done).length, n = tareas()[0];
  return `<div class="card">${head('boda', 'boda')}
    <div class="stat num">${d === null ? 'sin fecha' : d > 1 ? `faltan ${d} días` : d === 1 ? 'mañana ✿' : d === 0 ? '¡hoy! ✿' : 'casados ✿'}</div>
    ${W ? `<div class="re-big">vienen ${W.r.personas}${W.g.total ? ` · ${W.g.elegidos} de ${W.g.total} regalos` : ''}</div>` : ''}
    ${T.length ? `<div class="muted">${hechas} de ${T.length} tareas hechas</div><div class="progress"><i style="width:${hechas / T.length * 100}%"></i></div>` : '<p class="muted">todavía no hay tareas</p>'}
    ${n ? `<div class="re-next" style="--gc:${COL.boda}"><button class="check" data-act="btDone" data-id="${n.id}" aria-label="hecho : ${esc(n.titulo)}"></button><span>${esc(n.titulo)}${n.due ? `<br><small class="${daysTo(n.due) < 0 ? 'warn' : 'muted'}">${cuando(n.due)}</small>` : ''}</span></div>` : ''}</div>`;
}
function ideaCard() {
  const I = db.all('idea').filter(i => i.estado !== 'hecho').sort((a, b) => a.id.localeCompare(b.id));
  if (!I.length) return `<div class="card">${head('una idea para ti', 'ideas')}<p class="muted">guarda tu primera idea ✿</p></div>`;
  const i = I[(Math.floor(parseIso(todayIso()) / 864e5) + ui.idea) % I.length], mat = i.material || []; // une par jour, « otra » = la suivante
  const t = { '1h': '< 1 hora', medio: 'medio día', dia: 'un día', varios: 'varios días' }[i.tiempo];
  return `<div class="card"><div class="re-h"><h2>una idea para ti</h2>${I.length > 1 ? '<button data-act="rOtra">otra ›</button>' : ''}</div>
    <button class="re-idea" data-act="rIdea" data-id="${i.id}">${i.img ? `<img src="${esc(i.img)}" alt="">` : '<span class="re-noimg" aria-hidden="true">✿</span>'}<span class="re-big">${esc(i.titulo)}</span>
    <span class="muted">${[t, i.para && 'para ' + i.para, mat.length && `material ${mat.filter(m => m.ok).length}/${mat.length}`].filter(Boolean).map(esc).join(' · ') || esc(i.tipo || 'idea')}</span></button></div>`;
}

export default {
  render: () => (refresca(), `<h1 class="title">resumen</h1><p class="subtitle">lo que viene, de un vistazo</p>
    <div class="re-grid">${semanaCard()}${alcanciasCard()}${diasCard()}${findesCard()}${facturaCard()}${bodaCard()}${ideaCard()}</div>`),
  actions: {
    rGo(el, ctx) { ctx.go('perso', el.dataset.pg); },
    rOtra(el, ctx) { ui.idea++; ctx.render(); },
    rIdea(el, ctx) { ideas.actions.iOpen(el, ctx); ctx.go('perso', 'ideas'); },
    rPagar(el, ctx) { const f = db.get(el.dataset.id); facturasP.actions.fPay(el, ctx); if (f && !f.rec) toast(f.titulo + ' · pagada'); },
    btDone: boda.actions.btDone,
  },
};
