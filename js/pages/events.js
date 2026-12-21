import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, pad, fmt, daysTo, shortOdoo, EVENT_COLORS, ROLES, MS_PRESETS, rolleTxt, rolleSelect, vorOrtIch } from '../util.js';
import * as A from '../arbeit.js';

const ui = { draft: null, past: false, q: '', filt: 'alle' };

const EMPTY_LINKS = () => ['emm', 'onreg', 'rr14', 'racemap'].map(t => ({ t, url: '' }));
function blank() {
  const used = new Set(M.events().map(e => e.color));
  return { name: '', ort: '', date: '', rolle: 'EL', color: EVENT_COLORS.find(c => !used.has(c)) || EVENT_COLORS[0], odoo: '', ms: [{ label: 'stnr-prod', date: '' }, { label: 'vor ort', date: '' }], notes: '', links: EMPTY_LINKS(), kontakte: [{ name: '', rolle: '', tel: '', mail: '' }] };
}
// relit le formulaire dans le brouillon (pour ne rien perdre en ajoutant une ligne)
function collect(form) {
  const d = ui.draft;
  ['name', 'ort', 'date', 'dateEnd', 'rolle', 'odoo', 'notes', 'kollege', 'vorOrtWer'].forEach(k => d[k] = (form[k]?.value || '').trim());
  d.serie = form.serie.value || null; d.mine = form.who.value !== 'other';
  d.color = form.color.value || d.color;
  A.collectId(form, d);
  d.ms = [...form.querySelectorAll('.ms-row')].map(r => ({ label: r.querySelector('[name=msl]').value.trim(), date: r.querySelector('[name=msd]').value }));
}

