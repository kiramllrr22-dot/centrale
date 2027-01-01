// productos (dans listas, espagnol du venezuela) : ma bibliothèque de produits, détourés et rangés sur des étagères.
// kind `producto` { lista, nombre, precio (chf), estante, tal probar|encanta|bien|no, tienda, nota, img (objet détouré, webp / png transparent, 520 px), entera (photo gardée avec son fond),
//   compra { lista, item } (ligne créée dans la liste « compras » ; cochée ou effacée là-bas = plus à acheter), created }
import * as db from '../db.js';
import { esc, uuid, toast } from '../util.js';
import { COLOR, mar, llano, crear } from './listas.js';
import { aLienzo, girar, corta, recorta, ligera, transparente } from '../recorte.js';
import { ocrWords } from '../ocr.js';
import { adivina } from '../nombre.js';

const TAL = { probar: 'por probar', encanta: 'me encanta', bien: 'está bien', no: 'no más' };
const FILTRO = { todos: 'todos', comprar: 'por comprar', probar: 'por probar' };
const ESTANTES = ['cocina', 'desayuno', 'baño', 'limpieza'];
const PALETA = ['mostaza', 'cielo', 'terracota', 'noche', 'salvia', 'lila', 'rosa', 'coral'];
const ui = { lista: null, open: null, filtro: 'todos', alta: null, edit: false, cam: false };
const de = l => db.all('producto').filter(p => p.lista === l).sort((a, b) => a.created.localeCompare(b.created));
const plata = n => (+n || 0).toLocaleString('de-CH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const linea = p => { const l = p.compra && db.get(p.compra.lista); return l ? (l.items || []).find(i => i.id === p.compra.item && !i.done) || null : null; };
const abierto = () => ui.open ? db.get(ui.open) : null;
const cambia = (p, v) => db.put('producto', { ...p, ...v });
const estantes = l => [...new Set(de(l).map(p => p.estante || 'otros'))];
const color = (l, e) => { const c = COLOR[PALETA[Math.max(0, estantes(l).indexOf(e)) % PALETA.length]]; return `style="--f:${c[0]};--m:${c[1]};--a:${c[2]};--tt:${c[3]};--n:.97"`; };

export const cuenta = l => { const L = de(l.id), c = L.filter(linea).length; return L.length ? `${L.length} producto${L.length > 1 ? 's' : ''}${c ? ` · ${c} por comprar` : ''}` : 'todavía vacía'; };
export const texto = l => de(l.id).flatMap(p => [p.nombre, p.estante, p.tienda, p.nota]).join(' ');
export const borraLista = l => de(l).forEach(quita);
function quitaCompra(p) { const l = p.compra && db.get(p.compra.lista); if (l) db.put('lista', { ...l, items: (l.items || []).filter(i => i.id !== p.compra.item) }); }
function quita(p) { if (linea(p)) quitaCompra(p); db.del(p.id); }

/* ---------- les étagères ---------- */
const foto = p => `<img src="${p.img}" alt="" class="${p.entera ? 'entera' : ''}" loading="lazy">`;
const estante = (l, e, L) => `<h2 class="pr-h" ${color(l.id, e)}>${esc(e)}<small>${L.length}</small></h2><div class="pr-est" ${color(l.id, e)}><div class="pr-fila"><span class="pr-ola" aria-hidden="true">${mar(e.length % 7)}</span>${L.map(p => `<button class="pr-p ${p.tal === 'no' ? 'no' : ''}" data-act="prAbre" data-id="${p.id}"><span>${foto(p)}</span><b>${esc(p.nombre)}</b>${linea(p) ? '<em>por comprar</em>' : p.tal === 'no' ? '<small>no más</small>' : ''}</button>`).join('')}</div></div>`;
const botonFoto = (t, c = 'btn primary') => `<label class="${c} pr-sube">${t}<input type="file" accept="image/*" data-change="prFoto" aria-label="${t}"></label>`;
// photo directe : sur téléphone l'appareil photo du système, sur ordi la webcam dans la page
const tactil = () => matchMedia('(pointer: coarse)').matches;
const botonCamara = () => tactil() ? '<label class="btn primary pr-sube">tomar foto<input type="file" accept="image/*" capture="environment" data-change="prFoto" aria-label="tomar foto"></label>' : '<button class="btn primary" data-act="prCamara">tomar foto</button>';
const camara = () => { requestAnimationFrame(enciende); return `<div class="ds-top"><button data-act="prCamNo">‹ mis productos</button></div><h1 class="title">tomar foto</h1><p class="subtitle">muestra el producto entero, con un poco de fondo alrededor</p>
  <div class="pr-cam"><video playsinline muted autoplay aria-label="lo que ve la cámara"></video></div><div class="ds-bts"><button class="btn primary" data-act="prDispara">tomar la foto</button>${botonFoto('elegir imagen', 'btn')}</div>`; };
let flujo = null, vigila = null, pide = null;
function apaga() { clearInterval(vigila); flujo?.getTracks().forEach(t => t.stop()); flujo = null; }
async function enciende() {
  if (!flujo) {
    pide ||= (async () => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }))();
    try { flujo = await pide; } catch (e) {
      if (ui.cam) { ui.cam = false; toast(e.name === 'NotAllowedError' ? 'la cámara está bloqueada : permítela en el navegador, o elige una imagen' : 'no encuentro ninguna cámara : elige una imagen', 6000); render(); }
      return;
    } finally { pide = null; }
    // la caméra s'éteint dès que l'image n'est plus à l'écran (annuler, autre page …)
    clearInterval(vigila); vigila = setInterval(() => { if (!document.querySelector('.pr-cam video')) { ui.cam = false; apaga(); } }, 400);
  }
  const v = document.querySelector('.pr-cam video'); if (!v) { apaga(); return; }
  if (v.srcObject !== flujo) { v.srcObject = flujo; v.play().catch(() => { }); }
}
function biblioteca(l, estilo) {
  const T = de(l.id), L = T.filter(p => ui.filtro === 'comprar' ? linea(p) : ui.filtro === 'probar' ? p.tal === 'probar' : true);
  return `<div class="ds-top"><button data-act="lsCierra">‹ listas</button><span></span><button data-act="lsFija" aria-pressed="${!!l.fija}">${l.fija ? 'fijada ✓' : 'fijar'}</button><button data-act="lsEstilo">estilo</button></div>
    <div class="pr-cab"><div><h1 class="title">${esc(l.nombre)}</h1><p class="subtitle">${cuenta(l)}</p></div><div class="ds-bts">${botonCamara()}${botonFoto('elegir imagen', 'btn')}</div></div>
    ${estilo ? `<div class="card ds-est">${estilo}</div>` : ''}
    ${T.length ? `<div class="ds-orden">${Object.entries(FILTRO).map(([k, t]) => `<button data-act="prFiltro" data-v="${k}" aria-pressed="${ui.filtro === k}">${t}</button>`).join('')}</div>`
      : '<div class="card pr-vacio"><b>tu primera foto</b><p>toma una foto del producto entero, o sube una captura de la tienda. tide lo recorta y busca su nombre, sin enviar tus fotos a nadie.</p></div>'}
    ${estantes(l.id).map(e => [e, L.filter(p => (p.estante || 'otros') === e)]).filter(z => z[1].length).map(([e, G]) => estante(l, e, G)).join('') || (T.length ? '<p class="muted">nada por aquí</p>' : '')}
    <div class="ls-pie ds-pie"><button data-act="lsBorra">borrar la lista</button></div>`;
}

