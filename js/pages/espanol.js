// español (personal) : préparer les chapitres d'exercices de l'appli « vida » de dan. brouillons ici (kind `vcap` { stage, unit, enviado (json envoyé), created }),
// envoyés dans sa base seulement au clic. à droite, la vraie appli en mode essai (vida/#prueba) : rien n'y est enregistré.
import * as db from '../db.js';
import { esc, toast } from '../util.js';
import { PARTES, vacio, lista, filaVacia, normaliza, revisa, prompt, lee, palabrasDe } from '../espanol.js';
import * as V from '../vida.js';

const NOMBRE = { bebe: 'bebé', nino: 'niño', ado: 'juventud', encuentro: 'el encuentro', boda: 'la boda', panama: 'panamá', perrito: 'el perrito', viejitos: 'viejitos' };
const ui = { stage: null, cap: null, parte: 'quiz', pega: false, login: null, error: '', msg: '', idea: '', borra: false };
let C = null, listo = false; // contenu de vida ; iframe prête

const mios = st => db.all('vcap').filter(c => c.stage === st).sort((a, b) => (a.created || '').localeCompare(b.created || ''));
// chapitres écrits dans le code de vida (lecture seule) puis ceux de kira
const caps = st => [...(C.unidades[st] || []).map((unit, i) => ({ id: st + i, stage: st, unit, fijo: true })), ...mios(st)];
const todos = () => C.etapas.flatMap(e => caps(e.id));
const actual = () => caps(ui.stage).find(c => c.id === ui.cap) || null;
const envio = c => JSON.stringify(normaliza(c.unit));
const estado = c => c.fijo ? 'app' : !c.enviado ? 'borrador' : c.enviado === envio(c) ? 'enviado' : 'cambios';
const ESTADO = { app: ['vert', 'en la app', 'viene de la app, solo para leer'], borrador: ['jaune', 'borrador', 'dan todavía no lo ve'], enviado: ['vert', 'en la app', 'dan ya lo tiene'], cambios: ['jaune', 'cambios sin enviar', 'dan ve la versión anterior'] };
const guarda = (c, unit) => db.put('vcap', { ...c, unit });
const fallos = c => c.fijo ? [] : revisa(c.unit, palabrasDe(todos().filter(x => x.id !== c.id)));

/* ---------- camino ---------- */
function camino() {
  return `<div class="es-cam">${C.etapas.map(e => {
    const L = caps(e.id), P = L.map(c => `<u class="${c.fijo || c.enviado ? '' : 'b'}"></u>`).join('');
    return `<button class="es-et ${e.id === ui.stage ? 'on' : ''} ${L.length ? '' : 'vac'}" data-act="esEtapa" data-id="${esc(e.id)}" aria-pressed="${e.id === ui.stage}"><i><svg viewBox="0 0 32 32" aria-hidden="true">${C.dibujos[e.id] || ''}</svg></i><b>${esc(NOMBRE[e.id] || e.nom)}</b><span>${P || 'vacía'}</span></button>`;
  }).join('')}</div>`;
}