function editor() {
  const d = ui.draft, projects = M.odooProjects();
  return `<form class="card editor" data-form="saveEvent">
    <h2 class="sec" style="margin-top:0">${d.id ? 'event bearbeiten' : 'neues event'}</h2>
    <div class="fgrid">
      <label>name<input type="text" name="name" value="${esc(d.name)}" required placeholder="course de l'escalade"></label>
      <label>ort<input type="text" name="ort" value="${esc(d.ort)}" placeholder="genève"></label>
      <label>datum (von)<input type="date" name="date" value="${esc(d.date)}"></label>
      <label>bis (mehrtägig)<input type="date" name="dateEnd" value="${esc(d.dateEnd || '')}"></label>
      ${rolleSelect(d.rolle)}
      <label>sonst vor ort (wer)<input type="text" name="vorOrtWer" value="${esc(d.vorOrtWer || '')}" placeholder="name"></label>
      <label class="wide">odoo-projekt<input type="text" name="odoo" list="odooList" value="${esc(d.odoo)}" placeholder="${projects.length ? 'tippen zum suchen …' : 'zuerst die odoo-liste in den réglages importieren'}">
        <datalist id="odooList">${projects.map(p => `<option value="${esc(p)}">${esc(shortOdoo(p))}</option>`).join('')}</datalist></label>
    </div>
    <div class="fgrid" style="margin-top:10px"><label>serie<select name="serie"><option value="">— keine —</option>${M.series().map(x => `<option value="${x.id}" ${d.serie === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <div class="add-row" style="align-self:end"><label class="chk"><input type="radio" name="who" value="me" ${d.mine !== false ? 'checked' : ''}> ich bin zuständig</label><label class="chk"><input type="radio" name="who" value="other" ${d.mine === false ? 'checked' : ''}> kolleg·in</label><input type="text" name="kollege" value="${esc(d.kollege || '')}" placeholder="name" style="max-width:130px"></div></div>
    <div class="swatches" role="radiogroup" aria-label="farbe">${EVENT_COLORS.map(c => `<label style="--c:${c}"><input type="radio" name="color" value="${c}" ${d.color === c ? 'checked' : ''}><span></span></label>`).join('')}</div>
    <h3 class="sub">termine</h3>
    <datalist id="msList">${MS_PRESETS.map(m => `<option value="${m}">`).join('')}</datalist>
    ${d.ms.map((m, i) => `<div class="ms-row"><input type="text" name="msl" list="msList" value="${esc(m.label)}" aria-label="termin"><input type="date" name="msd" value="${esc(m.date)}" aria-label="datum"><button type="button" class="ico" data-act="msDel" data-i="${i}" aria-label="entfernen">✕</button></div>`).join('')}
    <button type="button" class="btn small" data-act="msAdd">+ termin</button>
    ${A.idEditor(d)}
    <h3 class="sub">vor ort beachten</h3>
    <textarea name="notes" rows="3" placeholder="was ich vor ort nicht vergessen darf …">${esc(d.notes)}</textarea>
    <div class="dlg-actions"><button type="button" class="btn" data-act="cancelEvent">abbrechen</button><button class="btn primary">speichern</button></div>
  </form>`;
}

export default {
  render() {
    const list = M.events().filter(e => (ui.past ? true : !e.date || daysTo(e.date) >= -1))
      .filter(e => ui.filt === 'vorort' ? (M.isMine(e) ? vorOrtIch(e) : db.all('einsatz').some(x => x.event === e.id)) : ui.filt === 'ssm' ? M.isMine(e) && !vorOrtIch(e) : ui.filt === 'kollege' ? !M.isMine(e) : true)
      .filter(e => !ui.q || (e.name + ' ' + e.ort + ' ' + (e.odoo || '')).toLowerCase().includes(ui.q.toLowerCase()));
    const tasks = M.tasks();
    return `<h1 class="title">events</h1><p class="subtitle">alle rennen mit ihren wichtigen terminen</p>
    ${ui.draft ? editor() : `<div class="toolbar"><button class="btn primary" data-act="newEvent">+ neues event</button>
      <input type="search" data-input="evSearch" value="${esc(ui.q)}" placeholder="suchen …" aria-label="suchen">
      <span class="filters">${[['alle', 'alle'], ['vorort', 'ich vor ort'], ['ssm', 'nur ssm'], ['kollege', 'kolleg·innen']].map(([k, l]) => `<button class="${ui.filt === k ? 'on' : ''}" data-act="evFilt" data-f="${k}">${l}</button>`).join('')}</span>
      <label class="chk"><input type="checkbox" data-act="togglePast" ${ui.past ? 'checked' : ''}> vergangene</label></div>`}
    ${list.map(e => {
      const nextMs = (e.ms || []).find(m => m.date && daysTo(m.date) >= 0);
      const open = tasks.filter(t => t.event === e.id && !M.isDone(t)).length;
      return `<div class="card ev ${M.isMine(e) ? '' : 'other'}" style="--gc:${e.color}"><div class="bar"></div><div>
        <div class="ev-name">${esc(e.name)}${e.ort ? ' · ' + esc(e.ort) : ''}${e.serie && db.get(e.serie) ? ` <span class="tag">${esc(db.get(e.serie).name)}</span>` : ''}${M.isMine(e) ? '' : ` <span class="tag jaune">${esc(e.kollege || 'kolleg·in')}</span>`}</div>
        <div class="odoo">${!M.isMine(e) ? 'zuständig : ' + esc(e.kollege || 'kolleg·in') + (e.odoo ? ' · odoo : ' + esc(shortOdoo(e.odoo)) : '') : `${e.odoo ? 'odoo : ' + esc(shortOdoo(e.odoo)) : '<span class="warn">kein odoo-projekt</span>'} · ${esc(rolleTxt(e))} · ${pad(open)} offene aufgaben`}</div>
        <div class="milestones">${(e.ms || []).filter(m => m.date).sort((a, b) => a.date.localeCompare(b.date)).map(m => `<span class="ms ${daysTo(m.date) < 0 ? 'past' : m === nextMs ? 'next' : ''}">${esc(m.label)} · ${fmt(m.date)}</span>`).join('')}</div>
        ${e.notes ? `<div class="notes">⚑ ${esc(e.notes)}</div>` : ''}
        ${A.idCard(e)}${A.waitPanel(e)}${A.mailPanel(e)}
      </div><div class="ev-side">${e.date ? `<div class="num" style="font-size:1.2rem">${fmt(e.date)}${e.dateEnd && e.dateEnd > e.date ? '<br><small>– ' + fmt(e.dateEnd) + '</small>' : ''}</div><div class="muted" style="font-size:.85rem">${daysTo(e.date) >= 0 ? 'in ' + daysTo(e.date) + ' tagen' : 'vorbei'}</div>` : ''}
        <div class="ev-btns"><button class="ico" data-act="mailOpen" data-id="${e.id}" aria-label="mail" title="mailvorlage">✉</button><button class="ico" data-act="waitOpen" data-id="${e.id}" aria-label="wartet auf" title="wartet auf …">⏳</button><button class="ico" data-act="editEvent" data-id="${e.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="delEvent" data-id="${e.id}" aria-label="löschen">✕</button></div></div></div>`;
    }).join('') || `<p class="muted empty">${M.events().length ? 'keine events gefunden.' : 'noch keine events. leg dein erstes rennen an ✿'}</p>`}`;
  },
  actions: {
    newEvent(el, ctx) { ui.draft = blank(); ctx.render(); $('[data-form=saveEvent] [name=name]')?.focus(); },
    editEvent(el, ctx) { const e = db.get(el.dataset.id); ui.draft = { ...blank(), ...e, ms: [...(e.ms || [])], links: e.links?.length ? [...e.links] : EMPTY_LINKS(), kontakte: e.kontakte?.length ? [...e.kontakte] : [{ name: '', rolle: '', tel: '', mail: '' }] }; ctx.render(); window.scrollTo(0, 0); },
    cancelEvent(el, ctx) { ui.draft = null; ctx.render(); },
    msAdd(el, ctx) { collect(el.form); ui.draft.ms.push({ label: '', date: '' }); ctx.render(); },
    msDel(el, ctx) { collect(el.form); ui.draft.ms.splice(+el.dataset.i, 1); ctx.render(); },
    lnAdd(el, ctx) { collect(el.form); ui.draft.links = [...(ui.draft.links || []), { t: '', url: '' }]; ctx.render(); },
    lnDel(el, ctx) { collect(el.form); ui.draft.links.splice(+el.dataset.i, 1); ctx.render(); },
    ktAdd(el, ctx) { collect(el.form); ui.draft.kontakte = [...(ui.draft.kontakte || []), { name: '', rolle: '', tel: '', mail: '' }]; ctx.render(); },
    ktDel(el, ctx) { collect(el.form); ui.draft.kontakte.splice(+el.dataset.i, 1); ctx.render(); },
    ...A.actions,
    evFilt(el, ctx) { ui.filt = el.dataset.f; ctx.render(); },
    togglePast(el, ctx) { ui.past = el.checked; ctx.render(); },
    delEvent(el, ctx) {
      const e = db.get(el.dataset.id);
      if (!confirm(`„${e.name}“ löschen ? die automatischen aufgaben werden mitgelöscht, die anderen bleiben unter « intern ».`)) return;
      M.tasks().filter(t => t.event === e.id).forEach(t => t.auto && !t.done ? db.del(t.id) : db.put('task', { ...t, event: null }));
      db.del(e.id); ctx.render();
    },
  },
  changes: A.changes,
  forms: {
    ...A.forms,
    saveEvent(form, ctx) {
      collect(form);
      const d = ui.draft; d.links = (d.links || []).filter(l => l.url); d.kontakte = (d.kontakte || []).filter(k => k.name || k.tel || k.mail); d.ms = d.ms.filter(m => m.label || m.date).map(m => (m.label === 'vor ort' && !m.date ? { ...m, date: d.date } : m));
      if (!d.name) return;
      const se = d.serie && db.get(d.serie); if (se) d.color = se.color;
      db.put('event', d); ui.draft = null; ctx.render();
    },
  },
  inputs: {
    evSearch(el, ctx) { ui.q = el.value; ctx.render(); const s = $('[data-input=evSearch]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); },
  },
};