/* ---------- ajouter : cadre, puis fiche ---------- */
// ui.alta = { id (fiche dont on change la photo), c (canvas), url, m (cadre 0–1), paso marco|ficha, trabajo, corte, recortado, img, entera, v (champs), otras, estante, tal }
const m100 = m => `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%`;
const pasoMarco = a => `<div class="ds-top"><button data-act="prCancela">‹ mis productos</button></div><h1 class="title">${a.id ? 'otra foto' : 'nuevo producto'}</h1><p class="subtitle">mueve las esquinas para encuadrar solo el producto</p>
  <div class="pr-lienzo"><img src="${a.url}" alt="tu foto"><div class="pr-marco" style="${m100(a.m)}">${['nw', 'ne', 'sw', 'se'].map(k => `<i data-esq="${k}"></i>`).join('')}</div></div>
  <div class="ds-bts"><button class="btn primary" data-act="prRecorta">recortar</button><button class="btn" data-act="prGira">girar ↻</button>${botonFoto('otra foto', 'btn')}</div>
  <p class="muted">funciona mejor con el producto entero y un poco de fondo alrededor.</p>`;
const estiloAlta = () => `style="--f:${COLOR.mostaza[0]};--m:${COLOR.mostaza[1]};--n:.97"`;
const vista3 = a => a.trabajo ? '<p>recortando …<small>la primera vez tarda un poco más</small></p>' : a.img ? `<img src="${a.img}" alt="" class="${a.entera ? 'entera' : ''}">` : '';
const fichas = a => { const puestas = llano(a.v.nombre).split(/\s+/); return a.leyendo ? '<p class="muted">leyendo el nombre …</p>' : a.palabras.length ? `<p>palabras leídas : toca para poner o quitar</p><div class="pr-ch">${a.palabras.map(w => `<button type="button" data-act="prPalabra" data-w="${esc(w)}" aria-pressed="${puestas.includes(llano(w))}">${esc(w)}</button>`).join('')}</div>` : a.id || a.edit ? '' : '<p class="muted">no pude leer el nombre : escríbelo tú.</p>'; };
function campos(l, a) {
  const E = [...new Set([...estantes(l), ...ESTANTES])];
  return `<label>nombre<input type="text" name="nombre" data-input="prDraft" value="${esc(a.v.nombre)}" autocomplete="off" required></label><div id="prFichas">${fichas(a)}</div>
    <label>precio (chf)<input type="number" name="precio" data-input="prDraft" min="0" step="any" inputmode="decimal" value="${esc(a.v.precio)}"></label>
    <label>estante<input type="text" name="estante" data-input="prDraft" list="prEst" value="${esc(a.v.estante)}" placeholder="cocina, baño, lo que quieras" autocomplete="off"></label><div class="pr-ch">${E.slice(0, 8).map(e => `<button type="button" data-act="prEstante" data-e="${esc(e)}" aria-pressed="${llano(a.v.estante) === llano(e)}">${esc(e)}</button>`).join('')}</div>`;
}
const pasoFicha = (l, a) => `<div class="ds-top"><button data-act="prMarco">‹ encuadrar</button></div><h1 class="title">${a.id ? 'otra foto' : 'nuevo producto'}</h1>
  <form class="card pr-form" data-form="prGuarda"><div><div class="pr-previa" ${estiloAlta()}><span class="pr-ola" aria-hidden="true">${mar(1)}</span><div id="prVista">${vista3(a)}</div></div><div id="prCambio" class="pr-cambio">${cambio(a)}</div></div>
  <div class="ds-campos">${a.id ? '' : campos(l, a)}${a.id ? '' : `<div class="pr-ch" role="group" aria-label="¿qué tal?">${['encanta', 'probar', 'bien'].map(k => `<button type="button" data-act="prTalAlta" data-v="${k}" aria-pressed="${a.v.tal === k}">${TAL[k]}</button>`).join('')}</div>`}</div>
  <div class="dlg-actions"><button type="button" class="btn" data-act="prCancela">cancelar</button><button class="btn primary">guardar</button></div></form>`;