/* ---------- édition : des champs discrets, directement dans la page ---------- */
const campo = (c, p, v, ph, x = '') => `<input type="text" data-change="esCampo" data-p="${p}" value="${esc(v)}" placeholder="${ph}" aria-label="${ph}" ${c.fijo ? 'readonly' : ''} ${x}>`;
const menos = (c, i) => c.fijo ? '' : `<button class="ico" data-act="esMenos" data-i="${i}" aria-label="quitar">×</button>`;
const COL = { lecon: ['italiano', 'español', 'francés'], mots: ['español', 'francés', 'italiano'], parler: ['español', 'francés'] };
function parte(c) {
  const p = ui.parte, u = c.unit, L = lista(u, p);
  const mas = c.fijo ? '' : `<button class="btn small" data-act="esMas">+ ${p === 'quiz' ? 'pregunta' : p === 'mots' ? 'palabra' : p === 'lecon' ? 'ejemplo' : p === 'dialogue' ? 'línea' : 'frase'}</button>`;
  let h = '';
  if (p === 'lecon') h += `<textarea data-change="esCampo" data-p="lecon.regle" rows="4" placeholder="la explicación, en francés" aria-label="la explicación" ${c.fijo ? 'readonly' : ''}>${esc(u.lecon.regle)}</textarea>`;
  if (p === 'quiz') h += L.map((q, i) => `<div class="es-q"><div class="es-f">${campo(c, `quiz.${i}.0`, q[0], 'la pregunta', 'class="es-p"')}${menos(c, i)}</div><div class="es-r">${campo(c, `quiz.${i}.1`, q[1], 'la correcta', 'class="si"')}${campo(c, `quiz.${i}.2`, q[2], 'una trampa')}${campo(c, `quiz.${i}.3`, q[3], 'otra trampa')}</div>${campo(c, `quiz.${i}.4`, q[4], 'por qué', 'class="es-n"')}</div>`).join('');
  else if (p === 'ecoute') h += L.map((f, i) => `<div class="es-f">${campo(c, `ecoute.${i}`, f, 'una frase en español')}${menos(c, i)}</div>`).join('');
  else if (p === 'dialogue') h += L.map((d, i) => `<div class="es-f"><button class="es-quien ${d[0] === 'b' ? 'b' : ''}" data-act="esQuien" data-i="${i}" ${c.fijo ? 'disabled' : ''} title="cambiar quién habla">${d[0] === 'b' ? 'dan' : 'otro'}</button><div class="es-2">${campo(c, `dialogue.${i}.1`, d[1], 'español')}${campo(c, `dialogue.${i}.2`, d[2], 'francés')}</div>${menos(c, i)}</div>`).join('');
  else h += L.map((r, i) => `<div class="es-f"><div class="es-${COL[p].length}">${COL[p].map((n, j) => campo(c, `${p === 'lecon' ? 'lecon.ex' : p}.${i}.${j}`, r[j], n)).join('')}</div>${menos(c, i)}</div>`).join('');
  return `<div class="es-parte">${h}${mas}</div>`;
}
const revision = c => fallos(c).map(f => `<button class="es-ojo ${f.mal ? 'mal' : ''}" data-act="esParte" data-p="${f.p}">${f.mal ? '⚠' : 'ℹ'} ${esc(f.t)}</button>`).join('');
const etiqueta = c => { const [k, t, s] = ESTADO[estado(c)]; return `<span class="tag ${k}">${t}</span><span class="muted">${s}</span>`; };
const login = () => `<form class="es-login" data-form="esLogin"><p>conéctate una vez con la cuenta de tus coulisses (la misma del sitio de la boda). la contraseña no se guarda en tide.</p>
  <div><input type="email" name="e" autocomplete="username" placeholder="correo" aria-label="correo" required><input type="password" name="p" autocomplete="current-password" placeholder="contraseña" aria-label="contraseña" required><button class="btn primary">entrar</button><button type="button" class="btn" data-act="esNoLogin">cancelar</button></div>
  <p class="warn" role="alert">${esc(ui.error)}</p></form>`;
function editor(c) {
  if (c.fijo) return `<div class="es-top"><h2>${esc(c.unit.titre)}</h2>${etiqueta(c)}</div>${pestanas(c)}${parte(c)}`;
  const e = estado(c);
  return `<div class="es-top"><input type="text" class="es-tit" data-change="esCampo" data-p="titre" value="${esc(c.unit.titre)}" placeholder="título, en francés" aria-label="título"><span id="esEst">${etiqueta(c)}</span></div>
    ${pestanas(c)}${parte(c)}<div id="esRev">${revision(c)}</div>
    ${ui.pega ? `<form class="es-pega" data-form="esPega"><textarea name="t" rows="6" placeholder="pega aquí toda la respuesta de claude" aria-label="respuesta de claude" required></textarea><p class="warn" role="alert">${esc(ui.error)}</p><div class="dlg-actions"><button type="button" class="btn" data-act="esNoPega">cancelar</button><button class="btn primary">${PARTES.some(([p]) => lista(c.unit, p).length) ? 'reemplazar este capítulo' : 'rellenar el capítulo'}</button></div></form>`
      : `<div class="es-cl"><input type="text" data-input="esIdea" value="${esc(ui.idea)}" placeholder="¿de qué trata? una anécdota, una idea …" aria-label="idea para claude"><button class="btn" data-act="esPrompt">copiar el prompt</button><button class="btn" data-act="esPega">pegar la respuesta</button></div>`}
    ${ui.login ? login() : `<div class="es-fin">${c.enviado ? '<button class="btn" data-act="esQuitar">quitar de su app</button>' : `<button class="btn" data-act="esBorra">${ui.borra ? '¿segura? toca otra vez' : 'borrar'}</button>`}<button class="btn primary" id="esEnviar" data-act="esEnviar" ${e === 'enviado' || fallos(c).some(f => f.mal) ? 'disabled' : ''}>${e === 'enviado' ? 'enviado ✓' : e === 'cambios' ? 'enviar los cambios' : 'enviar a la app de dan'}</button></div>`}`;
}
const pestanas = c => `<div class="es-tabs">${PARTES.map(([p, n]) => `<button class="${p === ui.parte ? 'on' : ''}" data-act="esParte" data-p="${p}" aria-pressed="${p === ui.parte}">${n}<small>${lista(c.unit, p).length || ''}</small></button>`).join('')}</div>`;

