// listas (personal, espagnol du venezuela) : listes et notes stylées, une carte pastel avec un grand dessin par liste.
// kind `lista` { nombre, tipo lista|regalos|nota, color, dibujo, papel, fija, items:[{ id, t, sec (section ou personne), done | est 0|1|2, precio, link }], texto (nota), created, tocada }
import * as db from '../db.js';
import { esc, uuid, toast } from '../util.js';

const COLOR = { rosa: '#E3A0BC', lila: '#B7A3DE', azul: '#9DB8E6', salvia: '#A3CDAF', mantequilla: '#EBCB7C', durazno: '#EFB08F', coral: '#E39A9E', cielo: '#9CCFD6' };
const TIPO = { lista: ['para marcar', 'lista'], regalos: ['ideas de regalo', 'regalo'], nota: ['nota libre', 'nota'] };
const EST = ['idea', 'comprado', 'envuelto'], PAPEL = ['liso', 'rayas', 'cuadros', 'puntos'];

// dessins 100 × 100 : t = trait foncé, w = blanc, v = couleur de la liste
const T = 'class="t"', W = 'class="w"', V = 'class="v"', L = 'class="l"';
const DIBUJO = {
  lista: `<rect x="20" y="16" width="60" height="76" rx="7" ${W}/><rect x="36" y="8" width="28" height="15" rx="5" ${T}/><circle cx="33" cy="39" r="5" ${T}/><circle cx="33" cy="57" r="5" ${T}/><circle cx="33" cy="75" r="4.5" ${W}/><path d="M45 39h24M45 57h18M45 75h22" ${L}/>`,
  regalo: `<path d="M50 32C30 30 24 12 34 9c10-2 15 12 16 23 1-11 6-25 16-23 10 3 4 21-16 23Z" ${W}/><rect x="17" y="46" width="66" height="44" rx="4" ${W}/><rect x="11" y="32" width="78" height="17" rx="4" ${V}/><path d="M43 33h14v57H43z" ${T}/>`,
  cesta: `<path d="m27 46 14-30M73 46 59 16" ${L}/><path d="M34 44q-4-18 8-18 9 0 8 18ZM54 44q0-14 10-14t8 14Z" ${V}/><path d="M13 44h74l-9 41q-1 5-6 5H28q-5 0-6-5Z" ${W}/><path d="M36 57v20M50 57v20M64 57v20" ${L}/>`,
  maleta: `<path d="M37 28V14q0-5 5-5h16q5 0 5 5v14" ${L}/><rect x="15" y="27" width="70" height="58" rx="10" ${W}/><path d="M29 28h9v56h-9zM62 28h9v56h-9z" class="v0"/><circle cx="50" cy="55" r="8" ${T}/><path d="M28 91h6M66 91h6" ${L}/>`,
  libro: `<g transform="rotate(-5 50 78)"><rect x="17" y="69" width="66" height="18" rx="3" ${W}/><path d="M28 69v18" ${L}/></g><rect x="22" y="48" width="60" height="18" rx="3" ${T}/><rect x="28" y="28" width="50" height="18" rx="3" ${V}/><path d="M40 29v16" ${L}/><path d="M49 27c-9-1-8-13 1-12-1-7 9-9 11-2 9-2 10 10 2 14Z" ${W}/>`,
  peli: `<path d="M15 40h70v44q0 5-5 5H20q-5 0-5-5Z" ${W}/><g transform="rotate(-9 15 40)"><rect x="15" y="22" width="70" height="17" rx="3" ${T}/><path d="m28 23-7 15h11l7-15ZM50 23l-7 15h11l7-15ZM72 23l-7 15h11l7-15Z" class="w0"/></g><path d="M43 53v23l20-11.500Z" ${V}/>`,
  taza: `<path d="M72 46h9q9 0 9 11t-13 14h-7" ${L}/><path d="M18 40h56v26q0 20-20 20H38q-20 0-20-20Z" ${W}/><path d="M20 52h52v11H20z" class="v0"/><path d="M34 30q-6-6 0-12t0-12M52 30q-6-6 0-12t0-12M12 92h68" ${L}/>`,
  torta: `<path d="M50 34V20" ${L}/><path d="M50 18q-7-6 0-14 7 8 0 14Z" ${V}/><path d="M27 60V40q0-6 6-6h34q6 0 6 6v20" ${W}/><path d="M27 42q8 10 15 0 8 10 16 0 7 10 15 0" ${L}/><rect x="15" y="58" width="70" height="28" rx="6" ${V}/><path d="M16 66q8 10 17 0 9 10 17 0 8 10 17 0 9 10 17 0M9 91h82" ${L}/>`,
  corazon: `<path d="M50 86C10 60 8 36 20 24q16-14 30 6 14-20 30-6c12 12 10 36-30 62Z" ${V}/><path d="M23 45q-1-10 8-14" class="l w1"/>`,
  flor: `<path d="M50 52v42M50 78q-22 2-25-16 20-2 25 16ZM50 86q20 0 25-15-19-1-25 15Z" ${W}/><circle cx="50" cy="18" r="12" ${V}/><circle cx="67" cy="30" r="12" ${V}/><circle cx="61" cy="50" r="12" ${V}/><circle cx="39" cy="50" r="12" ${V}/><circle cx="33" cy="30" r="12" ${V}/><circle cx="50" cy="36" r="10" ${T}/>`,
  planta: `<path d="M50 60V28" ${L}/><path d="M50 44Q26 46 20 22q26-2 30 22ZM50 34q0-24 26-26 2 24-26 26Z" ${V}/><path d="M50 58q4-18 26-18-2 18-26 18Z" ${W}/><path d="M28 66h44l-6 24q-1 3-4 3H38q-3 0-4-3Z" ${W}/><rect x="23" y="57" width="54" height="12" rx="4" ${T}/>`,
  gato: `<path d="M22 46V14l18 14h20l18-14v32q6 40-28 42-34-2-28-42Z" ${W}/><path d="M28 24v12l9-6ZM72 24v12l-9-6Z" class="v0"/><circle cx="37" cy="52" r="4" ${T}/><circle cx="63" cy="52" r="4" ${T}/><path d="M46 60h8l-4 5Z" ${V}/><path d="M50 65q-3 8-10 5M50 65q3 8 10 5M26 62 8 58M26 69 9 73M74 62l18-4M74 69l17 4" ${L}/>`,
  sol: `<path d="M50 6v11M50 83v11M6 50h11M83 50h11M19 19l8 8M73 73l8 8M81 19l-8 8M27 73l-8 8" ${L}/><circle cx="50" cy="50" r="24" ${V}/><path d="M42 53q8 9 16 0M42 44v2M58 44v2" ${L}/>`,
  musica: `<path d="M34 74V22l46-10v52" ${L}/><path d="M34 22 80 12v14L34 36Z" ${T}/><ellipse cx="24" cy="76" rx="13" ry="10" ${V}/><ellipse cx="70" cy="66" rx="13" ry="10" ${V}/>`,
  estrella: `<path d="m50 9 12 26 28 4-20 20 5 28-25-14-25 14 5-28L10 39l28-4Z" ${W}/><path d="M41 50q9 9 18 0M40 41v2M60 41v2" ${L}/>`,
  nota: `<path d="M20 12h60v56L60 90H20Z" ${W}/><path d="M80 68H64q-4 0-4 4v18Z" ${V}/><path d="M32 31h36M32 46h36M32 61h18" ${L}/>`,
};
// dessin deviné d'après le nom (modifiable ensuite)
const PISTAS = [['regalo', /regalo|navidad/], ['torta', /cumple|torta|receta|postre|fiesta/], ['cesta', /compra|mercado|super|comida/], ['maleta', /viaje|maleta|vacacion|visitar|lugares/], ['libro', /libro|leer/],
  ['peli', /peli|serie|ver\b/], ['musica', /musica|cancion|concierto|disco/], ['planta', /planta|jardin|balcon/], ['gato', /gato|mascota|perro/], ['taza', /cafe|restaurante|desayuno/], ['sol', /verano|playa|domingo/], ['corazon', /amor|feliz|gracias|deseo/]];

