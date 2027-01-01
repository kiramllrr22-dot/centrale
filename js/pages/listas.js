// listas (personal, espagnol du venezuela) : listes et notes stylées. style « marea + collage » : une affiche de formes découpées
// par liste, et une mer en papier qui monte à mesure qu'on coche.
// kind `lista` { nombre, tipo lista|regalos|nota|deseos (envies en images, voir deseos.js)|productos (étagères, voir productos.js), color, forma, fija, items:[{ id, t, sec (section ou personne), done | est 0|1|2, precio, link }], texto (nota), created, tocada }
import * as db from '../db.js';
import { esc, uuid, toast } from '../util.js';
import * as des from './deseos.js';
import * as pro from './productos.js';

// f = fond, m = mer, a = forme découpée, t = texte et cases
export const COLOR = {
  terracota: ['#F3D9D3', '#C75B4A', '#E9B44C', '#A4432F'], mostaza: ['#E9B44C', '#28536B', '#F7EFE2', '#28536B'], salvia: ['#C9D5C0', '#3F6B4F', '#C75B4A', '#3F6B4F'], rosa: ['#F7E6DC', '#D98DAE', '#28536B', '#A84D77'],
  noche: ['#28536B', '#E3A79A', '#F3D9D3', '#28536B'], lila: ['#E6DDF1', '#7A66AC', '#E9B44C', '#66529A'], cielo: ['#D5E6EC', '#3E7C9B', '#D98DAE', '#2F6681'], coral: ['#D4705E', '#F7E9DA', '#28536B', '#A4432F'],
};
// formes découpées, 172 × 200 : a = couleur de la forme, m = couleur de la mer
export const FORMA = {
  sol: '<circle cx="112" cy="70" r="37"/>',
  rama: '<path d="M84 210C78 160 90 105 86 40l6-1c5 62-6 120-1 171ZM87 150q-58 2-66-50 60 0 66 50ZM90 112q58 0 64-54-60 4-64 54ZM88 74Q50 62 52 20q38 10 36 54Z"/>',
  arco: '<path d="M28 210V92a58 58 0 0 1 116 0v118h-24V92a34 34 0 0 0-68 0v118Z"/><path d="M68 210V94a18 18 0 0 1 36 0v116Z" class="m"/>',
  piedras: '<path d="M30 176q-6-32 34-36 58-6 78 16 12 26-26 34-74 10-86-14Z"/><path d="M46 124q-2-26 34-28 42-2 48 18 4 22-32 24-46 4-50-14Z" class="m"/><path d="M62 82q0-22 26-22 26 2 26 20t-28 18q-24 0-24-16Z"/>',
  alga: '<path d="M80 212c4-30-26-38-22-62s-28-28-20-50 24-2 22 16 20 12 18-12-20-38-4-58 30 6 20 28 10 34 20 14 26-20 24 0-30 24-26 50 22 14 26 30-24 14-26 44Z"/>',
  vela: '<path d="M92 24q50 58 46 112H92ZM82 48v88H40q6-52 42-88Z"/><path d="M26 146h122q-10 34-34 36H60q-26-2-34-36Z" class="m"/>',
  luna: '<path d="M116 28a50 50 0 1 0 26 74 42 42 0 1 1-26-74Z"/><circle cx="40" cy="40" r="6" class="m"/><circle cx="146" cy="40" r="4" class="m"/>',
  hoja: '<path d="M40 176C10 110 40 40 134 24c16 86-20 142-94 152Z"/><path d="M36 196C56 140 78 100 112 56" class="l"/>',
};
const TIPO = { lista: ['para marcar', 'terracota', 'sol'], regalos: ['ideas de regalo', 'mostaza', 'arco'], nota: ['nota libre', 'salvia', 'rama'], deseos: ['deseos con foto', 'cielo', 'vela'], productos: ['mis productos', 'coral', 'piedras'] };
const EST = ['idea', 'comprado', 'envuelto'];

