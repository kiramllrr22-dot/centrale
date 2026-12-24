// onglet « impuestos » de presupuesto (canton de vaud) : estimation, acomptes, combien mettre dans l'alcancía.
// saisie : settings.impuestos { 'aaaa': { casados, coef, fuente, neto, neto2, seguro, tres, transporte, comidas, alquiler, otros, anticipo, pagados, icc, ifd } }
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, todayIso, pad, toast } from '../util.js';
import { nettoMonat } from './finanzen.js';
import { AÑOS, impuesto, imponible } from '../impuestos.js';

const chf0 = n => Math.round(+n || 0).toLocaleString('de-CH');
const YS = Object.keys(AÑOS).map(Number), Y0 = Math.min(...YS), Y1 = Math.max(...YS);
const NUM = ['coef', 'neto', 'neto2', 'seguro', 'tres', 'transporte', 'comidas', 'alquiler', 'otros', 'anticipo', 'icc', 'ifd'];
const guardados = () => M.settings().impuestos || {};
const guardar = (y, patch) => M.saveSettings({ impuestos: { ...guardados(), [y]: { ...datos(y), ...patch } } });

// une année sans saisie reprend la précédente, sauf ce qui change chaque année
function datos(y) {
  const all = guardados(); if (all[y]) return all[y];
  const prev = Object.keys(all).filter(k => +k < y).sort().pop(); if (!prev) return {};
  const { neto, neto2, anticipo, pagados, icc, ifd, ...resto } = all[prev];
  return resto;
}
// salaire net de l'année lu dans finanzen (versé, sinon estimé)
function salario(y) {
  const v = [...Array(12)].map((_, i) => nettoMonat(`${y}-${pad(i + 1)}`).v);
  return { v: Math.round(v.reduce((a, b) => a + b, 0)), meses: v.filter(x => x > 0).length };
}
export function calculo(y) {
  const d = datos(y), sal = salario(y), neto = d.neto ?? sal.v, ano = Math.min(y, Y1);
  const est = imponible({ ...d, neto }, ano), icc = d.icc ?? est.icc, ifd = d.ifd ?? est.ifd;
  const listo = !!d.coef && (neto > 0 || d.icc != null);
  return { d, sal, icc, ifd, listo, t: impuesto({ ano, casados: d.casados, icc, ifd, coef: d.coef || 0 }) };
}
const alcancia = huchas => huchas.find(h => /impuesto/i.test(h.nombre));