const cambio = a => a.trabajo ? '' : a.recortado ? `<button type="button" data-act="prEntera">${a.entera ? 'usar el recorte' : 'dejar la foto entera'}</button>` : '<p>no encontré bien el producto : dejé la foto entera. prueba a encuadrarlo de nuevo.</p>';
const pinta = (s, h) => { const e = document.querySelector(s); if (e) e.innerHTML = h; };

/* ---------- un produit ouvert ---------- */
function detalle(l, p) {
  const c = linea(p), e = p.estante || 'otros';
  if (ui.edit) return `<div class="ds-top"><button data-act="prNoEdita">‹ volver</button></div><form class="card pr-form solo" data-form="prEditado"><div class="ds-campos">${campos(l.id, ui.edit)}</div><div class="dlg-actions"><button type="button" class="btn" data-act="prNoEdita">cancelar</button><button class="btn primary">guardar</button></div></form>`;
  return `<div class="ds-det"><div class="pr-gran" ${color(l.id, e)}><span class="pr-ola" aria-hidden="true">${mar(2)}</span>${foto(p)}<button data-act="prCierra">‹ mis productos</button></div>
    <div class="ds-info"><h1>${esc(p.nombre)}</h1><p class="ds-nota">${esc(e)}${p.precio ? ` · <span class="num">${plata(p.precio)} chf</span>` : ''}</p>
    <div class="pr-ch" role="group" aria-label="¿qué tal?">${Object.entries(TAL).map(([k, t]) => `<button data-act="prTal" data-v="${k}" aria-pressed="${(p.tal || 'encanta') === k}">${t}</button>`).join('')}</div>
    <div class="ds-campos"><label>dónde lo compro<input type="text" data-change="prCampo" name="tienda" value="${esc(p.tienda)}" placeholder="la tienda, el mercado …" autocomplete="off"></label><label>nota<input type="text" data-change="prCampo" name="nota" value="${esc(p.nota)}" placeholder="tamaño, color, para qué …" autocomplete="off"></label></div>
    <div class="card ds-al"><b>${c ? 'por comprar ✓' : '¿toca comprarlo?'}</b><p>${c ? `está en tu lista « ${esc(db.get(p.compra.lista).nombre)} ». al marcarlo allá, vuelve a su estante.` : 'tide lo pone en tu lista « compras ».'}</p><button class="btn ${c ? '' : 'primary'}" data-act="prCompra">${c ? 'quitar de la lista' : 'poner por comprar'}</button></div>
    <div class="ls-pie ds-pie"><button data-act="prEdita">editar</button><label class="pr-sube">cambiar la foto<input type="file" accept="image/*" data-change="prFoto" aria-label="cambiar la foto"></label><button data-act="prBorra">borrar</button></div></div></div>`;
}