const ui = { id: null, q: '', estilo: false, edit: null, nueva: false, draft: {} };
export const llano = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const chf0 = n => Math.round(+n || 0).toLocaleString('de-CH');
const listas = () => db.all('lista').sort((a, b) => (b.tocada || '').localeCompare(a.tocada || ''));
const abierta = () => ui.id ? db.get(ui.id) : null;
const hecho = i => !!(i.est || i.done);
const suma = I => I.reduce((a, i) => a + (+i.precio || 0), 0);
const est = l => { const c = COLOR[l.color] || COLOR.terracota; return `style="--f:${c[0]};--m:${c[1]};--a:${c[2]};--tt:${c[3]};--n:${nivel(l)}"`; };
// niveau de la mer : 0,16 (rien de coché) → 0,74 (tout coché)
const nivel = l => { const I = l.items || []; if (l.tipo === 'deseos') return +(.16 + .58 * (l.id ? des.nivel(l) : 0)).toFixed(3); return /nota|productos/.test(l.tipo) ? .4 : +(.16 + .58 * (I.length ? I.filter(hecho).length / I.length : 0)).toFixed(3); };
// la mer : une couche claire derrière, une couche devant avec les fines lignes ondulées ; `k` décale les vagues d'une liste à l'autre
export function mar(k) {
  const y = (x, j, z) => 9 + j * 8.5 + Math.sin(x / 172 * 7 + j * .38 + z) * (6.5 - j * .15) + Math.sin(x / 172 * 15 + j * .3 + z) * 1.7;
  const linea = (j, z) => { let o = ''; for (let x = 0; x <= 172; x += 4) o += `${x ? 'L' : 'M'}${x} ${y(x, j, z).toFixed(1)}`; return o; };
  return `<svg class="ls-mar" viewBox="0 0 172 200" preserveAspectRatio="none" aria-hidden="true"><path class="d" d="${linea(0, k + 2.4)}V200H0Z" transform="translate(0 -7)"/><path class="m" d="${linea(0, k)}V200H0Z"/>${[...Array(20)].map((_, j) => `<path class="o" d="${linea(j + 1, k)}"/>`).join('')}</svg>`;
}
const cartel = l => `<span class="ls-car"><svg class="ls-for" viewBox="0 0 172 200" aria-hidden="true">${FORMA[l.forma] || FORMA.sol}</svg>${mar([...String(l.id || l.forma)].reduce((a, c) => a + c.charCodeAt(0), 0) % 7)}</span>`;
const guarda = l => db.put('lista', { ...l, tocada: new Date().toISOString() });
const conItems = (l, f) => guarda({ ...l, items: f([...(l.items || [])]) });
const cuenta = l => {
  const I = l.items || [], k = I.filter(hecho).length;
  if (l.tipo === 'nota') return 'nota';
  if (l.tipo === 'deseos') return des.cuenta(l);
  if (l.tipo === 'productos') return pro.cuenta(l);
  if (!I.length) return 'todavía vacía';
  const n = I.length - k, q = !n ? '¡todo listo! ✿' : n === 1 ? 'queda 1' : `quedan ${n}`;
  if (l.tipo !== 'regalos') return q;
  const p = new Set(I.map(i => i.sec).filter(Boolean)).size;
  return `${p ? `${p} persona${p > 1 ? 's' : ''} · ` : ''}${q}`;
};

/* ---------- le mur de cartes ---------- */
const tarjeta = l => `<button class="ls-c" ${est(l)} data-act="lsAbre" data-id="${l.id}">${cartel(l)}<b>${esc(l.nombre)}</b><small>${cuenta(l)}</small></button>`;
function muro() {
  const q = llano(ui.q), R = listas().filter(l => !q || llano([l.nombre, l.texto, l.tipo === 'deseos' ? des.texto(l) : l.tipo === 'productos' ? pro.texto(l) : '', ...(l.items || []).flatMap(i => [i.t, i.sec])].join(' ')).includes(q));
  const F = R.filter(l => l.fija), O = R.filter(l => !l.fija);
  if (q && !R.length) return '<p class="muted">nada con esas palabras</p>';
  return `${F.length ? `<h2 class="ls-h">fijadas</h2><div class="ls-muro">${F.map(tarjeta).join('')}</div>` : ''}
    ${F.length && O.length ? '<h2 class="ls-h">todas</h2>' : ''}<div class="ls-muro">${O.map(tarjeta).join('')}${q ? '' : '<button class="ls-c ls-mas" data-act="lsNueva"><span class="ls-car" aria-hidden="true">+</span><b>nueva lista</b></button>'}</div>`;
}
const formNueva = () => `<form class="card ls-nueva" data-form="lsCrea"><label>¿cómo se llama?<input type="text" name="nombre" placeholder="libros por leer, maleta, mis deseos …" autocomplete="off" required></label>
    <div class="ls-tipos">${Object.entries(TIPO).map(([k, [t, color, forma]], n) => `<label ${est({ color, forma, tipo: 'nota' })}><input type="radio" name="tipo" value="${k}" ${n ? '' : 'checked'}>${cartel({ forma })}<span>${t}</span></label>`).join('')}</div>
    <div class="dlg-actions"><button type="button" class="btn" data-act="lsNoNueva">cancelar</button><button class="btn primary">crear</button></div></form>`;
