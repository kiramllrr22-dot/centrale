// ablauf : la frise standard de kira (modèle des tâches de toutes ses courses), affichée et modifiable.
// deux lignes : vor der onreg-öffnung, puis la course. points déplaçables, clic = modifier.
// un changement met à jour les tâches pas encore faites des courses à venir (les tâches faites ne bougent jamais).
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, todayIso, toast } from '../util.js';

const ui = { sel: null };
const tpl = () => (M.settings().rennVorlage ?? M.STD_VORLAGE).map(t => ({ bezug: 'rennen', ...t }));
const SAT = 5; // « woche » : lundi + n ; on dessine comme si la course était un samedi (lundi = −5)
const pos = t => t.bezug === 'woche' ? t.offset - SAT : t.offset;
const R = { onreg: [-35, 4], rennen: [-100, 21] };
const f = d => Math.sign(d) * Math.sqrt(Math.abs(d));
export const x = (track, d) => { const [lo, hi] = R[track]; return track === 'onreg' ? (d - lo) / (hi - lo) * 100 : (f(d) - f(lo)) / (f(hi) - f(lo)) * 100; };
const inv = (track, p) => { const [lo, hi] = R[track]; if (track === 'onreg') return Math.round(lo + p / 100 * (hi - lo)); const v = f(lo) + p / 100 * (f(hi) - f(lo)); return Math.round(Math.sign(v) * v * v); };
const when = t => t.bezug === 'woche' ? ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'][t.offset] || `+${t.offset}` : t.offset === 0 ? 'j0' : t.offset > 0 ? (t.offset % 7 ? `j+${t.offset}` : `w+${t.offset / 7}`) : (-t.offset % 30 === 0 ? `m${t.offset / 30}` : -t.offset % 7 === 0 ? `w${t.offset / 7}` : `j${t.offset}`);
const TICKS = { onreg: [[-28, 'w−4'], [-21, 'w−3'], [-14, 'w−2'], [-7, 'w−1'], [0, 'onreg offen']], rennen: [[-90, 'm−3'], [-60, 'm−2'], [-30, 'm−1'], [-14, 'w−2'], [-7, 'w−1'], [7, 'w+1'], [14, 'w+2']] };

