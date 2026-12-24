// ideas (personal, espagnol du venezuela) : idées créatives vues sur tiktok / insta / pinterest ou dans ma tête.
// kind `idea` { titulo, link, img (jpeg 800 px), nota, tipo, tiempo, material:[{t, ok}], para, estado, foto, created }
import * as db from '../db.js';
import { esc, fmt, todayIso, toast } from '../util.js';

const TIPOS = ['manualidad', 'cocina', 'deco', 'costura', 'pintura', 'salida', 'deporte', 'otro'];
const TIEMPOS = [['1h', '< 1 hora'], ['medio', 'medio día'], ['dia', 'un día'], ['varios', 'varios días']];
const ESTADOS = [['idea', 'idea'], ['quiero', 'quiero hacerlo'], ['curso', 'en curso'], ['hecho', 'hecho ✓']];
const ui = { edit: null, tipo: '', tiempo: '', vista: 'todas', draftImg: null, open: null };
const ideas = () => db.all('idea').sort((a, b) => (b.created || '').localeCompare(a.created || ''));
const fuente = l => /tiktok/i.test(l) ? 'tiktok' : /instagram/i.test(l) ? 'insta' : /pinterest|pin\.it/i.test(l) ? 'pinterest' : /youtu/i.test(l) ? 'youtube' : l ? 'link' : '';

// image → jpeg réduit (dataurl)
export async function shrinkImg(file, max = 800, q = .78) {
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d');
  x.fillStyle = 'white'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); // fond blanc : une image transparente deviendrait noire
  return c.toDataURL('image/jpeg', q);
}

function card(i) {
  const mat = i.material || [], ok = mat.filter(m => m.ok).length, est = ESTADOS.find(e => e[0] === (i.estado || 'idea'));
  return `<div class="idea ${i.estado === 'hecho' ? 'hecho' : ''}">
    ${i.foto || i.img ? `<img src="${i.foto || i.img}" alt="" data-act="iOpen" data-id="${i.id}">` : `<div class="idea-noimg" data-act="iOpen" data-id="${i.id}">✿</div>`}
    <div class="idea-body"><b data-act="iOpen" data-id="${i.id}">${esc(i.titulo)}</b>
      <div class="idea-tags"><span class="chip">${esc(i.tipo || 'otro')}</span>${i.tiempo ? `<span class="chip">${esc(TIEMPOS.find(t => t[0] === i.tiempo)?.[1] || '')}</span>` : ''}${i.para ? `<span class="chip regalo">🎁 ${esc(i.para)}</span>` : ''}</div>
      <div class="idea-foot"><span class="muted">${est[1]}${mat.length ? ` · material ${ok}/${mat.length}` : ''}</span>${i.link ? `<a href="${esc(i.link)}" target="_blank" rel="noopener">${fuente(i.link)} ↗</a>` : ''}</div></div></div>`;
}

function detail(i) {
  const mat = i.material || [];
  return `<div class="card idea-detail"><div class="idea-detail-grid">
      <div>${i.img ? `<img src="${i.img}" alt="">` : ''}${i.foto ? `<p class="muted" style="margin:8px 0 4px">resultado</p><img src="${i.foto}" alt="">` : ''}
        <label class="btn small file" style="margin-top:8px">foto del resultado<input type="file" accept="image/*" data-change="iFoto" data-id="${i.id}" hidden></label></div>
      <div><h2 class="sec" style="margin-top:0">${esc(i.titulo)}</h2>
        ${i.nota ? `<p>${esc(i.nota).replace(/\n/g, '<br>')}</p>` : ''}
        ${i.link ? `<p><a href="${esc(i.link)}" target="_blank" rel="noopener">abrir en ${fuente(i.link)} ↗</a></p>` : ''}
        <div class="filters" style="margin:6px 0">${ESTADOS.map(([k, l]) => `<button class="${(i.estado || 'idea') === k ? 'on' : ''}" data-act="iEstado" data-id="${i.id}" data-v="${k}">${l}</button>`).join('')}</div>
        <h3 class="sub">material</h3>
        ${mat.map((m, n) => `<div class="ah-row"><button class="check-s ${m.ok ? 'on' : ''}" data-act="iMat" data-id="${i.id}" data-n="${n}" aria-label="tengo"></button><span>${esc(m.t)}</span><button class="ico" data-act="iMatDel" data-id="${i.id}" data-n="${n}" aria-label="borrar">×</button></div>`).join('') || '<p class="muted" style="font-size:.85rem">nada anotado</p>'}
        <form data-form="iMatAdd" data-id="${i.id}" class="add-row" style="margin-top:6px"><input type="text" name="t" placeholder="+ material (tijeras, tela, …)"><button class="btn small">+</button></form>
        <p class="muted" style="font-size:.8rem;margin-top:10px">guardada el ${fmt(i.created || todayIso())}</p>
        <div class="dlg-actions"><button class="btn" data-act="iDel" data-id="${i.id}">borrar</button><button class="btn" data-act="iEdit" data-id="${i.id}">editar</button><button class="btn primary" data-act="iClose">cerrar</button></div></div></div></div>`;
}