/* ---------- le travail : détourer et lire ---------- */
const MARCO = { x: .03, y: .03, w: .94, h: .94 };
const arriba = ctx => { ctx.render(); window.scrollTo(0, 0); };
const render = () => { document.dispatchEvent(new CustomEvent('centrale:render')); window.scrollTo(0, 0); };
async function entra(file) {
  const lista = ui.lista; let c; try { c = await aLienzo(file); } catch { toast('no puedo leer esta foto : prueba con una captura de pantalla'); return; }
  if (ui.lista !== lista) return;
  ui.cam = false; apaga(); const antes = ui.alta; // « otra foto » garde les champs déjà remplis
  ui.alta = { id: antes ? antes.id : ui.open, c, url: c.toDataURL('image/jpeg', .85), m: transparente(c) ? { x: 0, y: 0, w: 1, h: 1 } : { ...MARCO }, paso: 'marco', palabras: [], v: antes?.v || { nombre: '', precio: '', estante: '', tal: 'encanta' }, tocado: antes?.tocado || {} }; ui.edit = false; render();
}
const sigue = a => ui.alta === a && a.paso === 'ficha';
async function trabaja(a) {
  const turno = a.turno = (a.turno || 0) + 1, vivo = () => a.turno === turno, trozo = corta(a.c, a.m), m = { ...a.m };
  a.trabajo = true; a.recortado = null; a.leyendo = !a.id; a.palabras = []; render();
  await new Promise(r => setTimeout(r, 60)); // laisse l'écran s'afficher avant le gros calcul
  const t0 = a.c; let fallo = false;
  let corte = null; try { corte = await recorta(trozo); } catch (e) { fallo = true; console.warn('recorte', e); }
  if (!vivo()) return;
  a.entera = !corte; a.recortado = corte && ligera(corte, true); a.completa = ligera(trozo, false); a.img = a.recortado || a.completa; a.trabajo = false;
  if (fallo) toast('el recorte no cargó : revisa la conexión e inténtalo otra vez');
  if (sigue(a)) { pinta('#prVista', vista3(a)); pinta('#prCambio', cambio(a)); }
  if (a.id) return;
  let r = null; try {
    const k = Math.min(2, 1500 / Math.max(t0.width, t0.height)), g = document.createElement('canvas'); g.width = Math.round(t0.width * k); g.height = Math.round(t0.height * k);
    const x = g.getContext('2d'); x.fillStyle = 'white'; x.fillRect(0, 0, g.width, g.height); x.drawImage(t0, 0, 0, g.width, g.height);
    r = adivina(await ocrWords(g), m, g.width, g.height);
  } catch (e) { console.warn('lectura', e); }
  if (!vivo()) return;
  a.leyendo = false;
  if (r) {
    a.palabras = [...new Set([...r.nombre, ...r.otras])];
    // jamais par-dessus ce que kira a déjà écrit
    if (!a.tocado.nombre) a.v.nombre = r.nombre.join(' '); if (!a.tocado.precio && r.precio) a.v.precio = r.precio;
  }
  if (sigue(a)) { const f = document.querySelector('[data-form=prGuarda]'); if (f?.nombre) { f.nombre.value = a.v.nombre; f.precio.value = a.v.precio; } pinta('#prFichas', fichas(a)); }
}
const borrador = () => ui.edit || ui.alta;

