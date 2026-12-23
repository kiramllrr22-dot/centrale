// ssm-meetings (phase 3c) : kira n'anime pas le meeting. la page sert à préparer SES points,
// noter vite ce qui la concerne (ses points deviennent des aufgaben), coller le protokoll officiel, retrouver.
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, todayIso, parseIso, addDays, toast } from '../util.js';

const BEREICHE = ['ssm', 'marketing', 'technik', 'event office', 'printcenter', 'it'];
const ui = { open: null, q: '', b: '' };
const meetings = () => db.all('meeting').sort((a, b) => b.date.localeCompare(a.date));
const punkte = () => db.all('mpunkt');
// haute saison : avril → septembre (chaque mardi) ; sinon un mardi sur deux
const hoch = d => { const m = parseIso(d).getMonth() + 1; return m >= 4 && m <= 9; };
const nextTuesday = from => { const d = parseIso(from); d.setDate(d.getDate() + ((2 - d.getDay() + 7) % 7)); return iso(d); };
export function nextMeeting() {
  const t = todayIso(), last = meetings()[0];
  if (!last) return nextTuesday(t);
  let d = last.date;
  while (d < t || d === last.date) d = iso(addDays(parseIso(d), hoch(d) ? 7 : 14));
  // rattrape le passage basse → haute saison
  return d;
}
const evSelect = (name, cur) => `<select name="${name}" aria-label="event"><option value="">— kein event</option>${M.myEvents().filter(e => !e.date || e.date >= iso(addDays(new Date(), -30))).sort((a, b) => (a.date || '').localeCompare(b.date || '')).map(e => `<option value="${e.id}" ${cur === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>`;
const bSelect = (name, cur) => `<select name="${name}" aria-label="bereich">${BEREICHE.map(b => `<option ${cur === b ? 'selected' : ''}>${b}</option>`).join('')}</select>`;
const evTag = id => { const e = id && M.evById(id); return e ? ` <span class="chip" style="background:${e.color}33">${esc(e.name)}</span>` : ''; };

// points pas abordés → retour dans « fürs nächste meeting » (une seule fois par point)
function carry(mid) {
  punkte().filter(p => p.meeting === mid && p.status !== 'besprochen' && !punkte().some(x => x.from === p.id))
    .forEach(p => db.put('mpunkt', { text: p.text, event: p.event || null, meeting: null, carry: true, from: p.id }));
}

/* ---------- liste ---------- */
function liste() {
  meetings().filter(m => m.date < todayIso()).forEach(m => carry(m.id));
  const nm = nextMeeting(), offen = punkte().filter(p => !p.meeting), q = ui.q.toLowerCase();
  const openTasks = M.activeTasks().filter(t => t.meeting && !M.isDone(t));
  const M_ = meetings().filter(m => (!ui.b || (m.notizen || []).some(n => n.bereich === ui.b)) &&
    (!q || [m.protokoll, ...(m.notizen || []).map(n => n.t), ...punkte().filter(p => p.meeting === m.id).map(p => p.text + ' ' + (p.note || ''))].join(' ').toLowerCase().includes(q)));
  return `<h1 class="title">ssm-meetings</h1><p class="subtitle">nächstes meeting : <b>di ${fmt(nm)}</b> · ${hoch(nm) ? 'hochsaison, jeden dienstag' : 'nebensaison, jeden zweiten dienstag'}</p>
    <div class="grid-2"><div class="card"><h2 class="sec" style="margin-top:0">meine punkte fürs nächste meeting <small>${offen.length}</small></h2>
        <form data-form="punktAdd" class="add-row"><input type="text" name="text" placeholder="was ich ansprechen will …" required>${evSelect('event')}<button class="btn primary">+</button></form>
        ${offen.map(p => `<div class="ah-row"><span>${esc(p.text)}${evTag(p.event)}${p.carry ? ' <small class="muted">(von letztem mal)</small>' : ''}</span><button class="ico" data-act="punktDel" data-id="${p.id}" aria-label="löschen">×</button></div>`).join('') || '<p class="muted">noch nichts. einfach notieren, sobald dir etwas einfällt.</p>'}
        <div class="dlg-actions"><button class="btn primary" data-act="start">meeting vom ${fmt(nm < todayIso() ? todayIso() : nm)} öffnen</button></div></div>
      <div class="card"><h2 class="sec" style="margin-top:0">meine offenen punkte aus meetings <small>${openTasks.length}</small></h2>
        ${openTasks.map(t => `<div class="ah-row"><button class="check-s" data-act="taskDone" data-id="${t.id}" aria-label="erledigt"></button><span>${esc(t.title)}${evTag(t.event)}</span><small class="muted num">${fmt(db.get(t.meeting)?.date)}</small></div>`).join('') || '<p class="muted">alles erledigt ✿</p>'}
        <p class="muted" style="font-size:.8rem">stehen auch in aufgaben.</p></div></div>
    <h2 class="sec">archiv <small>${meetings().length}</small></h2>
    <div class="toolbar"><input type="search" data-input="mSearch" value="${esc(ui.q)}" placeholder="suchen …" aria-label="suchen"></div>
    <div class="filters"><button class="${!ui.b ? 'on' : ''}" data-act="mFilter" data-b="">alle</button>${BEREICHE.map(b => `<button class="${ui.b === b ? 'on' : ''}" data-act="mFilter" data-b="${b}">${b}</button>`).join('')}</div>
    ${M_.map(m => { const n = m.notizen || [], mine = n.filter(x => x.mich).length; return `<div class="task" style="--gc:#7E9FD6"><span class="meta num" style="width:80px">${fmt(m.date)}</span>
      <span class="ttl">${n.length} notizen${mine ? ` · ${mine} für mich` : ''}${m.protokoll ? ' · protokoll' : ''}</span><button class="btn small" data-act="openM" data-id="${m.id}">öffnen</button></div>`; }).join('') || '<p class="muted">noch keine meetings.</p>'}`;
}

/* ---------- un meeting ---------- */
function meeting(m) {
  const P = punkte().filter(p => p.meeting === m.id), N = m.notizen || [];
  return `<p><button class="btn small" data-act="back">← alle meetings</button></p>
    <h1 class="title">ssm-meeting · ${fmt(m.date)}</h1><p class="subtitle">nur was dich betrifft notieren — der rest steht im offiziellen protokoll</p>
    <div class="grid-2"><div class="card"><h2 class="sec" style="margin-top:0">meine punkte <small>${P.length}</small></h2>
        ${P.map(p => `<div class="mp ${p.status === 'besprochen' ? 'done' : ''}"><div class="ah-row"><button class="check-s ${p.status === 'besprochen' ? 'on' : ''}" data-act="pStatus" data-id="${p.id}" aria-label="besprochen"></button><span>${esc(p.text)}${evTag(p.event)}</span></div>
          <input type="text" data-edit="pNote" data-id="${p.id}" value="${esc(p.note)}" placeholder="antwort / entscheid …" aria-label="notiz"></div>`).join('') || '<p class="muted">keine eigenen punkte.</p>'}
        <p class="muted" style="font-size:.8rem">nicht abgehakte punkte kommen automatisch ins nächste meeting.</p></div>
      <div class="card"><h2 class="sec" style="margin-top:0">schnell notieren</h2>
        <form data-form="notiz" class="add"><input type="text" name="t" placeholder="was gesagt / entschieden wurde …" required>
          <div class="add-row">${bSelect('bereich', m.lastB || 'ssm')}${evSelect('event')}
            <label class="chk"><input type="checkbox" name="mich"> aufgabe für mich</label><button class="btn primary">+</button></div></form>
        ${N.slice().reverse().map(n => `<div class="ah-row"><span class="chip">${esc(n.bereich)}</span><span>${esc(n.t)}${evTag(n.event)}${n.mich ? ' <b class="muted">→ aufgabe</b>' : ''}</span><button class="ico" data-act="nDel" data-i="${N.indexOf(n)}" aria-label="löschen">×</button></div>`).join('') || '<p class="muted">noch nichts notiert.</p>'}</div></div>
    <form class="card" data-form="protokoll" style="margin-top:14px"><h2 class="sec" style="margin-top:0">offizielles protokoll <small>optional, für die suche</small></h2>
      <textarea name="text" rows="6" placeholder="protokoll aus dem mail hier einfügen …">${esc(m.protokoll)}</textarea>
      <div class="dlg-actions"><button type="button" class="btn" data-act="mDel">meeting löschen</button><button class="btn primary">speichern</button></div></form>`;
}

const actions = {
  start(el, ctx) {
    const nm = nextMeeting(), date = nm < todayIso() ? todayIso() : nm;
    const ex = meetings().find(m => m.date === date);
    const id = ex ? ex.id : db.put('meeting', { date, notizen: [], protokoll: '' });
    punkte().filter(p => !p.meeting).forEach(p => db.put('mpunkt', { ...p, meeting: id, status: 'offen' }));
    ui.open = id; ctx.render(); window.scrollTo(0, 0);
  },
  openM(el, ctx) { ui.open = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
  back(el, ctx) { carry(ui.open); ui.open = null; ctx.render(); },
  punktDel(el, ctx) { db.del(el.dataset.id); ctx.render(); },
  pStatus(el, ctx) { const p = db.get(el.dataset.id); db.put('mpunkt', { ...p, status: p.status === 'besprochen' ? 'offen' : 'besprochen' }); ctx.render(); },
  nDel(el, ctx) { const m = db.get(ui.open), n = [...m.notizen]; n.splice(+el.dataset.i, 1); db.put('meeting', { ...m, notizen: n }); ctx.render(); },
  taskDone(el, ctx) { M.toggleTask(db.get(el.dataset.id)); ctx.render(); },
  mFilter(el, ctx) { ui.b = el.dataset.b; ctx.render(); },
  mDel(el, ctx) { if (!confirm('meeting löschen ?')) return; punkte().filter(p => p.meeting === ui.open).forEach(p => db.del(p.id)); db.del(ui.open); ui.open = null; ctx.render(); },
};
const forms = {
  punktAdd(f, ctx) { db.put('mpunkt', { text: f.text.value.trim(), event: f.event.value || null, meeting: null }); ctx.render(); document.querySelector('[data-form=punktAdd] [name=text]')?.focus(); },
  notiz(f, ctx) {
    const m = db.get(ui.open), n = { t: f.t.value.trim(), bereich: f.bereich.value, event: f.event.value || null, mich: f.mich.checked };
    if (n.mich) db.put('task', { title: n.t, event: n.event, project: '', prio: 'normal', rec: null, due: null, vorOrt: false, done: false, nr: M.nextNr(), created: todayIso(), meeting: m.id });
    db.put('meeting', { ...m, notizen: [...(m.notizen || []), n], lastB: n.bereich });
    if (n.mich) toast('als aufgabe gespeichert'); ctx.render(); document.querySelector('[data-form=notiz] [name=t]')?.focus();
  },
  protokoll(f, ctx) { const m = db.get(ui.open); db.put('meeting', { ...m, protokoll: f.text.value }); toast('gespeichert'); ctx.render(); },
};
const inputs = { mSearch(el, ctx) { ui.q = el.value; ctx.render(); const s = document.querySelector('[data-input=mSearch]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); } };
const edits = { commit(el) { if (el.dataset.edit === 'pNote') { const p = db.get(el.dataset.id); if (p && (p.note || '') !== el.value) db.put('mpunkt', { ...p, note: el.value }); } } };

export default {
  render() { const m = ui.open && db.get(ui.open); if (ui.open && !m) ui.open = null; return m ? meeting({ id: ui.open, ...m }) : liste(); },
  actions, forms, inputs, edits, reset() { ui.open = null; },
};