function render() {
  const I = ideas(), e = ui.edit ? db.get(ui.edit) : null;
  const tipos = [...new Set([...TIPOS, ...I.map(i => i.tipo).filter(Boolean)])];
  let L = I.filter(i => (!ui.tipo || i.tipo === ui.tipo) && (!ui.tiempo || i.tiempo === ui.tiempo));
  if (ui.vista === 'todas') L = L.filter(i => i.estado !== 'hecho');
  if (ui.vista === 'hecho') L = L.filter(i => i.estado === 'hecho');
  if (ui.vista === 'regalos') L = L.filter(i => i.para && i.estado !== 'hecho');
  const groups = ui.vista === 'regalos' ? [...new Set(L.map(i => i.para.trim().toLowerCase()))].map(p => [p, L.filter(i => i.para.trim().toLowerCase() === p)]) : [['', L]];
  const img = ui.draftImg ?? e?.img;
  return `<h1 class="title">ideas</h1><p class="subtitle">${I.filter(i => i.estado !== 'hecho').length} ideas por hacer · ${I.filter(i => i.estado === 'hecho').length} hechas</p>
    ${ui.open && db.get(ui.open) ? detail(db.get(ui.open)) : ''}
    <form class="card add" data-form="iSave">
      <div class="idea-form"><div class="idea-drop">${img ? `<img src="${img}" alt="">` : '<span class="muted">captura<br><small>elegir o pegar (ctrl+v)</small></span>'}<input type="file" accept="image/*" data-change="iImg" aria-label="captura"></div>
      <div class="fgrid">
        <label>qué<input type="text" name="titulo" value="${esc(e?.titulo)}" placeholder="velas de cera, tote bag pintada …" required></label>
        <label>link<input type="url" name="link" value="${esc(e?.link)}" placeholder="tiktok, insta, pinterest …"></label>
        <label>tipo<input type="text" name="tipo" list="iTipos" value="${esc(e?.tipo || '')}" placeholder="manualidad"></label>
        <label>tiempo<select name="tiempo"><option value="">—</option>${TIEMPOS.map(([k, l]) => `<option value="${k}" ${e?.tiempo === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>regalo para<input type="text" name="para" value="${esc(e?.para)}" placeholder="(vacío = para mí)"></label>
        <label>nota<input type="text" name="nota" value="${esc(e?.nota)}" placeholder="idea de mi cabeza, detalles …"></label></div></div>
      <datalist id="iTipos">${tipos.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
      <div class="dlg-actions">${e || ui.draftImg ? '<button type="button" class="btn" data-act="iCancel">cancelar</button>' : ''}<button class="btn primary">${e ? 'guardar' : 'añadir'}</button></div></form>
    <div class="filters" style="margin-top:12px">${[['todas', 'por hacer'], ['regalos', 'regalos'], ['hecho', 'hechas']].map(([k, l]) => `<button class="${ui.vista === k ? 'on' : ''}" data-act="iVista" data-v="${k}">${l}</button>`).join('')}
      <span style="width:12px"></span>${TIEMPOS.map(([k, l]) => `<button class="${ui.tiempo === k ? 'on' : ''}" data-act="iTiempo" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="filters">${['', ...tipos.filter(t => I.some(i => i.tipo === t))].map(t => `<button class="${ui.tipo === t ? 'on' : ''}" data-act="iTipo" data-v="${esc(t)}">${t || 'todos los tipos'}</button>`).join('')}</div>
    ${L.length ? groups.map(([p, G]) => `${p ? `<h2 class="sec">🎁 ${esc(p)} <small>${G.length}</small></h2>` : ''}<div class="idea-grid">${G.map(card).join('')}</div>`).join('') : '<p class="muted">nada por aquí todavía ✿</p>'}`;
}

const save = (i, ctx) => { db.put('idea', i); ctx.render(); };
export default {
  render,
  actions: {
    iOpen(el, ctx) { ui.open = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
    iClose(el, ctx) { ui.open = null; ctx.render(); },
    iEdit(el, ctx) { ui.edit = el.dataset.id; ui.open = null; ui.draftImg = null; ctx.render(); window.scrollTo(0, 0); },
    iCancel(el, ctx) { ui.edit = null; ui.draftImg = null; ctx.render(); },
    iDel(el, ctx) { if (confirm('¿borrar esta idea?')) { db.del(el.dataset.id); ui.open = null; ctx.render(); } },
    iEstado(el, ctx) { save({ ...db.get(el.dataset.id), estado: el.dataset.v }, ctx); },
    iMat(el, ctx) { const i = db.get(el.dataset.id), m = [...(i.material || [])]; m[+el.dataset.n] = { ...m[+el.dataset.n], ok: !m[+el.dataset.n].ok }; save({ ...i, material: m }, ctx); },
    iMatDel(el, ctx) { const i = db.get(el.dataset.id), m = [...(i.material || [])]; m.splice(+el.dataset.n, 1); save({ ...i, material: m }, ctx); },
    iVista(el, ctx) { ui.vista = el.dataset.v; ctx.render(); },
    iTiempo(el, ctx) { ui.tiempo = ui.tiempo === el.dataset.v ? '' : el.dataset.v; ctx.render(); },
    iTipo(el, ctx) { ui.tipo = el.dataset.v; ctx.render(); },
  },
  forms: {
    iSave(f, ctx) {
      const v = { titulo: f.titulo.value.trim(), link: f.link.value.trim(), tipo: f.tipo.value.trim().toLowerCase() || 'otro', tiempo: f.tiempo.value, para: f.para.value.trim(), nota: f.nota.value.trim() };
      const old = ui.edit ? db.get(ui.edit) : null;
      db.put('idea', old ? { ...old, ...v, img: ui.draftImg ?? old.img } : { ...v, img: ui.draftImg, estado: 'idea', material: [], created: todayIso() });
      ui.edit = null; ui.draftImg = null; toast(old ? 'guardada' : 'idea guardada ✿'); ctx.render();
    },
    iMatAdd(f, ctx) { const t = f.t.value.trim(); if (!t) return; const i = db.get(f.dataset.id); save({ ...i, material: [...(i.material || []), { t, ok: false }] }, ctx); },
  },
  files: {
    async iImg(file, ctx) { ui.draftImg = await shrinkImg(file); ctx.render(); document.querySelector('[data-form=iSave] [name=titulo]')?.focus(); },
    async iFoto(file, ctx, _f, el) { const i = db.get(el.dataset.id); save({ ...i, foto: await shrinkImg(file), estado: 'hecho' }, ctx); toast('¡qué lindo! ✿'); },
  },
  reset() { ui.edit = null; ui.open = null; ui.draftImg = null; },
};

// coller une capture (ctrl+v) quand la page ideas est ouverte
document.addEventListener('paste', async ev => {
  if (!document.querySelector('[data-form=iSave]')) return;
  const it = [...(ev.clipboardData?.items || [])].find(x => x.type.startsWith('image/')); if (!it) return;
  ev.preventDefault(); ui.draftImg = await shrinkImg(it.getAsFile());
  document.dispatchEvent(new CustomEvent('centrale:render'));
});