export const vista = (l, estilo) => { const a = ui.alta, p = abierto(); return ui.cam ? camara() : a ? (a.paso === 'marco' ? pasoMarco(a) : pasoFicha(l.id, a)) : p ? detalle(l, p) : biblioteca(l, estilo); };
export const reset = () => { if (ui.alta) ui.alta.turno = -1; ui.open = null; ui.alta = null; ui.edit = false; ui.cam = false; apaga(); ui.filtro = 'todos'; ui.lista = null; };
export const enLista = id => { ui.lista = id; };
const pon = (k, v) => { const b = borrador(); b.v[k] = v; (b.tocado ||= {})[k] = true; const i = document.querySelector(`.pr-form [name=${k}]`); if (i) i.value = v; };
const marca = (el, si) => el.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', si(b)));
export const actions = {
  prAbre(el, ctx) { ui.open = el.dataset.id; ui.edit = false; arriba(ctx); },
  prCierra(el, ctx) { ui.open = null; ui.edit = false; arriba(ctx); },
  prFiltro(el, ctx) { ui.filtro = el.dataset.v; ctx.render(); },
  prCancela(el, ctx) { if (ui.alta) ui.alta.turno = -1; ui.alta = null; arriba(ctx); },
  prCamara(el, ctx) { ui.cam = true; arriba(ctx); },
  prCamNo(el, ctx) { ui.cam = false; apaga(); arriba(ctx); },
  prDispara() {
    const v = document.querySelector('.pr-cam video'); if (!v?.videoWidth) { toast('un segundo, la cámara se está encendiendo'); return; }
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob(b => { if (b && ui.cam) entra(b); }, 'image/jpeg', .92);
  },
  prGira(el, ctx) { const a = ui.alta; a.c = girar(a.c); a.url = a.c.toDataURL('image/jpeg', .85); const { x, y, w, h } = a.m; a.m = { x: 1 - y - h, y: x, w: h, h: w }; ctx.render(); },
  prRecorta() { const a = ui.alta; a.paso = 'ficha'; window.scrollTo(0, 0); trabaja(a); },
  prMarco(el, ctx) { const a = ui.alta; a.turno = (a.turno || 0) + 1; a.trabajo = a.leyendo = false; a.paso = 'marco'; arriba(ctx); },
  prEntera() { const a = ui.alta; a.entera = !a.entera; a.img = a.entera ? a.completa : a.recortado; pinta('#prVista', vista3(a)); pinta('#prCambio', cambio(a)); },
  prPalabra(el) {
    const a = borrador(), W = a.v.nombre.split(/\s+/).filter(Boolean), k = llano(el.dataset.w), ya = W.some(w => llano(w) === k);
    pon('nombre', (ya ? W.filter(w => llano(w) !== k) : [...W, el.dataset.w]).join(' ')); el.setAttribute('aria-pressed', !ya);
  },
  prEstante(el) { pon('estante', el.dataset.e); marca(el, b => b === el); },
  prTalAlta(el) { ui.alta.v.tal = el.dataset.v; marca(el, b => b === el); },
  prTal(el, ctx) { cambia(abierto(), { tal: el.dataset.v }); ctx.render(); },
  prEdita(el, ctx) { const p = abierto(); ui.edit = { edit: true, palabras: [], v: { nombre: p.nombre, precio: p.precio ?? '', estante: p.estante || '' } }; arriba(ctx); },
  prNoEdita(el, ctx) { ui.edit = false; arriba(ctx); },
  prBorra(el, ctx) { const p = abierto(); if (!confirm(`¿borrar « ${p.nombre} »?`)) return; quita(p); ui.open = null; toast('producto borrado'); arriba(ctx); },
  prCompra(el, ctx) {
    const p = abierto(); if (linea(p)) { quitaCompra(p); cambia(p, { compra: null }); toast('quitado de la lista'); ctx.render(); return; }
    const C = db.all('lista').filter(l => l.tipo === 'lista').find(l => llano(l.nombre).trim() === 'compras') || db.get(crear('compras', 'lista')), item = uuid();
    db.put('lista', { ...C, tocada: new Date().toISOString(), items: [...(C.items || []).filter(i => i.id !== p.compra?.item), { id: item, t: p.nombre, sec: p.tienda || '', precio: p.precio || null, done: false }] });
    cambia(p, { compra: { lista: C.id, item } }); toast('puesto en « compras » ✿'); ctx.render();
  },
};
const valores = v => ({ nombre: v.nombre.trim(), precio: v.precio === '' || v.precio == null ? null : +v.precio, estante: v.estante.trim().toLocaleLowerCase('es') || 'otros' });
export const forms = {
  prGuarda(f, ctx) {
    const a = ui.alta; if (a.trabajo) { toast('un segundo, estoy recortando'); return; }
    if (a.id) { const p = db.get(a.id); if (p) cambia(p, { img: a.img, entera: a.entera }); toast('foto cambiada ✿'); }
    else { const v = valores(a.v); if (!v.nombre) return; db.put('producto', { ...v, lista: ui.lista, tal: a.v.tal, tienda: '', nota: '', img: a.img, entera: a.entera, compra: null, created: new Date().toISOString() }); toast('en su estante ✿'); ui.filtro = 'todos'; }
    a.turno = -1; ui.alta = null; arriba(ctx);
  },
  prEditado(f, ctx) { const v = valores(ui.edit.v); if (!v.nombre) return; cambia(abierto(), v); ui.edit = false; toast('guardado'); arriba(ctx); },
};
export const inputs = { prDraft(el) { const b = borrador(); if (!b) return; b.v[el.name] = el.value; (b.tocado ||= {})[el.name] = true; if (el.name === 'nombre') pinta('#prFichas', fichas(b)); } };
export const changes = { prCampo(el) { cambia(abierto(), { [el.name]: el.value.trim() }); toast('guardado'); } };
export const files = { prFoto: f => entra(f) };