const ui = { id: null, q: '', estilo: false, edit: null, nueva: false, draft: {} };
const llano = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const chf0 = n => Math.round(+n || 0).toLocaleString('de-CH');
const listas = () => db.all('lista').sort((a, b) => (b.tocada || '').localeCompare(a.tocada || ''));
const abierta = () => ui.id ? db.get(ui.id) : null;
const hecho = i => !!(i.est || i.done);
const suma = I => I.reduce((a, i) => a + (+i.precio || 0), 0);
const est = l => `style="--c:${COLOR[l.color] || COLOR.rosa}"`;
const dibujo = k => `<svg class="ls-dib" viewBox="0 0 100 100" aria-hidden="true">${DIBUJO[k] || DIBUJO.estrella}</svg>`;
const papel = l => PAPEL.includes(l.papel) ? l.papel : 'liso';
const guarda = l => db.put('lista', { ...l, tocada: new Date().toISOString() });
const conItems = (l, f) => guarda({ ...l, items: f([...(l.items || [])]) });
const cuenta = l => {
  const I = l.items || [], k = I.filter(hecho).length;
  if (l.tipo === 'nota') return 'nota';
  if (!I.length) return 'todavía vacía';
  if (l.tipo !== 'regalos') return k === I.length ? '¡todo listo! ✿' : `${k} de ${I.length}`;
  const p = new Set(I.map(i => i.sec).filter(Boolean)).size;
  return `${p ? `${p} persona${p > 1 ? 's' : ''} · ` : ''}${k} de ${I.length} listos`;
};