function mural() {
  const n = listas().length;
  return `<h1 class="title">listas</h1><p class="subtitle">cuanto más marcas, más sube la marea</p>
    ${ui.nueva ? formNueva() : ''}
    ${n ? `<input type="search" class="ls-q" data-input="lsBusca" value="${esc(ui.q)}" placeholder="buscar en todas mis listas" aria-label="buscar en todas mis listas">` : `<p>empieza con una de estas, o crea la tuya :</p><div class="filters">${[['cosas por hacer', 'lista'], ['mis deseos', 'deseos'], ['mis productos', 'productos'], ['ideas de regalo', 'regalos'], ['compras', 'lista'], ['libros por leer', 'lista']].map(([t, k]) => `<button data-act="lsInicio" data-t="${t}" data-k="${k}">+ ${t}</button>`).join('')}</div>`}
    <div id="lsMuro">${muro()}</div>`;
}

/* ---------- une liste ouverte ---------- */
function editor(l, i) {
  const r = l.tipo === 'regalos';
  return `<form class="ls-edit" data-form="lsItem" data-id="${i.id}"><input type="text" name="t" value="${esc(i.t)}" aria-label="texto" required>
    <div class="ls-campos"><input type="text" name="sec" list="lsSecs" value="${esc(i.sec)}" placeholder="${r ? 'para quién' : 'sección'}" aria-label="${r ? 'para quién' : 'sección'}">${r ? `<input type="number" name="precio" min="0" step="any" value="${i.precio ?? ''}" placeholder="chf" aria-label="precio en chf">` : ''}<input type="url" name="link" value="${esc(i.link)}" placeholder="https://…" aria-label="link"></div>
    <div class="ls-bts"><button type="button" class="btn small" data-act="lsMueve" data-id="${i.id}" data-d="-1" aria-label="subir">↑</button><button type="button" class="btn small" data-act="lsMueve" data-id="${i.id}" data-d="1" aria-label="bajar">↓</button><button type="button" class="btn small" data-act="lsQuita" data-id="${i.id}">borrar</button><button class="btn small primary">listo</button></div></form>`;
}
function fila(l, i) {
  if (ui.edit === i.id) return editor(l, i);
  const link = /^https?:\/\//i.test(i.link || '') ? `<a href="${esc(i.link)}" target="_blank" rel="noopener">ver ↗</a>` : '';
  return `<div class="ls-it ${hecho(i) ? 'done' : ''}"><button class="ls-ck" data-act="lsMarca" data-id="${i.id}" aria-pressed="${hecho(i)}" aria-label="${esc(i.t)}"><svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11"/><path d="m8 13.5 3.7 3.7 6.8-7.7"/></svg></button>
    <button class="ls-t" data-act="lsEdita" data-id="${i.id}" title="editar"><i>${esc(i.t)}</i></button>${link}${i.precio ? `<small class="num">${chf0(i.precio)} chf</small>` : ''}${l.tipo === 'regalos' ? `<button class="ls-est ${i.est ? 'ok' : ''}" data-act="lsEst" data-id="${i.id}">${EST[i.est || 0]}</button>` : ''}</div>`;
}
const estilo = l => `<div class="ls-estilo"><input type="text" class="ls-nom" data-change="lsNombre" value="${esc(l.nombre)}" aria-label="nombre de la lista">
    <p>colores</p><div class="ls-cols">${Object.keys(COLOR).map(k => `<button class="${l.color === k ? 'on' : ''}" ${est({ color: k, tipo: 'nota' })} data-act="lsSet" data-k="color" data-v="${k}" aria-label="${k}" aria-pressed="${l.color === k}"></button>`).join('')}</div>
    <p>forma</p><div class="ls-fors">${Object.keys(FORMA).map(k => `<button class="${l.forma === k ? 'on' : ''}" data-act="lsSet" data-k="forma" data-v="${k}" aria-label="${k}" aria-pressed="${l.forma === k}">${cartel({ forma: k })}</button>`).join('')}</div></div>`;