// le cadre : tirer un coin, ou déplacer le tout
document.addEventListener('pointerdown', ev => {
  const caja = ev.target.closest?.('.pr-marco'), a = ui.alta; if (!caja || !a) return;
  ev.preventDefault(); const esq = ev.target.dataset.esq, R = caja.parentElement.getBoundingClientRect(), o = { ...a.m }, x0 = ev.clientX, y0 = ev.clientY, min = .12, lim = (v, p, q) => Math.max(p, Math.min(q, v));
  const mueve = e => {
    if (e.pointerId !== ev.pointerId) return;
    const dx = (e.clientX - x0) / R.width, dy = (e.clientY - y0) / R.height, m = a.m;
    if (!esq) { m.x = lim(o.x + dx, 0, 1 - o.w); m.y = lim(o.y + dy, 0, 1 - o.h); } else {
      if (esq[1] === 'w') { m.x = lim(o.x + dx, 0, o.x + o.w - min); m.w = o.x + o.w - m.x; } else m.w = lim(o.w + dx, min, 1 - o.x);
      if (esq[0] === 'n') { m.y = lim(o.y + dy, 0, o.y + o.h - min); m.h = o.y + o.h - m.y; } else m.h = lim(o.h + dy, min, 1 - o.y);
    }
    caja.style.cssText = m100(m);
  };
  const fin = e => { if (e.pointerId !== ev.pointerId) return; removeEventListener('pointermove', mueve); removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin); };
  addEventListener('pointermove', mueve); addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
});
// coller une capture, ou un objet déjà détouré par l'iphone (« copier le sujet »)
document.addEventListener('paste', ev => {
  if (!ui.lista || !document.querySelector('.pr-sube')) return;
  const it = [...(ev.clipboardData?.items || [])].find(x => x.type.startsWith('image/')); if (!it) return;
  ev.preventDefault(); entra(it.getAsFile());
});