/* ---------- le mur de cartes ---------- */
function anillo(l) {
  const n = (l.items || []).length, k = (l.items || []).filter(hecho).length, c = 2 * Math.PI * 17;
  if (l.tipo === 'nota' || !n) return '';
  return `<svg class="ls-ani" viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="20.5" class="f"/>${k ? `<circle cx="21" cy="21" r="17" class="p" stroke-dasharray="${c * k / n} ${c}" transform="rotate(-90 21 21)"/>` : ''}<text x="21" y="26" text-anchor="middle">${n - k || '✓'}</text></svg>`;
}
const tarjeta = l => `<button class="ls-c ls-k ${l.fija ? 'fija' : ''}" ${est(l)} data-act="lsAbre" data-id="${l.id}"><b>${esc(l.nombre)}</b><small>${cuenta(l)}</small>${dibujo(l.dibujo)}${anillo(l)}</button>`;
function muro() {
  const q = llano(ui.q), R = listas().filter(l => !q || llano([l.nombre, l.texto, ...(l.items || []).flatMap(i => [i.t, i.sec])].join(' ')).includes(q));
  const F = R.filter(l => l.fija), O = R.filter(l => !l.fija);
  if (q && !R.length) return '<p class="muted">nada con esas palabras</p>';
  return `${F.length ? `<h2 class="ls-h">fijadas</h2><div class="ls-muro">${F.map(tarjeta).join('')}</div>` : ''}
    ${F.length && O.length ? '<h2 class="ls-h">todas</h2>' : ''}<div class="ls-muro" style="margin-top:14px">${O.map(tarjeta).join('')}${q ? '' : '<button class="ls-c ls-mas" data-act="lsNueva"><span aria-hidden="true">+</span>nueva lista</button>'}</div>`;
}
const formNueva = () => `<form class="card ls-nueva" data-form="lsCrea"><label>¿cómo se llama?<input type="text" name="nombre" placeholder="libros por leer, maleta, deseos …" autocomplete="off" required></label>
    <div class="ls-tipos">${Object.entries(TIPO).map(([k, [t, d]], n) => `<label class="ls-k" style="--c:${Object.values(COLOR)[[4, 0, 5][n]]}"><input type="radio" name="tipo" value="${k}" ${n ? '' : 'checked'}>${dibujo(d)}<span>${t}</span></label>`).join('')}</div>
    <div class="dlg-actions"><button type="button" class="btn" data-act="lsNoNueva">cancelar</button><button class="btn primary">crear</button></div></form>`;