function hoja(l) {
  if (l.tipo === 'nota') return `<textarea class="ls-txt" data-input="lsTexto" data-id="${l.id}" rows="8" placeholder="escribe aquí …" aria-label="nota">${esc(l.texto)}</textarea>`;
  const I = l.items || [], r = l.tipo === 'regalos', S = [...new Set(I.map(i => i.sec || ''))].sort((a, b) => !!a - !!b), d = ui.draft;
  return `${S.map(s => { const G = I.filter(i => (i.sec || '') === s), tot = suma(G); return `${s ? `<h3 class="ls-sec">${esc(s)}${tot ? `<small class="num">${chf0(tot)} chf</small>` : ''}</h3>` : ''}${[...G.filter(i => !hecho(i)), ...G.filter(hecho)].map(i => fila(l, i)).join('')}`; }).join('')}
    <form class="ls-add" data-form="lsAnade"><div><input type="text" name="t" data-input="lsDraft" value="${esc(d.t)}" placeholder="${r ? 'una idea de regalo …' : 'añadir algo …'}" aria-label="añadir" autocomplete="off" enterkeyhint="done"><button aria-label="añadir">+</button></div>
      <div class="ls-campos"><input type="text" name="sec" data-input="lsDraft" list="lsSecs" value="${esc(d.sec)}" placeholder="${r ? 'para quién' : 'sección (si quieres)'}" aria-label="${r ? 'para quién' : 'sección'}" autocomplete="off">${r ? `<input type="number" name="precio" data-input="lsDraft" min="0" step="any" value="${esc(d.precio)}" placeholder="chf" aria-label="precio en chf">` : ''}</div>
      <datalist id="lsSecs">${S.filter(Boolean).map(s => `<option value="${esc(s)}">`).join('')}</datalist></form>`;
}
function abiertaHtml(l) {
  if (l.tipo === 'deseos') { des.enLista(l.id); return des.vista(l, ui.estilo && `<div ${est(l)}>${estilo(l)}</div>`); }
  if (l.tipo === 'productos') { pro.enLista(l.id); return pro.vista(l, ui.estilo && `<div ${est(l)}>${estilo(l)}</div>`); }
  const I = l.items || [], tot = suma(I), n = I.filter(hecho).length;
  requestAnimationFrame(crece);
  return `<div class="ls-lista" ${est(l)}><div class="ls-cab">${cartel(l)}<div class="ls-ac"><button data-act="lsCierra">‹ listas</button><span></span><button data-act="lsFija" aria-pressed="${!!l.fija}">${l.fija ? 'fijada ✓' : 'fijar'}</button><button data-act="lsEstilo" aria-expanded="${ui.estilo}">estilo</button></div></div>
    <div class="ls-tit"><h1>${esc(l.nombre)}</h1><p>${cuenta(l)}${tot ? ` · ${chf0(tot)} chf` : ''}</p></div>
    ${ui.estilo ? estilo(l) : ''}
    <div class="ls-hoja">${hoja(l)}</div>
    <div class="ls-pie">${n ? `<button data-act="lsReinicia">desmarcar todo</button><button data-act="lsLimpia">quitar lo marcado (${n})</button>` : ''}<button data-act="lsCopia">copiar</button><button data-act="lsBorra">borrar la lista</button></div></div>`;
}

