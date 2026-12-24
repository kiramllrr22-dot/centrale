// deseos (dans listas, espagnol du venezuela) : ma wishlist en images. une liste de type « deseos » regroupe des envies.
// kind `deseo` { lista, nombre, precio (chf), link, nota, img (jpeg 800 px), amor 1|2|3, color, forma (affiche si pas de photo),
//   hucha (alcancía de presupuesto, créée seulement sur demande), visto (dernier « sí, todavía »), tengo (date d'achat), created }
import * as db from '../db.js';
import { esc, todayIso, daysTo, toast } from '../util.js';
import { COLOR, FORMA, mar, menos } from './listas.js';
import { shrinkImg } from './ideas.js';
import { crearHucha, depositar, saldoHucha } from './presupuesto.js';

const ORDEN = { amor: 'lo que más quiero', precio: 'precio', casi: 'casi lista' };
const ui = { open: null, form: null, img: undefined, amor: 2, orden: 'amor', otro: false, lista: null, comp: null, fuera: new Set(), foto: null };
export const deseos = l => db.all('deseo').filter(d => d.lista === l);
const mios = l => deseos(l).filter(d => !d.tengo);
const plata = n => (+n || 0).toLocaleString('de-CH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const hucha = d => d.hucha ? db.get(d.hucha) : null; // null aussi si elle a été effacée dans presupuesto
const ahorrado = d => { const h = hucha(d); return h ? Math.round(saldoHucha(h) * 100) / 100 : 0; };
const parte = d => d.precio ? Math.max(0, Math.min(1, ahorrado(d) / d.precio)) : 0;
const total = L => L.reduce((a, d) => a + (+d.precio || 0), 0);
const colores = (d, n) => { const c = COLOR[d.color] || COLOR.cielo; return `style="--f:${c[0]};--m:${c[1]};--a:${c[2]};--tt:${c[3]};--n:${n}"`; };
const web = s => /^https?:\/\//i.test(s || '') ? s : '';
const semilla = d => [...d.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 7;

export const cuenta = l => { const L = mios(l.id), t = total(L); return L.length ? `${L.length} deseo${L.length > 1 ? 's' : ''}${t ? ` · ${plata(t)} chf` : ''}` : 'todavía vacía'; };
export const nivel = l => { const L = mios(l.id).filter(d => d.precio), t = total(L); return t ? L.reduce((a, d) => a + parte(d) * d.precio, 0) / t : 0; };
export const texto = l => deseos(l.id).flatMap(d => [d.nombre, d.nota]).join(' ');
export function borraLista(l) { deseos(l).forEach(quita); }
// l'alcancía vide part avec l'envie ; s'il y a de l'argent dedans, elle reste dans presupuesto
function quita(d) { const h = hucha(d), queda = h && ahorrado(d) !== 0; if (h && !queda) db.del(h.id); db.del(d.id); return queda; }

/* ---------- images ---------- */
const CORAZON = 'M10 17C2 11 1 7 2 4.5 4 .5 8.5 1 10 4.5 11.5 1 16 .5 18 4.5 19 7 18 11 10 17Z';
const corazones = n => `<span class="ds-cor" role="img" aria-label="${n} de 3 corazones">${[1, 2, 3].map(i => `<svg viewBox="0 0 20 18" aria-hidden="true" class="${i <= n ? 'on' : ''}"><path d="${CORAZON}"/></svg>`).join('')}</span>`;
const eligeAmor = (n, act) => `<span class="ds-cor ds-elige" role="group" aria-label="cuánto lo quiero">${[1, 2, 3].map(i => `<button type="button" data-act="${act}" data-n="${i}" class="${i <= n ? 'on' : ''}" aria-pressed="${i === n}" aria-label="${i} de 3"><svg viewBox="0 0 20 18" aria-hidden="true"><path d="${CORAZON}"/></svg></button>`).join('')}</span>`;
// la photo (ou l'affiche découpée), et la mer qui monte avec l'épargne
function imagen(d, alto = .42, conMar = true) {
  const p = conMar ? parte(d) : 0, n = p ? +(.07 + (alto - .07) * p).toFixed(3) : 0;
  return `<span class="ls-car" ${colores(d, n)}>${d.img ? `<img src="${d.img}" alt="">` : `<svg class="ls-for" viewBox="0 0 172 200" aria-hidden="true">${FORMA[d.forma] || FORMA.sol}</svg>`}${p ? mar(semilla(d)) : ''}</span>`;
}

/* ---------- la grille ---------- */
const tarjeta = d => {
  const h = hucha(d), a = ahorrado(d);
  return `<button class="ls-c" data-act="dsAbre" data-id="${d.id}">${imagen(d)}<b>${esc(d.nombre)}</b><span class="ds-l"><span class="num">${d.precio ? plata(d.precio) + ' chf' : ''}</span>${d.tengo ? '' : corazones(d.amor || 1)}</span>${d.tengo ? '<small>ya la tienes ✿</small>' : h && d.precio ? `<small>${a >= d.precio ? '¡ya puedes!' : `${plata(a)} de ${plata(d.precio)}`}</small>` : ''}</button>`;
};
const dias = d => -daysTo((d.visto || d.created).slice(0, 10));
function pregunta(L) {
  const d = L.filter(x => dias(x) >= 30).sort((a, b) => dias(b) - dias(a))[0]; if (!d) return '';
  const n = -daysTo(d.created.slice(0, 10));
  return `<div class="ds-preg">${imagen(d, .42, false)}<div><b>${esc(d.nombre)}</b><p>hace ${n} días que está aquí. ¿todavía la quieres?</p><button class="btn primary" data-act="dsSigue" data-id="${d.id}">sí</button> <button class="btn" data-act="dsYaNo" data-id="${d.id}">ya no</button></div></div>`;
}
function formulario(d) {
  const img = ui.img === undefined ? d?.img : ui.img;
  return `<form class="card ds-form" data-form="dsGuarda"><div class="ds-foto ${img ? 'con' : ''}" id="dsFoto">${fotoHtml(img)}</div>
    <div class="ds-campos"><label>¿qué deseas?<input type="text" name="nombre" value="${esc(d?.nombre)}" autocomplete="off" required></label>
      <label>precio (chf)<input type="number" name="precio" min="0" step="any" inputmode="decimal" value="${d?.precio ?? ''}"></label>
      <label>link de la tienda<input type="url" name="link" value="${esc(d?.link)}" placeholder="https://…"></label>
      <label>nota<input type="text" name="nota" value="${esc(d?.nota)}" placeholder="color, talla, para dónde …"></label>
      <div class="ds-amor"><span>¿cuánto la quieres?</span>${eligeAmor(ui.amor, 'dsAmorForm')}</div></div>
    <div class="dlg-actions"><button type="button" class="btn" data-act="dsCancela">cancelar</button><button class="btn primary">guardar</button></div></form>`;
}
const fotoHtml = img => `<label>${img ? `<img src="${img}" alt="tu foto">` : '<span>+ foto<small>del teléfono o captura<br>(también ctrl+v)</small></span>'}<input type="file" accept="image/*" data-change="dsFoto" aria-label="elegir una foto"></label>${img ? '<button type="button" data-act="dsSinFoto">quitar la foto</button>' : ''}`;

function rejilla(l, estilo) {
  const L = mios(l.id), T = deseos(l.id).filter(d => d.tengo).sort((a, b) => b.tengo.localeCompare(a.tengo)), nuevo = (a, b) => b.created.localeCompare(a.created);
  L.sort({ amor: (a, b) => (b.amor || 1) - (a.amor || 1) || nuevo(a, b), precio: (a, b) => (a.precio || 1e9) - (b.precio || 1e9) || nuevo(a, b), casi: (a, b) => parte(b) - parte(a) || nuevo(a, b) }[ui.orden]);
  return `<div class="ds-top"><button data-act="lsCierra">‹ listas</button><span></span><button data-act="lsFija" aria-pressed="${!!l.fija}">${l.fija ? 'fijada ✓' : 'fijar'}</button><button data-act="lsEstilo">estilo</button></div>
    <h1 class="title">${esc(l.nombre)}</h1><p class="subtitle">${cuenta(l)}</p>
    ${estilo ? `<div class="card ds-est">${estilo}</div>` : ''}
    ${ui.form === 'nuevo' ? formulario(null) : pregunta(L)}
    ${L.length > 1 ? `<div class="ds-orden">${Object.entries(ORDEN).map(([k, t]) => `<button data-act="dsOrden" data-v="${k}" aria-pressed="${ui.orden === k}">${t}</button>`).join('')}</div>` : ''}
    <div class="ls-muro ds-muro">${L.map(tarjeta).join('')}<button class="ls-c ls-mas" data-act="dsNuevo"><span class="ls-car" aria-hidden="true">+</span><b>nuevo deseo</b></button></div>
    ${T.length ? `<h2 class="ls-h">ya las tengo</h2><div class="ls-muro ds-muro ds-ya">${T.map(tarjeta).join('')}</div>` : ''}
    <div class="ls-pie ds-pie">${L.length ? '<button data-act="dsComp">compartir</button>' : ''}<button data-act="lsBorra">borrar la lista</button></div>`;
}

/* ---------- une envie ouverte ---------- */
function alcancia(d) {
  const h = hucha(d), a = ahorrado(d), falta = Math.round((d.precio - a) * 100) / 100;
  if (d.tengo) return h ? `<div class="card ds-al"><b>tu alcancía</b><p>quedan ${plata(a)} chf en la alcancía de este deseo. si los usaste para comprarlo, ciérrala.</p><button class="btn" data-act="dsCierraAl">cerrar la alcancía</button></div>` : '';
  if (!h) return `<div class="card ds-al"><b>¿ahorrar para esto?</b><p>${d.precio ? 'una alcancía solo para este deseo, y la marea sube con cada monto.' : 'ponle primero un precio, con « editar ».'}</p>${d.precio ? '<button class="btn primary" data-act="dsAhorra">abrir una alcancía</button>' : ''}</div>`;
  return `<div class="card ds-al"><b>tu alcancía</b><div class="ds-l"><span class="ds-pr num">${plata(a)} chf</span><i>${!d.precio ? '' : falta > 0 ? `faltan ${plata(falta)}` : '¡ya puedes! ✿'}</i></div>
    <div class="ds-barra"><span style="width:${(parte(d) * 100).toFixed(1)}%">${mar(1)}</span></div>
    <div class="ds-bts"><button class="btn" data-act="dsPon" data-n="10">+ 10</button><button class="btn" data-act="dsPon" data-n="20">+ 20</button><button class="btn" data-act="dsOtro" aria-expanded="${ui.otro}">otro monto</button></div>
    ${ui.otro ? '<form class="ds-otro" data-form="dsMonto"><input type="number" name="m" min="0.05" step="any" inputmode="decimal" placeholder="chf" aria-label="monto en chf" required><button class="btn primary">poner</button><button type="button" class="btn" data-act="dsSaca">sacar</button></form>' : ''}
    <p>es una alcancía normal : también la ves en presupuesto.</p></div>`;
}
function detalle(d) {
  if (ui.form === d.id) return `<div class="ds-top"><button data-act="dsCancela">‹ volver</button></div>${formulario(d)}`;
  return `<div class="ds-det"><div class="ds-gran">${imagen(d, .4)}<button data-act="dsCierra">‹ deseos</button></div>
    <div class="ds-info"><h1>${esc(d.nombre)}</h1><div class="ds-l"><span class="ds-pr num">${d.precio ? plata(d.precio) + ' chf' : ''}</span>${eligeAmor(d.amor || 1, 'dsAmor')}</div>
    ${d.nota ? `<p class="ds-nota">${esc(d.nota)}</p>` : ''}${alcancia(d)}
    <div class="ds-bts">${web(d.link) ? `<a class="btn" href="${esc(d.link)}" target="_blank" rel="noopener">ver en la tienda ↗</a>` : ''}<button class="btn ${d.tengo ? '' : 'primary'}" data-act="dsTengo">${d.tengo ? 'todavía no la tengo' : 'ya la tengo ✓'}</button></div>
    <div class="ls-pie ds-pie"><button data-act="dsEdita">editar</button><button data-act="dsBorra">borrar</button></div></div></div>`;
}

/* ---------- partager : une image et un texte, sans jamais montrer l'épargne ni les notes ---------- */
const elegidos = l => mios(l.id).sort((a, b) => (b.amor || 1) - (a.amor || 1)).filter(d => !ui.fuera.has(d.id));
function compartir(l) {
  requestAnimationFrame(() => prepara(l));
  return `<div class="ds-top"><button data-act="dsNoComp">‹ deseos</button></div><h1 class="title">compartir</h1><p class="subtitle">elige qué enviar, tide prepara la imagen y el texto</p>
    <div class="card ds-lista">${mios(l.id).sort((a, b) => (b.amor || 1) - (a.amor || 1)).map(d => `<label><input type="checkbox" data-change="dsElige" value="${d.id}" ${ui.fuera.has(d.id) ? '' : 'checked'}><span>${esc(d.nombre)}</span><small class="num">${d.precio ? plata(d.precio) + ' chf' : ''}</small></label>`).join('')}</div>
    <div id="dsPrevia" class="ds-previa" aria-live="polite"></div>
    <div class="ds-bts"><button class="btn primary" data-act="dsImagen">compartir imagen</button><button class="btn" data-act="dsTexto">copiar texto</button></div>
    <p class="muted">tus ahorros y tus notas no aparecen.</p>`;
}
const mezcla = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
const carga = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
const svgImg = (w, h, vb, css, dentro) => carga('data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}"><style>${css}</style>${dentro}</svg>`));
async function pinta(l, D) {
  const W = 1080, M = 60, G = 36, w = (W - 2 * M - G) / 2, hi = Math.round(w * .92), fila = hi + 150, y0 = 190, H = y0 + Math.ceil(D.length / 2) * fila + 170;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), pal = COLOR[l.color] || COLOR.rosa, serif = 'Charter, Georgia, serif';
  const corta = (t, max) => { let s = t.toLocaleLowerCase('es'); if (x.measureText(s).width <= max) return s; while (s && x.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trimEnd() + '…'; };
  x.fillStyle = '#FFFDFB'; x.fillRect(0, 0, W, H);
  x.fillStyle = pal[3]; x.font = `600 68px ${serif}`; x.fillText(corta(l.nombre, W - 2 * M), M, 122);
  for (const [n, d] of D.entries()) {
    const X = M + (n % 2) * (w + G), Y = y0 + Math.floor(n / 2) * fila, k = COLOR[d.color] || COLOR.cielo;
    x.save(); x.beginPath(); x.roundRect(X, Y, w, hi, 26); x.clip(); x.fillStyle = k[0]; x.fillRect(X, Y, w, hi);
    try {
      const i = d.img ? await carga(d.img) : await svgImg(688, 800, '0 0 172 200', `*{fill:${k[2]}}.m{fill:${mezcla(k[1], k[0], .72)}}.l{fill:none;stroke:${k[0]};stroke-width:5}`, FORMA[d.forma] || FORMA.sol);
      const z = d.img ? Math.max(w / i.width, hi / i.height) : hi / i.height; x.drawImage(i, X + (w - i.width * z) / 2, Y + (hi - i.height * z) * (d.img ? .3 : .5), i.width * z, i.height * z);
    } catch { /* photo illisible : la couleur suffit */ }
    x.restore();
    x.fillStyle = '#2F2A35'; x.font = `600 36px ${serif}`; x.fillText(corta(d.nombre, w), X, Y + hi + 50);
    if (d.precio) { x.fillStyle = '#716A78'; x.font = `32px ${serif}`; x.fillText(plata(d.precio) + ' chf', X, Y + hi + 94); }
  }
  const ola = (j, z) => { const o = new Path2D(); for (let i = 0; i <= W; i += 12) o.lineTo(i, H - 130 + j * 19 + Math.sin(i / W * 7 + j * .38 + z) * 15 + Math.sin(i / W * 15 + j * .3 + z) * 4); return o; };
  const agua = (z, dy, color) => { const o = ola(0, z); o.lineTo(W, H + 40); o.lineTo(0, H + 40); x.save(); x.translate(0, dy); x.fillStyle = color; x.fill(o); x.restore(); };
  agua(2.4, -16, mezcla(pal[1], '#FFFDFB', .5)); agua(0, 0, pal[1]);
  x.strokeStyle = mezcla(pal[0], pal[1], .55); x.lineWidth = 2.5; for (let j = 1; j < 9; j++) x.stroke(ola(j, 0));
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .9));
}
let turno = 0;
async function prepara(l) {
  const mio = ++turno, D = elegidos(l), caja = () => document.querySelector('#dsPrevia'); ui.foto = null;
  if (!D.length) { if (caja()) caja().textContent = 'elige al menos un deseo'; return; }
  const b = await pinta(l, D); if (mio !== turno || !caja()) return;
  ui.foto = b; caja().innerHTML = '<img alt="la imagen que vas a compartir">';
  const im = caja().firstChild, u = URL.createObjectURL(b); im.onload = () => URL.revokeObjectURL(u); im.src = u;
}

/* ---------- actions ---------- */
const abierto = () => ui.open ? db.get(ui.open) : null;
const cambia = (d, v) => db.put('deseo', { ...d, ...v });
const limpia = () => { ui.form = null; ui.img = undefined; ui.amor = 2; ui.otro = false; };
const arriba = ctx => { ctx.render(); window.scrollTo(0, 0); };
async function ponFoto(file) {
  const marca = document.querySelector('[data-form=dsGuarda]'); if (!marca) return;
  try { const img = await shrinkImg(file); if (!marca.isConnected) return; ui.img = img; } catch { toast('no puedo leer esta foto : prueba con una captura de pantalla'); return; }
  caraFoto();
}
// seulement la case photo : le texte déjà écrit reste en place
function caraFoto() { const c = document.querySelector('#dsFoto'); if (c) { c.innerHTML = fotoHtml(ui.img); c.classList.toggle('con', !!ui.img); } }
function mete(d, m, ctx) {
  const h = hucha(d); if (!h) return;
  if (m < 0 && -m > ahorrado(d)) { toast(`solo hay ${plata(ahorrado(d))} chf`); return; }
  const antes = parte(d); depositar(h.id, m); ui.otro = false; ctx.render();
  toast(antes < 1 && parte(d) >= 1 ? `¡ya puedes comprar ${d.nombre}! ✿` : m > 0 ? `+ ${plata(m)} chf` : `− ${plata(-m)} chf`);
}

export const vista = (l, estilo) => { const d = abierto(); return ui.comp ? compartir(l) : d ? detalle(d) : rejilla(l, estilo); };
export const reset = () => { limpia(); ui.open = null; ui.comp = null; ui.fuera.clear(); ui.foto = null; };
export const nuevo = () => { limpia(); ui.form = 'nuevo'; };
export const actions = {
  dsAbre(el, ctx) { limpia(); ui.open = el.dataset.id; arriba(ctx); },
  dsCierra(el, ctx) { limpia(); ui.open = null; arriba(ctx); },
  dsNuevo(el, ctx) { nuevo(); arriba(ctx); document.querySelector('[data-form=dsGuarda] [name=nombre]')?.focus({ preventScroll: true }); },
  dsEdita(el, ctx) { limpia(); const d = abierto(); ui.form = d.id; ui.amor = d.amor || 1; arriba(ctx); },
  dsCancela(el, ctx) { limpia(); arriba(ctx); },
  dsSinFoto() { ui.img = null; caraFoto(); },
  dsAmorForm(el) { ui.amor = +el.dataset.n; el.parentElement.outerHTML = eligeAmor(ui.amor, 'dsAmorForm'); },
  dsAmor(el, ctx) { cambia(abierto(), { amor: +el.dataset.n }); ctx.render(); },
  dsOrden(el, ctx) { ui.orden = el.dataset.v; ctx.render(); },
  dsSigue(el, ctx) { cambia(db.get(el.dataset.id), { visto: todayIso() }); toast('vale, sigue aquí ✿'); ctx.render(); },
  dsYaNo(el, ctx) { borra(db.get(el.dataset.id), ctx); },
  dsBorra(el, ctx) { borra(abierto(), ctx); },
  dsAhorra(el, ctx) { const d = abierto(); cambia(d, { hucha: crearHucha({ nombre: d.nombre, objetivo: d.precio }) }); ctx.render(); },
  dsPon(el, ctx) { mete(abierto(), +el.dataset.n, ctx); },
  dsOtro(el, ctx) { ui.otro = !ui.otro; ctx.render(); document.querySelector('.ds-otro input')?.focus(); },
  dsSaca(el, ctx) { const m = +document.querySelector('.ds-otro input').value; if (m > 0) mete(abierto(), -m, ctx); },
  dsTengo(el, ctx) { const d = abierto(); cambia(d, { tengo: d.tengo ? null : todayIso() }); if (!d.tengo) toast('¡qué bien! ✿'); if (!d.tengo && !hucha(d)) ui.open = null; arriba(ctx); },
  dsCierraAl(el, ctx) { const d = abierto(); if (!confirm('¿cerrar esta alcancía? también se borra de presupuesto.')) return; db.del(d.hucha); cambia(d, { hucha: null }); ctx.render(); },
  dsComp(el, ctx) { limpia(); ui.comp = true; arriba(ctx); },
  dsNoComp(el, ctx) { ui.comp = null; ui.foto = null; turno++; arriba(ctx); },
  async dsImagen() {
    if (!ui.foto) { toast('un segundo, la imagen no está lista'); return; }
    const f = new File([ui.foto], 'mis-deseos.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'), u = URL.createObjectURL(ui.foto); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('imagen descargada ✿');
  },
  async dsTexto() {
    const l = db.get(ui.lista), D = elegidos(l); if (!D.length) { toast('elige al menos un deseo'); return; }
    const t = `${l.nombre}\n\n${D.map(d => `• ${d.nombre}${d.precio ? ` · ${plata(d.precio)} chf` : ''}${web(d.link) ? `\n  ${d.link}` : ''}`).join('\n')}`;
    try { await navigator.clipboard.writeText(t); toast('copiado ✿'); } catch { prompt('copia este texto :', t); }
  },
};
function borra(d, ctx) {
  if (!confirm(`¿borrar « ${d.nombre} »?`)) return;
  toast(quita(d) ? 'deseo borrado · su alcancía sigue en presupuesto' : 'deseo borrado'); limpia(); ui.open = null; arriba(ctx);
}
export const forms = {
  dsGuarda(f, ctx) {
    const old = ui.form !== 'nuevo' ? db.get(ui.form) : null, nombre = f.nombre.value.trim(); if (!nombre) return;
    const v = { nombre, precio: f.precio.value ? +f.precio.value : null, link: f.link.value.trim(), nota: f.nota.value.trim(), amor: ui.amor, img: ui.img === undefined ? old?.img ?? null : ui.img };
    if (old) {
      const h = hucha(old); // l'alcancía suit le nom et le prix, sauf si elle a été changée dans presupuesto
      if (h) db.put('hucha', { ...h, ...(h.nombre === old.nombre ? { nombre } : {}), ...(h.objetivo === old.precio ? { objetivo: v.precio } : {}) });
      cambia(old, v);
    } else {
      const L = deseos(ui.lista); db.put('deseo', { ...v, lista: ui.lista, color: menos(L, COLOR, 'color'), forma: menos(L, FORMA, 'forma'), created: new Date().toISOString() });
    }
    limpia(); toast(old ? 'guardado' : 'deseo guardado ✿'); arriba(ctx);
  },
  dsMonto(f, ctx) { if (+f.m.value > 0) mete(abierto(), +f.m.value, ctx); },
};
export const changes = { dsElige(el) { ui.fuera[el.checked ? 'delete' : 'add'](el.value); prepara(db.get(ui.lista)); } };
export const files = { dsFoto: file => ponFoto(file) };
export const enLista = id => { ui.lista = id; };

document.addEventListener('paste', ev => {
  if (!document.querySelector('[data-form=dsGuarda]')) return;
  const it = [...(ev.clipboardData?.items || [])].find(x => x.type.startsWith('image/')); if (!it) return;
  ev.preventDefault(); ponFoto(it.getAsFile());
});