/* ---------- le téléphone : la vraie appli, en essai ---------- */
function muestra() {
  const c = actual(), f = document.querySelector('#esTel'); if (!c || !f || !listo) return;
  const u = normaliza(c.unit), hay = ui.parte === 'dialogue' ? u.dialogue.some(d => d[0] === 'b') : lista(u, ui.parte).length || (ui.parte === 'lecon' && u.lecon.regle);
  f.contentWindow.postMessage({ vida: 'prueba', tipo: hay ? ui.parte : null, unit: u }, location.origin);
}
window.addEventListener('message', e => { if (e.origin === location.origin && e.data?.vida === 'listo') { listo = true; muestra(); } });
// après une saisie : on met à jour l'état sans redessiner la page (sinon le champ suivant perdrait le curseur)
function alDia() {
  const c = actual(), $ = s => document.querySelector(s); if (!c || c.fijo || !$('#esRev')) return;
  $('#esEst').innerHTML = etiqueta(c); $('#esRev').innerHTML = revision(c);
  const b = $('#esEnviar'), e = estado(c); if (b) { b.disabled = e === 'enviado' || fallos(c).some(f => f.mal); b.textContent = e === 'enviado' ? 'enviado ✓' : e === 'cambios' ? 'enviar los cambios' : 'enviar a la app de dan'; }
  muestra();
}

/* ---------- envoi ---------- */
async function lanza(que, ctx) { // que = 'enviar' | 'quitar'
  const c = actual(); if (!c || c.fijo) return;
  document.querySelectorAll('.es-fin button').forEach(b => { b.disabled = true; });
  try {
    if (!await V.conectada()) { ui.login = que; ui.error = ''; ctx.render(); document.querySelector('[data-form=esLogin] [name=e]')?.focus(); return; }
    const unit = normaliza(c.unit);
    if (que === 'enviar') await V.enviar(c.stage, c.id, unit); else await V.quitar(c.stage, c.id);
    const { enviado, ...resto } = db.get(c.id) || c;
    db.put('vcap', que === 'enviar' ? { ...resto, enviado: JSON.stringify(unit) } : resto);
    toast(que === 'enviar' ? 'enviado : dan lo verá la próxima vez que abra la app ✿' : 'dan ya no lo ve. el borrador sigue aquí.');
  } catch (e) { toast('no se envió nada : ' + e.message, 7000); }
  ctx.render();
}
const abre = (st, id, ctx) => { Object.assign(ui, { stage: st, cap: id, pega: false, login: null, error: '', borra: false }); ctx.render(); };
const filasDe = (c, f) => { const u = structuredClone(c.unit); f(lista(u, ui.parte), u); return guarda(c, u); };