// étiquettes sans chevauchement : on remplit des « couloirs » au-dessus puis en dessous
function lanes(items) {
  const L = [[], [], [], [], [], []], gap = 17; // 6 couloirs : haut1, bas1, haut2, bas2, haut3, bas3
  return items.sort((a, b) => a.x - b.x).map(it => { const k = L.findIndex(l => !l.length || it.x - l[l.length - 1] >= gap); const lane = k < 0 ? 5 : k; L[lane].push(it.x); return { ...it, lane }; });
}
function track(name, list) {
  const items = lanes(list.map(({ t, i }) => ({ t, i, x: x(name, pos(t)) })));
  const used = Math.max(0, ...items.map(it => it.lane)), up = Math.ceil((used + 1) / 2), dn = Math.floor((used + 1) / 2) || 1;
  const H = 52, mid = up * H + 18;
  return `<div class="ab-track ab-${name}" data-track="${name}" style="height:${mid + dn * H + 20}px;--mid:${mid}px">
    <div class="ab-line"></div>
    ${TICKS[name].map(([d, l]) => `<span class="ab-tick" style="left:${x(name, d)}%">${l}</span>`).join('')}
    ${name === 'rennen' ? `<span class="ab-race" style="left:${x(name, 0)}%" title="race day"></span>` : ''}
    ${items.map(it => { const upS = it.lane % 2 === 0, lv = Math.floor(it.lane / 2) + 1, top = upS ? mid - lv * H : mid + 14 + (lv - 1) * H;
      return `<span class="ab-stem" style="left:${it.x}%;top:${upS ? top + 38 : mid + 6}px;height:${upS ? mid - top - 38 : top - mid - 6}px"></span>
      <button class="ab-dot ${ui.sel === it.i ? 'on' : ''} ${it.t.vorOrt ? 'vo' : ''}" style="left:${it.x}%" data-dot="${it.i}" aria-label="${esc(it.t.title)} verschieben"></button>
      <button class="ab-lab ${ui.sel === it.i ? 'on' : ''}" style="left:${it.x}%;top:${top}px" data-act="abPick" data-i="${it.i}"><b>${when(it.t)}</b>${esc(it.t.title)}</button>`; }).join('')}
  </div>`;
}
function editor() {
  const T = tpl(), t = T[ui.sel]; if (!t) return `<p class="muted ab-hint">aufgabe anklicken zum bearbeiten – oder den punkt auf der linie verschieben.</p>`;
  return `<form class="card ab-ed" data-form="abSave">
    <input type="text" name="title" value="${esc(t.title)}" aria-label="titel" required>
    <label>bezug <select name="bezug">${[['onreg', 'onreg offen'], ['rennen', 'race day'], ['woche', 'rennwoche (0 = montag)']].map(([k, l]) => `<option value="${k}" ${t.bezug === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>tag <input type="number" name="offset" value="${t.offset}" style="width:80px"></label>
    <label>erscheint <input type="number" name="lead" value="${t.lead ?? 14}" min="0" style="width:64px"> tage vorher</label>
    <label class="chk"><input type="checkbox" name="vorOrt" ${t.vorOrt ? 'checked' : ''}> nur wenn ich vor ort bin</label>
    <div class="dlg-actions"><button type="button" class="btn small" data-act="abDel">löschen</button><button type="button" class="btn small" data-act="abClose">schliessen</button><button class="btn primary small">speichern</button></div></form>`;
}
export function ablauf() {
  const T = tpl().map((t, i) => ({ t, i }));
  return `<div class="ab">
    <div class="card ab-card"><h3 class="ab-h">vor der onreg-öffnung</h3>${track('onreg', T.filter(o => o.t.bezug === 'onreg'))}</div>
    <div class="card ab-card"><h3 class="ab-h">das rennen <small class="ab-leg"><i class="ab-legdot"></i> race day</small></h3>${track('rennen', T.filter(o => o.t.bezug !== 'onreg'))}</div>
    ${editor()}
    <div class="ab-add"><button class="btn small" data-act="abAdd" data-b="onreg">+ aufgabe onreg</button><button class="btn small" data-act="abAdd" data-b="rennen">+ aufgabe rennen</button><button class="btn small" data-act="abReset">ursprüngliche vorlage</button></div>
    <ol class="ab-list">${T.slice().sort((a, b) => (a.t.bezug === 'onreg' ? -1000 : 0) + pos(a.t) - ((b.t.bezug === 'onreg' ? -1000 : 0) + pos(b.t))).map(({ t, i }) => `<li data-act="abPick" data-i="${i}"><b>${t.bezug === 'onreg' ? 'onreg ' : ''}${when(t)}</b> ${esc(t.title)}</li>`).join('')}</ol>
  </div>`;
}

// enregistre le modèle et répercute sur les tâches ouvertes des courses à venir
function apply(list, old, neu) {
  M.saveSettings({ rennVorlage: list });
  const td = todayIso(); let moved = 0;
  if (old) M.myEvents().filter(e => e.date && e.date >= td).forEach(e => {
    const k = old.title.toLowerCase(), t = M.tasks().find(x => x.event === e.id && x.auto && !x.done && x.title.toLowerCase() === k);
    if (t) { if (!neu) db.del(t.id); else { const due = M.stdDue(e, neu); if (due) { db.put('task', { ...t, title: neu.title, due, lead: +neu.lead || 0, vorOrt: !!neu.vorOrt }); moved++; } } }
    if (neu && neu.title.toLowerCase() !== k && (e.auto || []).includes(k)) db.put('event', { ...db.get(e.id), auto: e.auto.map(a => a === k ? neu.title.toLowerCase() : a) });
  });
  const n = M.ensureAfterTasks();
  if (moved || n) toast(`${moved ? moved + ' aufgaben angepasst' : ''}${moved && n ? ' · ' : ''}${n ? n + ' neu' : ''}`);
}
// glisser un point (attaché après chaque affichage)
export function bindDrag(ctx) {
  document.querySelectorAll('.ab-dot').forEach(d => d.onpointerdown = e => {
    e.preventDefault(); const tr = d.closest('.ab-track'), name = tr.dataset.track, r = tr.getBoundingClientRect(), i = +d.dataset.dot;
    const T = tpl(), old = { ...T[i] }; let cur = old;
    const mv = ev => { const p = Math.min(100, Math.max(0, (ev.clientX - r.left) / r.width * 100)); let o = inv(name, p);
      cur = old.bezug === 'woche' ? { ...old, offset: Math.min(6, Math.max(0, o + SAT)) } : { ...old, offset: o };
      d.style.left = x(name, pos(cur)) + '%'; const lab = tr.querySelector(`.ab-lab[data-i="${i}"]`); if (lab) { lab.style.left = d.style.left; lab.querySelector('b').textContent = when(cur); } };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      if (cur.offset !== old.offset) { T[i] = cur; apply(T, old, cur); } ui.sel = i; ctx.render(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}
export const actions = {
  abPick(el, ctx) { ui.sel = +el.dataset.i; ctx.render(); setTimeout(() => document.querySelector('.ab-ed input')?.focus(), 30); },
  abClose(el, ctx) { ui.sel = null; ctx.render(); },
  abAdd(el, ctx) { const T = tpl(); T.push({ bezug: el.dataset.b, offset: el.dataset.b === 'onreg' ? -10 : -20, lead: 5, title: 'neue aufgabe' }); M.saveSettings({ rennVorlage: T }); ui.sel = T.length - 1; ctx.render(); },
  abDel(el, ctx) { const T = tpl(), old = T[ui.sel]; if (!old || !confirm(`« ${old.title} » aus der vorlage löschen ? (offene aufgaben der kommenden rennen werden auch gelöscht)`)) return; T.splice(ui.sel, 1); apply(T, old, null); ui.sel = null; ctx.render(); },
  abReset(el, ctx) { if (confirm('ursprüngliche vorlage wiederherstellen ? (bereits erstellte aufgaben bleiben)')) { M.saveSettings({ rennVorlage: null }); ui.sel = null; ctx.render(); } },
};
export const forms = {
  abSave(form, ctx) {
    const T = tpl(), old = T[ui.sel]; if (!old) return;
    const neu = { bezug: form.bezug.value, offset: parseInt(form.offset.value) || 0, lead: Math.max(0, parseInt(form.lead.value) || 0), title: form.title.value.trim() || old.title, vorOrt: form.vorOrt.checked };
    T[ui.sel] = neu; apply(T, old, neu); ctx.render();
  },
};