export function impuestosView(y, { huchas, saldo }) {
  if (y < Y0) return `<p class="hint">el cálculo empieza en ${Y0}.</p>`;
  const { d, sal, icc, ifd, listo, t } = calculo(y), h = alcancia(huchas);
  const hoy = todayIso().slice(0, 7), pag = d.pagados || 0, anual = (+d.anticipo || 0) * 12, falta = Math.max(0, t.total - anual);
  const tengo = h ? saldo(h, hoy) : 0;
  const hecho = h && db.all('presmes').some(m => m.ym === hoy && +m.ahorro?.[h.id] > 0); // déjà mis de côté ce mois
  const meses = Math.max(1, (y + 1 - +hoy.slice(0, 4)) * 12 + 3 - +hoy.slice(5) + (hecho ? 0 : 1));
  const resto = Math.max(0, falta - tengo), porMes = Math.ceil(resto / meses / 5) * 5;
  const meta = Math.ceil(falta / 10) * 10;
  const partes = [['cantón', t.canton, '#9A86C9'], ['comuna', t.comuna, '#7E9FD6'], ['confederación', t.fed, '#E6C36A']].filter(p => p[1] > 0);
  const num = (k, label, ph = '', step = 1) => `<label>${label}<input type="number" min="0" step="${step}" name="${k}" value="${d[k] ?? ''}" placeholder="${ph}"></label>`;
  const sn = (k, label, a, b, extra = '') => `<label>${label}<select name="${k}" ${extra}><option value="">${a}</option><option value="1" ${d[k] ? 'selected' : ''}>${b}</option></select></label>`;
  const ahorro = d.fuente
    ? '<div class="stat">✿</div><div class="stat-label">el impuesto ya se descuenta de tu salario cada mes : en principio no hay nada que guardar.</div>'
    : !resto ? `<div class="stat">✓</div><div class="stat-label">${falta ? `tu alcancía cubre lo que falta (${chf0(falta)})` : `tus anticipos cubren la estimación${anual - t.total > 100 ? `, y sobran unos ${chf0(anual - t.total)}` : ''}`}</div>`
    : `<div class="stat num">+ ${chf0(porMes)} chf</div><div class="stat-label">por mes en la alcancía «${esc(h?.nombre || 'impuestos')}», hasta marzo ${y + 1}<br>faltan ${chf0(resto)} · ya tienes ${chf0(tengo)}</div>${h?.objetivo === meta && h.fecha === `${y + 1}-03-31` ? '<div class="stat-label" style="margin-top:8px">✓ es el objetivo de tu alcancía</div>' : `<button class="btn primary small" data-act="impObjetivo" data-y="${y}" data-m="${meta}" style="margin-top:8px">usar como objetivo</button>`}`;
  return `${listo ? `<div class="grid imp-top">
      <div class="card"><div class="stat num">≈ ${chf0(t.total)} chf</div><div class="stat-label">impuestos estimados ${y}</div>
        <div class="imp-bar">${partes.map(p => `<div style="flex:${p[1]};background:${p[2]}"></div>`).join('')}</div>
        <ul class="legend inline">${partes.map(p => `<li><i style="background:${p[2]}"></i>${p[0]} ${chf0(p[1])}</li>`).join('')}</ul></div>
      ${d.fuente ? '' : `<div class="card">${d.anticipo ? `<div class="stat num">${chf0(d.anticipo)} chf</div><div class="stat-label">por mes en tus anticipos (acomptes)<br>12 facturas · ${chf0(anual)} al año</div>` : '<div class="stat">?</div><div class="stat-label">escribe abajo cuánto pagas de anticipo (acompte) por mes. sin anticipos, todo queda por guardar.</div>'}</div>`}
      <div class="card" style="background:var(--acc-pale)">${ahorro}</div></div>`
    : '<p class="hint">rellena abajo tus datos : hacen falta el coeficiente de tu comuna y tu salario neto.</p>'}
    <div class="card" style="margin-top:14px"><h2 class="sec" style="margin-top:0">el año de tus impuestos ${y}</h2>
      <div class="imp-ano">${d.fuente ? '' : `<div><div class="imp-dots">${[...Array(12)].map((_, i) => `<button class="${i < pag ? 'on' : ''}" data-act="impPag" data-y="${y}" data-n="${i + 1}" aria-label="anticipo ${i + 1}" aria-pressed="${i < pag}">${i + 1}</button>`).join('')}</div>
        <small class="muted">12 anticipos, al final de cada mes · ${pag} pagado${pag === 1 ? '' : 's'} (clic para marcar)</small></div>`}
        <div class="imp-fechas"><span><b class="num">15|03|${pad((y + 1) % 100)}</b>declaración</span>${d.fuente ? '' : `<span><b class="num">31|03|${pad((y + 1) % 100)}</b>impuesto federal</span>`}<span><b class="num">30|06|${pad((y + 1) % 100)}</b>último día tolerado</span></div></div></div>
    <form class="card" data-form="impSave" data-y="${y}" style="margin-top:14px"><h2 class="sec" style="margin-top:0">mis datos ${y} <small>montos por año, en chf</small></h2>
      <div class="fgrid">
        ${sn('casados', 'situación', 'una persona', 'pareja casada', 'data-change="impCas"')}
        ${num('coef', 'coeficiente de mi comuna (%)', 'ej. 70', 'any')}
        ${num('neto', 'mi salario neto del año', sal.v ? `${sal.v} (de finanzen, ${sal.meses} meses)` : 'casilla 11 del certificado')}
        <label data-pareja ${d.casados ? '' : 'hidden'}>salario neto de mi pareja<input type="number" min="0" name="neto2" value="${d.neto2 ?? ''}"></label>
        ${sn('fuente', 'impuesto descontado del salario', 'no', 'sí (impôt à la source)')}
        ${num('anticipo', 'anticipo (acompte) por mes', '', .05)}
        ${num('seguro', 'seguro médico, menos subsidio')}
        ${num('tres', 'tercer pilar (3a)', `máx. ${AÑOS[Math.min(y, Y1)].max3a}`)}
        ${num('transporte', 'transporte al trabajo')}
        ${num('comidas', 'comidas fuera por trabajo', 'máx. 3200')}
        ${num('alquiler', 'alquiler sin gastos')}
        ${num('otros', 'otras deducciones')}</div>
      <details ${d.icc != null || d.ifd != null ? 'open' : ''} style="margin-top:12px"><summary>tengo una taxación : usar sus cifras</summary>
        <p class="muted" style="font-size:.85rem">si las escribes, reemplazan la estimación hecha con tu salario.</p>
        <div class="fgrid">${num('icc', 'ingreso imponible · cantón y comuna')}${num('ifd', 'ingreso imponible · federal')}</div></details>
      <div class="dlg-actions"><button class="btn primary">guardar</button></div>
      ${listo ? `<p class="muted" style="font-size:.85rem">ingreso imponible usado : ${chf0(icc)} (cantón y comuna) · ${chf0(ifd)} (federal)</p>` : ''}
      <p class="muted" style="font-size:.8rem;margin-bottom:0">es una estimación, no una decisión oficial : sin hijos, sin fortuna (cuenta desde 60'000 chf por persona) ni casos especiales. ${y > Y1 ? `usa las tarifas de ${Y1}.` : y === 2027 ? 'rebaja cantonal del 12 % incluida ; la tarifa de vaud es la de 2026.' : 'tarifas 2026, rebaja cantonal del 5 % incluida.'}
        el coeficiente está en la <a href="https://www.vd.ch/etat-droit-finances/communes/finances-communales/arretes-dimposition-et-tableaux-des-impots-communaux" target="_blank" rel="noopener">lista del cantón</a>.</p></form>`;
}

export const actions = {
  impPag(el, ctx) { const y = +el.dataset.y, n = +el.dataset.n; guardar(y, { pagados: datos(y).pagados === n ? n - 1 : n }); ctx.render(); },
  impObjetivo(el, ctx) {
    const y = +el.dataset.y, v = { objetivo: +el.dataset.m, fecha: `${y + 1}-03-31` }, H = db.all('hucha'), h = alcancia(H);
    db.put('hucha', h ? { ...h, ...v } : { nombre: 'impuestos', color: '#E6C36A', inicial: 0, orden: H.length, ...v });
    toast('objetivo guardado en la alcancía'); ctx.render();
  },
};
export const changes = { impCas(el) { el.form.querySelector('[data-pareja]').hidden = !el.value; } };
export const forms = {
  impSave(f, ctx) {
    const v = { casados: !!f.casados.value, fuente: !!f.fuente.value };
    NUM.forEach(k => { const x = f.elements[k].value; v[k] = x === '' ? null : +x; });
    guardar(+f.dataset.y, v); toast('guardado'); ctx.render();
  },
};