export default {
  render(ctx) {
    const cab = s => `<h1 class="title">español</h1><p class="subtitle">${s}</p>`;
    if (!C) {
      if (!ui.msg) V.contenido().then(c => { C = c; ctx.render(); }).catch(e => { ui.msg = e.message; ctx.render(); });
      return cab('los ejercicios de dan') + (ui.msg ? `<p>${esc(ui.msg)}. <button class="btn small" data-act="esOtra">intentar otra vez</button></p>` : '<p class="muted">un momento …</p>');
    }
    // à l'ouverture : la première étape avec un brouillon, sinon la première vide
    if (!ui.stage) { const e = C.etapas.find(x => mios(x.id).some(c => estado(c) !== 'enviado')) || C.etapas.find(x => !caps(x.id).length) || C.etapas[0]; ui.stage = e.id; ui.cap = mios(e.id)[0]?.id || caps(e.id)[0]?.id || null; }
    const T = todos(), b = T.filter(c => estado(c) === 'borrador').length, v = C.etapas.filter(e => !caps(e.id).length).length, L = caps(ui.stage), c = actual();
    listo = false;
    return cab(`los ejercicios de dan · ${T.length - b} capítulos en su app${b ? ` · ${b} borrador${b > 1 ? 'es' : ''}` : ''}${v ? ` · ${v} etapa${v > 1 ? 's' : ''} vacía${v > 1 ? 's' : ''}` : ''}`) + camino() +
      `<div class="es-g"><section class="card"><div class="es-caps">${L.map((x, i) => `<button class="${x.id === ui.cap ? 'on' : ''}" data-act="esCap" data-id="${x.id}">${i + 1} · ${esc(x.unit.titre || 'sin título')}${x.fijo || x.enviado ? ' ✓' : ''}</button>`).join('')}<button data-act="esNuevo">+ capítulo</button></div>
      ${c ? editor(c) : `<p>« ${esc(NOMBRE[ui.stage] || ui.stage)} » todavía no tiene ejercicios. crea el primer capítulo : a mano, o con ayuda de claude.</p>`}</section>
      ${c ? `<aside><p>así lo ve dan</p><div class="es-tel"><iframe id="esTel" src="${V.VIDA}index.html#prueba" title="la app de dan, de prueba"></iframe></div></aside>` : ''}</div>`;
  },
  actions: {
    esOtra(el, ctx) { ui.msg = ''; ctx.render(); },
    esEtapa(el, ctx) { const st = el.dataset.id; abre(st, mios(st)[0]?.id || caps(st)[0]?.id || null, ctx); },
    esCap(el, ctx) { abre(ui.stage, el.dataset.id, ctx); },
    esNuevo(el, ctx) { ui.parte = 'lecon'; abre(ui.stage, db.put('vcap', { stage: ui.stage, unit: vacio(), created: new Date().toISOString() }), ctx); document.querySelector('.es-tit')?.focus(); },
    esParte(el, ctx) { if (el.dataset.p === 'titre') return document.querySelector('.es-tit')?.focus(); ui.parte = el.dataset.p; ctx.render(); },
    esMas(el, ctx) { filasDe(actual(), L => L.push(filaVacia(ui.parte))); ctx.render(); const I = document.querySelectorAll('.es-parte > div:last-of-type input'); I[0]?.focus(); },
    esMenos(el, ctx) { filasDe(actual(), L => L.splice(+el.dataset.i, 1)); ctx.render(); },
    esQuien(el, ctx) { filasDe(actual(), L => { const d = L[+el.dataset.i]; d[0] = d[0] === 'b' ? 'a' : 'b'; }); ctx.render(); },
    async esPrompt() {
      const e = C.etapas.find(x => x.id === ui.stage), O = todos().filter(c => c.id !== ui.cap);
      const t = prompt({ etapa: e.nom, sub: e.sous, titulos: O.map(c => c.unit.titre).filter(Boolean), palabras: [...palabrasDe(O).keys()].filter(Boolean), idea: ui.idea.trim() });
      try { await navigator.clipboard.writeText(t); toast('prompt copiado : pégalo en una conversación nueva de claude'); } catch { window.prompt('copia este texto :', t); }
    },
    esPega(el, ctx) { ui.pega = true; ui.error = ''; ctx.render(); document.querySelector('[data-form=esPega] textarea')?.focus(); },
    esNoPega(el, ctx) { ui.pega = false; ui.error = ''; ctx.render(); },
    esNoLogin(el, ctx) { ui.login = null; ui.error = ''; ctx.render(); },
    esEnviar(el, ctx) { return lanza('enviar', ctx); },
    esQuitar(el, ctx) { return lanza('quitar', ctx); },
    esBorra(el, ctx) {
      if (!ui.borra) { ui.borra = true; ctx.render(); setTimeout(() => { if (ui.borra) { ui.borra = false; const b = document.querySelector('[data-act=esBorra]'); if (b) b.textContent = 'borrar'; } }, 4000); return; }
      db.del(ui.cap); const L = caps(ui.stage); abre(ui.stage, L.at(-1)?.id || null, ctx);
    },
  },
  changes: {
    esCampo(el) {
      const c = actual(); if (!c || c.fijo) return;
      const u = structuredClone(c.unit), K = el.dataset.p.split('.'), k = K.pop(); K.reduce((o, x) => o[x], u)[k] = el.value.trim().toLowerCase(); guarda(c, u); alDia();
    },
  },
  inputs: { esIdea(el) { ui.idea = el.value; } },
  forms: {
    esPega(f, ctx) {
      try { guarda(actual(), lee(f.t.value)); Object.assign(ui, { pega: false, error: '', parte: 'lecon' }); ctx.render(); toast('capítulo listo para revisar'); }
      catch (e) { f.querySelector('[role=alert]').textContent = e.message; }
    },
    async esLogin(f, ctx) {
      const que = ui.login, b = f.querySelector('.primary'); b.disabled = true;
      try { await V.entrar(f.e.value.trim(), f.p.value); ui.login = null; ctx.render(); await lanza(que, ctx); }
      catch (e) { f.querySelector('[role=alert]').textContent = e.message; f.p.value = ''; b.disabled = false; }
    },
  },
};