function mural() {
  const n = listas().length;
  return `<h1 class="title">listas</h1><p class="subtitle">todo lo que no quieres olvidar</p>
    ${ui.nueva ? formNueva() : ''}
    ${n ? `<input type="search" class="ls-q" data-input="lsBusca" value="${esc(ui.q)}" placeholder="buscar en todas mis listas" aria-label="buscar en todas mis listas">` : `<p>empieza con una de estas, o crea la tuya :</p><div class="filters">${[['cosas por hacer', 'lista'], ['ideas de regalo', 'regalos'], ['compras', 'lista'], ['libros por leer', 'lista']].map(([t, k]) => `<button data-act="lsInicio" data-t="${t}" data-k="${k}">+ ${t}</button>`).join('')}</div>`}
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
    <p>color</p><div class="ls-cols">${Object.entries(COLOR).map(([k, c]) => `<button class="ls-k ${l.color === k ? 'on' : ''}" style="--c:${c}" data-act="lsSet" data-k="color" data-v="${k}" aria-label="${k}" aria-pressed="${l.color === k}"></button>`).join('')}</div>
    <p>dibujo</p><div class="ls-dibs">${Object.keys(DIBUJO).map(k => `<button class="${l.dibujo === k ? 'on' : ''}" data-act="lsSet" data-k="dibujo" data-v="${k}" aria-label="${k}" aria-pressed="${l.dibujo === k}">${dibujo(k)}</button>`).join('')}</div>
    <p>papel</p><div class="ls-paps">${PAPEL.map(k => `<button class="ls-p-${k} ${papel(l) === k ? 'on' : ''}" data-act="lsSet" data-k="papel" data-v="${k}" aria-pressed="${papel(l) === k}"><span>${k}</span></button>`).join('')}</div></div>`;
function hoja(l) {
  if (l.tipo === 'nota') return `<textarea class="ls-txt" data-input="lsTexto" data-id="${l.id}" rows="8" placeholder="escribe aquí …" aria-label="nota">${esc(l.texto)}</textarea>`;
  const I = l.items || [], r = l.tipo === 'regalos', S = [...new Set(I.map(i => i.sec || ''))].sort((a, b) => !!a - !!b), d = ui.draft;
  return `${S.map(s => { const G = I.filter(i => (i.sec || '') === s), tot = suma(G); return `${s ? `<h3 class="ls-sec">${esc(s)}${tot ? `<small class="num">${chf0(tot)} chf</small>` : ''}</h3>` : ''}${[...G.filter(i => !hecho(i)), ...G.filter(hecho)].map(i => fila(l, i)).join('')}`; }).join('')}
    <form class="ls-add" data-form="lsAnade"><div><input type="text" name="t" data-input="lsDraft" value="${esc(d.t)}" placeholder="${r ? 'una idea de regalo …' : 'añadir algo …'}" aria-label="añadir" autocomplete="off" enterkeyhint="done"><button aria-label="añadir">+</button></div>
      <div class="ls-campos"><input type="text" name="sec" data-input="lsDraft" list="lsSecs" value="${esc(d.sec)}" placeholder="${r ? 'para quién' : 'sección (si quieres)'}" aria-label="${r ? 'para quién' : 'sección'}" autocomplete="off">${r ? `<input type="number" name="precio" data-input="lsDraft" min="0" step="any" value="${esc(d.precio)}" placeholder="chf" aria-label="precio en chf">` : ''}</div>
      <datalist id="lsSecs">${S.filter(Boolean).map(s => `<option value="${esc(s)}">`).join('')}</datalist></form>`;
}
function abiertaHtml(l) {
  const I = l.items || [], tot = suma(I), n = I.filter(hecho).length;
  requestAnimationFrame(crece);
  return `<div class="ls-lista ls-k" ${est(l)}><div class="ls-cab"><div class="ls-ac"><button data-act="lsCierra">‹ listas</button><span></span><button data-act="lsFija" aria-pressed="${!!l.fija}">${l.fija ? 'fijada ✓' : 'fijar'}</button><button data-act="lsEstilo" aria-expanded="${ui.estilo}">estilo</button></div>
      <h1>${esc(l.nombre)}</h1><p>${cuenta(l)}${tot ? ` · ${chf0(tot)} chf` : ''}</p>${dibujo(l.dibujo)}</div>
    ${ui.estilo ? estilo(l) : ''}
    <div class="ls-hoja ls-p-${papel(l)}">${hoja(l)}</div>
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
function crear(nombre, tipo) {
  const n = llano(nombre), k = PISTAS.find(p => p[1].test(n))?.[0], cs = Object.keys(COLOR);
  const usos = cs.map(c => listas().filter(l => l.color === c).length); // la couleur la moins utilisée
  return guarda({ nombre, tipo, color: cs[usos.indexOf(Math.min(...usos))], dibujo: k || { regalos: 'regalo', nota: 'nota' }[tipo] || 'lista', papel: 'puntos', fija: false, items: [], texto: '', created: new Date().toISOString() });
}
const nuevos = (l, textos, x) => conItems(l, I => [...I, ...textos.map(t => ({ id: uuid(), t, ...x }))]);
function fiesta(el) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect(), cs = Object.values(COLOR);
  for (let i = 0; i < 9; i++) {
    const p = document.createElement('i'), a = i / 9 * 6.283; p.className = 'ls-pt';
    p.style.cssText = `left:${r.x + r.width / 2 - 3}px;top:${r.y + r.height / 2 - 3}px;background:${cs[i % 8]};--x:${Math.cos(a) * 38}px;--y:${Math.sin(a) * 38}px`;
    document.body.append(p); setTimeout(() => p.remove(), 650);
  }
}
const ir = (id, ctx) => { ui.id = id; ui.estilo = false; ui.edit = null; ui.nueva = false; ui.draft = {}; ctx.render(); window.scrollTo(0, 0); };
const foco = s => document.querySelector(s)?.focus();

export default {
  render: () => { const l = abierta(); return l ? abiertaHtml(l) : mural(); },
  actions: {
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
      if (si) { el.classList.add('pop'); fiesta(el); }
      // la ligne descend seulement après l'animation, et jamais pendant une saisie
      setTimeout(() => { if (ui.id === l.id && !ui.edit && document.querySelector('.ls-lista') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) ctx.render(); }, 650);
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
    lsBorra(el, ctx) { if (!confirm('¿borrar toda la lista?')) return; clearTimeout(notaT); notaPend = null; db.del(ui.id); ir(null, ctx); toast('lista borrada'); },
    async lsCopia() {
      alDia(); const l = abierta(), I = l.items || [];
      const txt = l.tipo === 'nota' ? l.texto || '' : [...new Set(I.map(i => i.sec || ''))].sort((a, b) => !!a - !!b).map(s => (s ? s + '\n' : '') + I.filter(i => (i.sec || '') === s).map(i => `${hecho(i) ? '✓' : '○'} ${i.t}${i.precio ? ` · ${chf0(i.precio)} chf` : ''}${i.link ? ' ' + i.link : ''}`).join('\n')).join('\n\n');
      try { await navigator.clipboard.writeText(l.nombre + '\n\n' + txt); toast('copiado ✿'); } catch { prompt('copia este texto :', txt); }
    },
  },
  forms: {
    lsCrea(f, ctx) { const n = f.nombre.value.trim(), t = f.tipo.value; if (!n) return; ir(crear(n, t), ctx); foco(t === 'nota' ? '.ls-txt' : '.ls-add [name=t]'); },
    lsItem(f, ctx) { alDia(); ui.edit = null; ctx.render(); },
    lsAnade(f, ctx) {
      const t = f.t.value.trim(); if (!t) return; alDia(); const l = abierta();
      nuevos(l, [t], { sec: f.sec.value.trim(), ...(f.precio?.value ? { precio: +f.precio.value } : {}) });
      ui.draft = { sec: f.sec.value }; ui.edit = null; ctx.render(); foco('.ls-add [name=t]'); // la section reste pour la ligne suivante
    },
  },
  inputs: {
    lsBusca(el) { ui.q = el.value.trim(); document.querySelector('#lsMuro').innerHTML = muro(); },
    lsDraft(el) { ui.draft[el.name] = el.value; },
    lsTexto(el) { crece(); notaPend = { id: el.dataset.id, v: el.value }; clearTimeout(notaT); notaT = setTimeout(guardaNota, 500); },
  },
  changes: { lsNombre(el, ctx) { alDia(); const n = el.value.trim(); if (n) guarda({ ...abierta(), nombre: n }); ctx.render(); } },
  reset() { alDia(); ui.id = null; ui.edit = null; ui.nueva = false; ui.q = ''; ui.draft = {}; },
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