/* ---------- petites aides ---------- */
const crece = () => { const t = document.querySelector('.ls-txt'); if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
let notaT = null, notaPend = null;
function guardaNota() { clearTimeout(notaT); const p = notaPend; notaPend = null; const l = p && db.get(p.id); if (l && l.texto !== p.v) guarda({ ...l, texto: p.v }); }
// enregistre ce qui est en cours de saisie (note, ligne ouverte) avant toute autre action
function alDia() {
  guardaNota();
  const f = document.querySelector('[data-form=lsItem]'), l = abierta();
  if (f && l && f.t.value.trim()) {
    const v = { t: f.t.value.trim(), sec: f.sec.value.trim(), link: f.link.value.trim() }; if (f.precio) v.precio = f.precio.value ? +f.precio.value : null;
    const i = (l.items || []).find(x => x.id === f.dataset.id);
    if (i && Object.keys(v).some(k => (i[k] ?? '') !== (v[k] ?? ''))) conItems(l, I => I.map(x => x.id === i.id ? { ...x, ...v } : x));
  }
}
// la couleur ou la forme la moins utilisée
export const menos = (L, O, k, ya = () => 0) => Object.keys(O).map((x, i) => [L.filter(l => l[k] === x).length + ya(x) * .5, i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2];
export function crear(nombre, tipo) {
  // de préférence pas deux fois la même affiche
  const L = listas(), color = menos(L, COLOR, 'color'), forma = menos(L, FORMA, 'forma', f => L.filter(l => l.color === color && l.forma === f).length * 3);
  return guarda({ nombre, tipo, color, forma, fija: false, items: [], texto: '', created: new Date().toISOString() });
}
const nuevos = (l, textos, x) => conItems(l, I => [...I, ...textos.map(t => ({ id: uuid(), t, ...x }))]);
const ir = (id, ctx) => { ui.id = id; ui.estilo = false; ui.edit = null; ui.nueva = false; ui.draft = {}; des.reset(); pro.reset(); ctx.render(); window.scrollTo(0, 0); };
const foco = s => document.querySelector(s)?.focus();

export default {
  render: () => { const l = abierta(); return l ? abiertaHtml(l) : mural(); },
  actions: {
    ...des.actions, ...pro.actions,
    lsAbre(el, ctx) { ir(el.dataset.id, ctx); },
    lsCierra(el, ctx) { alDia(); ir(null, ctx); },
    lsNueva(el, ctx) { ui.nueva = true; ctx.render(); window.scrollTo(0, 0); foco('[data-form=lsCrea] [name=nombre]'); },
    lsNoNueva(el, ctx) { ui.nueva = false; ctx.render(); },
    lsInicio(el, ctx) { ir(crear(el.dataset.t, el.dataset.k), ctx); foco('.ls-add [name=t]'); },
    lsFija(el, ctx) { alDia(); const l = abierta(); guarda({ ...l, fija: !l.fija }); ctx.render(); },
    lsEstilo(el, ctx) { alDia(); ui.estilo = !ui.estilo; ctx.render(); },
    lsSet(el, ctx) { alDia(); guarda({ ...abierta(), [el.dataset.k]: el.dataset.v }); ctx.render(); },
    lsMarca(el, ctx) {
      alDia(); const l = abierta(), i = l.items.find(x => x.id === el.dataset.id), si = !hecho(i);
      conItems(l, I => I.map(x => x.id === i.id ? { ...x, ...(l.tipo === 'regalos' ? { est: si ? 1 : 0 } : { done: si }) } : x));
      el.closest('.ls-it').classList.toggle('done', si); el.setAttribute('aria-pressed', si);
      if (si) el.classList.add('pop');
      document.querySelector('.ls-lista').style.setProperty('--n', nivel(abierta())); // la mer monte ou descend
      // la ligne descend seulement après l'animation, et jamais pendant une saisie
      setTimeout(() => { if (ui.id === l.id && !ui.edit && document.querySelector('.ls-lista') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) ctx.render(); }, 900);
    },
    lsEst(el, ctx) { alDia(); conItems(abierta(), I => I.map(x => x.id === el.dataset.id ? { ...x, est: ((x.est || 0) + 1) % 3 } : x)); ctx.render(); },
    lsEdita(el, ctx) { alDia(); ui.edit = el.dataset.id; ctx.render(); foco('.ls-edit [name=t]'); },
    lsMueve(el, ctx) {
      alDia(); conItems(abierta(), I => {
        const a = I.findIndex(x => x.id === el.dataset.id), x = I[a], d = +el.dataset.d; let b = a + d;
        while (I[b] && ((I[b].sec || '') !== (x.sec || '') || hecho(I[b]) !== hecho(x))) b += d; // voisin dans la même section
        if (I[b]) { I[a] = I[b]; I[b] = x; } return I;
      }); ctx.render();
    },
    lsQuita(el, ctx) { conItems(abierta(), I => I.filter(x => x.id !== el.dataset.id)); ui.edit = null; ctx.render(); },
    lsReinicia(el, ctx) { alDia(); conItems(abierta(), I => I.map(x => ({ ...x, done: false, ...(x.est ? { est: 0 } : {}) }))); ctx.render(); },
    lsLimpia(el, ctx) { alDia(); if (confirm('¿quitar todo lo marcado?')) conItems(abierta(), I => I.filter(x => !hecho(x))); ctx.render(); },
    lsBorra(el, ctx) { if (!confirm('¿borrar toda la lista y lo que tiene dentro?')) return; clearTimeout(notaT); notaPend = null; des.borraLista(ui.id); pro.borraLista(ui.id); db.del(ui.id); ir(null, ctx); toast('lista borrada'); },
    async lsCopia() {
      alDia(); const l = abierta(), I = l.items || [];
      const txt = l.tipo === 'nota' ? l.texto || '' : [...new Set(I.map(i => i.sec || ''))].sort((a, b) => !!a - !!b).map(s => (s ? s + '\n' : '') + I.filter(i => (i.sec || '') === s).map(i => `${hecho(i) ? '✓' : '○'} ${i.t}${i.precio ? ` · ${chf0(i.precio)} chf` : ''}${i.link ? ' ' + i.link : ''}`).join('\n')).join('\n\n');
      try { await navigator.clipboard.writeText(l.nombre + '\n\n' + txt); toast('copiado ✿'); } catch { prompt('copia este texto :', txt); }
    },
  },
  forms: {
    ...des.forms, ...pro.forms,
    lsCrea(f, ctx) { const n = f.nombre.value.trim(), t = f.tipo.value; if (!n) return; ir(crear(n, t), ctx); foco(t === 'nota' ? '.ls-txt' : '.ls-add [name=t]'); },
    lsItem(f, ctx) { alDia(); ui.edit = null; ctx.render(); },
    lsAnade(f, ctx) {
      const t = f.t.value.trim(); if (!t) return; alDia(); const l = abierta();
      nuevos(l, [t], { sec: f.sec.value.trim(), ...(f.precio?.value ? { precio: +f.precio.value } : {}) });
      ui.draft = { sec: f.sec.value }; ui.edit = null; ctx.render(); foco('.ls-add [name=t]'); // la section reste pour la ligne suivante
    },
  },
  inputs: {
    ...pro.inputs,
    lsBusca(el) { ui.q = el.value.trim(); document.querySelector('#lsMuro').innerHTML = muro(); },
    lsDraft(el) { ui.draft[el.name] = el.value; },
    lsTexto(el) { crece(); notaPend = { id: el.dataset.id, v: el.value }; clearTimeout(notaT); notaT = setTimeout(guardaNota, 500); },
  },
  files: { ...des.files, ...pro.files },
  changes: { ...des.changes, ...pro.changes, lsNombre(el, ctx) { alDia(); const n = el.value.trim(); if (n) guarda({ ...abierta(), nombre: n }); ctx.render(); } },
  reset() { alDia(); ui.id = null; ui.edit = null; ui.nueva = false; ui.q = ''; ui.draft = {}; des.reset(); pro.reset(); },
};

addEventListener('pagehide', guardaNota);
// coller plusieurs lignes (ex. une liste des notes iphone) = une ligne de liste chacune, sans puces ni cases
document.addEventListener('paste', ev => {
  if (!ev.target.matches?.('.ls-add [name=t]')) return;
  const L = (ev.clipboardData?.getData('text') || '').split(/\r?\n/).map(s => s.replace(/^\s*(?:[-*•◦○●☐☑✓✔]\s*)*(?:\[[ x]?\]\s*)?/i, '').trim()).filter(Boolean), l = abierta();
  if (L.length < 2 || !l) return;
  ev.preventDefault(); alDia(); nuevos(l, L, { sec: ui.draft.sec?.trim() || '' }); toast(`${L.length} líneas añadidas ✿`);
  document.dispatchEvent(new CustomEvent('centrale:render')); foco('.ls-add [name=t]');
});
