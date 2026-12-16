// réglages (en français) : compte, cet appareil, objectifs, listes odoo, sauvegarde
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, local, download, toast, iso, today, shortOdoo, shortTask, INTERN, DEFAULT_TASKS, hhmm, parseDuration, applyTheme, EVENT_COLORS } from '../util.js';

const offEntries = () => M.entries().filter(e => /time off|abwesenheit/i.test(`${e.task} ${e.desc}`));
let abgleich = null; // résultat du dernier import des heures odoo (comparaison jour par jour)
const XLSX_URL = '../lib/xlsx.mjs'; // sheetjs 0.18.5, copie locale
async function readSheet(file) {
  const XLSX = await import(XLSX_URL);
  const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}
// garde « Datasport intern » + projets de 2026 et après, sans les « Datasport intern <année> »
export function filterProjects(names) {
  const out = new Set();
  names.forEach(n => {
    n = String(n || '').trim(); if (!n) return;
    if (/^datasport intern$/i.test(n)) return out.add(INTERN);
    if (/datasport intern\s+20\d\d$/i.test(n)) return;
    const y = +(n.match(/(20\d\d)\s*$/) || [])[1];
    if (y >= 2026) out.add(n);
  });
  return [...out].sort();
}

// date excel / texte → "aaaa-mm-jj"
function toIso(v) {
  if (v instanceof Date && !isNaN(v)) { const d = new Date(v.getTime() + 12 * 36e5); return d.toISOString().slice(0, 10); }
  if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
  const s = String(v || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

export default {
  render() {
    const st = M.settings(), s = db.status;
    const acct = !db.configured
      ? `<p><span class="tag jaune">mode local</span> les données restent dans ce navigateur. la synchronisation s'activera dès que supabase sera branché.</p>`
      : `<p>connectée : <b>${esc(s.user?.email || '')}</b></p>
         <p class="muted">${s.error ? '<span class="warn">⚠ ' + esc(s.error) + '</span>' : s.lastSync ? 'dernière synchro : ' + s.lastSync.toLocaleTimeString('fr-CH').slice(0, 5) : 'pas encore synchronisé'}${db.pending() ? ` · ${db.pending()} changement(s) en attente` : ''}</p>
         <div class="add-row"><button class="btn" data-act="syncNow">synchroniser maintenant</button><button class="btn" data-act="logout">me déconnecter</button></div>`;
    return `<h1 class="title">réglages</h1><p class="subtitle">pour toute la plateforme</p>
    <div class="settings">
      <section class="card"><h2 class="sec" style="margin-top:0">compte</h2>${acct}</section>

      <section class="card"><h2 class="sec" style="margin-top:0">cet appareil</h2>
        <label class="chk"><input type="checkbox" data-act="workDevice" ${local.get('workDevice', false) ? 'checked' : ''}> c'est mon ordi de travail : cacher l'espace personal</label>
        <div class="filters" style="margin-top:10px"><span class="muted" style="align-self:center;padding:0 8px">apparence</span>${[['auto', 'auto (comme l’appareil)'], ['hell', 'clair'], ['dunkel', 'sombre']].map(([k, l]) => `<button class="${local.get('theme', 'auto') === k ? 'on' : ''}" data-act="setTheme" data-v="${k}">${l}</button>`).join('')}</div>
        <p class="muted" style="font-size:.88rem">ce réglage ne concerne que cet appareil.</p></section>

      <form class="card" data-form="targets"><h2 class="sec" style="margin-top:0">objectifs de temps</h2>
        <div class="fgrid"><label>heures par semaine<input type="text" name="week" value="${hhmm(st.weekTarget)}"></label>
        <label>heures par jour<input type="text" name="day" value="${hhmm(st.dayTarget)}"></label></div>
        <button class="btn primary" style="margin-top:10px">enregistrer</button></form>

      <section class="card"><h2 class="sec" style="margin-top:0">fond <small>lignes ou photo, par espace</small></h2>
        <p class="muted" style="font-size:.9rem">sans photo : fines lignes ondulées à la couleur de l'espace. la photo est réduite (1280 px) et synchronisée sur tes appareils.</p>
        ${[['work', 'workspace'], ['acad', 'académique'], ['perso', 'personal']].map(([k, l]) => { const b = (db.single('bg') || {})[k] || {}; return `<div class="ah-row">
          <span style="width:110px">${l}</span>${b.img ? `<img src="${b.img}" alt="" style="width:64px;height:40px;object-fit:cover;border-radius:6px">` : '<span class="muted" style="font-size:.85rem">lignes</span>'}
          <label class="btn small file">photo …<input type="file" accept="image/*" data-change="bgPhoto" data-sp="${k}" hidden></label>
          ${b.img ? `<select data-change="bgVeil" data-sp="${k}" aria-label="voile">${[['leicht', 'voile léger'], ['mittel', 'voile moyen'], ['stark', 'voile fort']].map(([v, t]) => `<option value="${v}" ${(b.veil || 'mittel') === v ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn small" data-act="bgDel" data-sp="${k}">enlever</button>` : ''}</div>`; }).join('')}</section>
      <section class="card"><h2 class="sec" style="margin-top:0">aufgaben-vorlage <small>für alle meine rennen</small></h2>
        <p class="muted" style="font-size:.9rem">une ligne par tâche : <b>bezug | tag | zeigen | titel | vor ort</b>. bezug = <i>rennen</i> (jour de course), <i>onreg</i> (date « anmeldung offen » de la course) ou <i>woche</i> (lundi de la semaine de course + tag : 1 = mardi). tag = jours avant (−) ou après (+). zeigen = combien de jours avant la tâche apparaît dans « jetzt ». « vor ort » à la fin = seulement si j'y vais. chaque tâche est créée une seule fois par course ; supprimée, elle ne revient pas.</p>
        <form data-form="nachSave"><textarea name="t" rows="14" style="width:100%;font-size:.85rem">${esc((st.rennVorlage ?? M.STD_VORLAGE).map(x => `${x.bezug || 'rennen'} | ${x.offset} | ${x.lead ?? ''} | ${x.title}${x.vorOrt ? ' | vor ort' : ''}`).join('\n'))}</textarea>
        <div class="dlg-actions"><button type="button" class="btn small" data-act="stdReset">modèle de départ</button><button class="btn primary">enregistrer</button></div></form></section>
      <section class="card"><h2 class="sec" style="margin-top:0">odoo <small>${st.odooProjects.length} projets · ${st.odooTasks.length} aufgaben</small></h2>
        <p class="muted" style="font-size:.9rem">dans odoo, exporte la liste des projets (project.project) et celle des aufgaben (project.task), puis choisis les fichiers ici. on garde seulement « Datasport intern » et les projets de 2026 et après.</p>
        <div class="add-row"><label class="btn file">importer les projets<input type="file" accept=".xlsx,.xls,.csv" data-change="importProjects" hidden></label>
        <label class="btn file">importer les aufgaben<input type="file" accept=".xlsx,.xls,.csv" data-change="importTasks" hidden></label></div>
        <p class="${st.taskIdx ? 'muted' : 'warn'}" style="font-size:.9rem">${st.taskIdx ? `ids connus pour ${Object.keys(st.taskIdx.p).length} projets ✓ — l'export vise la bonne tâche de chaque projet.` : 'aufgaben-ids manquants : pour l’export vers odoo, exporte les aufgaben avec les colonnes <b>ID</b>, <b>Projekt</b> et <b>Titel</b>, puis importe ce fichier ici.'}</p>
        <p class="muted" style="font-size:.9rem;margin-top:12px">pour retrouver tes heures déjà saisies dans odoo : exporte tes zeiterfassungen (account.analytic.line) et importe le fichier ici. les doublons sont ignorés, et ces heures sont marquées comme déjà dans odoo (✓).</p>
        <div class="add-row"><label class="btn file">importer mes heures odoo<input type="file" accept=".xlsx,.xls,.csv" data-change="importHours" hidden></label></div>
        ${abgleich ? `<div class="card" style="margin-top:8px;padding:10px 14px"><b>abgleich odoo ↔ tide</b> <small class="muted">${fmt(abgleich.from)} – ${fmt(abgleich.to)}</small>
          <p style="font-size:.9rem;margin:6px 0">${abgleich.added} entrée(s) ajoutée(s) dans tide · ${abgleich.skipped} déjà là${abgleich.off ? ` · ${abgleich.off} lignes d'absence (time off) ignorées` : ''}</p>
          ${abgleich.diff.length ? `<p class="warn" style="font-size:.9rem;margin:4px 0">jours encore différents :</p><table class="entries"><tr><th>jour</th><th>odoo</th><th>tide</th><th>écart</th></tr>${abgleich.diff.map(x => `<tr><td class="num">${fmt(x.d)}</td><td class="num">${hhmm(x.o)}</td><td class="num">${hhmm(x.t)}</td><td class="num">${x.t > x.o ? '+' : '−'}${hhmm(Math.abs(x.t - x.o))}</td></tr>`).join('')}</table>` : '<p style="font-size:.9rem;margin:4px 0">✓ chaque jour a les mêmes heures dans odoo et dans tide.</p>'}
          ${offEntries().length ? `<p style="font-size:.9rem;margin:6px 0">${offEntries().length} entrée(s) « time off » sont comptées comme du travail dans tide (ancien import) : <button class="btn small" data-act="offFix">les enlever et les noter comme ferien</button></p>` : ''}
          <button class="btn small" data-act="abgleichClose">fermer</button></div>` : ''}
        ${st.odooProjects.length ? `<details style="margin-top:10px"><summary>voir les projets (${st.odooProjects.length})</summary><ul class="plist">${st.odooProjects.map(p => `<li><b>${esc(shortOdoo(p))}</b> <span class="muted">${esc(p)}</span></li>`).join('')}</ul></details>` : ''}
        <details><summary>voir les aufgaben (${st.odooTasks.length})</summary><ul class="plist">${st.odooTasks.map(t => `<li><b>${esc(shortTask(t))}</b> <span class="muted">${esc(t)}</span></li>`).join('')}</ul></details>
      </section>

      <section class="card"><h2 class="sec" style="margin-top:0">sauvegarde</h2>
        <p class="muted" style="font-size:.9rem">un fichier avec toutes tes données, à garder de temps en temps (en plus de la synchro).</p>
        <div class="add-row"><button class="btn" data-act="backup">télécharger une sauvegarde</button>
        <label class="btn file">restaurer une sauvegarde<input type="file" accept=".json" data-change="restore" hidden></label></div>
        <p class="muted" style="font-size:.9rem;margin-top:12px">import d'un ancien outil (fichier <i>tide-import.json</i> préparé par claude) : ajoute sans doublons, ne remplace rien.</p>
        <div class="add-row"><label class="btn file">importer (ancien outil)<input type="file" accept=".json" data-change="tideImport" hidden></label></div></section>
    </div>`;
  },
  actions: {
    abgleichClose(el, ctx) { abgleich = null; ctx.render(); },
    offFix(el, ctx) {
      const have = new Set(M.absenzen().map(a => a.date)); let n = 0;
      offEntries().forEach(e => { if (!have.has(e.date)) { db.put('absenz', { date: e.date, art: 'ferien', halb: e.h < 4 }); have.add(e.date); } db.del(e.id); n++; });
      if (abgleich) abgleich.diff = abgleich.diff.filter(x => !(x.o === 0)); toast(`${n} entrées enlevées · notées comme ferien`); ctx.render();
    },
    bgDel(el, ctx) { const b = { ...(db.single('bg') || {}) }; delete b[el.dataset.sp]; db.putSingle('bg', b); ctx.render(); },
    syncNow(el, ctx) { db.sync().then(() => { toast(db.status.error ? 'erreur de synchro : ' + db.status.error : 'synchronisé ✿'); ctx.render(); }); },
    logout(el, ctx) { if (confirm('te déconnecter de cet appareil ?')) db.logout().then(() => location.reload()); },
    setTheme(el, ctx) { local.set('theme', el.dataset.v); applyTheme(); ctx.render(); },
    workDevice(el, ctx) { local.set('workDevice', el.checked); ctx.render(); },
    stdReset(el, ctx) { if (confirm('remettre le modèle de départ ?')) { M.saveSettings({ rennVorlage: null }); ctx.render(); } },
    backup() { download(`centrale-sauvegarde-${iso(today())}.json`, db.exportAll(), 'application/json'); },
  },
  forms: {
    nachSave(form, ctx) {
      const list = form.t.value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(x => x.length >= 4 && x[3])
        .map(([bz, o, ld, t, vo]) => ({ bezug: ['onreg', 'woche'].includes(bz.toLowerCase()) ? bz.toLowerCase() : 'rennen', offset: parseInt(o) || 0, lead: ld === '' ? 14 : parseInt(ld) || 0, title: t, vorOrt: /vor/i.test(vo || '') }));
      M.saveSettings({ rennVorlage: list }); const n = M.ensureAfterTasks(); toast(`gespeichert${n ? ` · ${n} aufgaben erstellt` : ''}`); ctx.render();
    },
    targets(form, ctx) {
      const w = parseDuration(form.week.value), d = parseDuration(form.day.value);
      if (!(w > 0) || !(d > 0)) return toast('nombre non valide');
      M.saveSettings({ weekTarget: w, dayTarget: d }); toast('enregistré'); ctx.render();
    },
  },
  changes: {
    bgVeil(el, ctx) { const b = { ...(db.single('bg') || {}) }, sp = el.dataset.sp; b[sp] = { ...(b[sp] || {}), veil: el.value }; db.putSingle('bg', b); ctx.render(); },
  },
  files: {
    async tideImport(file, ctx) {
      let J; try { J = JSON.parse(await file.text()); } catch { return toast('fichier illisible'); }
      if (J?.type !== 'tide-import') return toast('ce n’est pas un fichier tide-import.json');
      const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const words = x => norm(x).split(/[^a-z0-9]+/).filter(w => w.length > 3);
      const ids = {}, c = { e: 0, m: 0, t: 0, w: 0 }, projs = M.odooProjects();
      const used = new Set(M.events().map(e => e.color));
      (J.events || []).forEach(x => {
        const w = words(x.name), same = e => words(e.name).some(y => w.some(v => v.slice(0, 5) === y.slice(0, 5)));
        let old = M.events().find(e => e.date === x.date && same(e));
        const moved = !old && x.alt && M.events().find(e => e.date === x.alt && same(e)); // date changée : on déplace l'event et ses einsätze
        if (moved) {
          old = { ...moved, date: x.date, ms: (moved.ms || []).map(m => m.date === x.alt ? { ...m, date: x.date } : m) };
          db.all('einsatz').filter(e => e.event === moved.id && e.date === x.alt).forEach(e => db.put('einsatz', { ...e, date: x.date }));
        }
        const serie = x.serie ? db.all('serie').find(s => norm(s.name).includes(norm(x.serie)))?.id || null : null;
        const coll = x.mine === false ? { mine: false, kollege: x.kollege || '' } : {};
        if (old && x.mine === false) db.all('einsatz').filter(e => e.event === old.id).forEach(e => db.del(e.id)); // course rendue à un·e collègue
        if (old) { db.put('event', { ...old, ...coll, serie: old.serie || serie, ort: old.ort || x.ort || '', notes: old.notes ? (x.notes && !old.notes.includes(x.notes.slice(0, 40)) ? old.notes + '\n\n' + x.notes : old.notes) : (x.notes || '') }); ids[x.k] = old.id; c.m++; return; }
        const y = x.date.slice(0, 4), odoo = projs.find(p => p.endsWith(y) && w.filter(v => norm(p).includes(v)).length >= Math.min(2, w.length)) || '';
        const color = EVENT_COLORS.find(k => !used.has(k)) || EVENT_COLORS[c.e % EVENT_COLORS.length]; used.add(color);
        ids[x.k] = db.put('event', { name: x.name, ort: x.ort || '', date: x.date, rolle: 'EL', color, odoo, ms: [{ label: 'vor ort', date: x.date }], notes: x.notes || '', mine: true, serie, ...coll, links: [], kontakte: [] }); c.e++;
      });
      (J.tasks || []).forEach(t => {
        const ev = ids[t.event]; if (!ev) return;
        if (M.tasks().some(x => x.event === ev && norm(x.title) === norm(t.title))) return;
        db.put('task', { title: t.title, event: ev, project: db.get(ev)?.odoo || '', due: t.due || null, prio: 'normal', rec: null, vorOrt: false, done: false, nr: M.nextNr(), created: iso(today()) }); c.t++;
      });
      (J.einsaetze || []).forEach(x => {
        const w = words(x.name), ev = x.event ? ids[x.event] : M.events().find(e => (e.date === x.date || (e.dateEnd && e.date <= x.date && x.date <= e.dateEnd) || (x.first && e.date === x.first)) && words(e.name).some(y => w.some(v => v.slice(0, 5) === y.slice(0, 5))))?.id;
        if (db.all('einsatz').some(e => e.date === x.date && (ev ? e.event === ev : words(e.name || '').some(y => w.includes(y))))) return;
        const loose = ev && db.all('einsatz').find(e => e.date === x.date && !e.event && words(e.name || '').some(y => w.some(v => v.slice(0, 5) === y.slice(0, 5))));
        if (loose) { db.put('einsatz', { ...loose, event: ev, name: '' }); return; } // einsatz déjà saisi sans event → rattaché
        db.put('einsatz', { event: ev || null, name: ev ? '' : x.name, ort: x.ort || '', date: x.date, rolle: x.rolle, dauer: x.dauer || 'ganz', anreise: !!x.anreise, feiertag: !!x.feiertag, payMonth: null, betragFix: x.betragFix ?? null }); c.x = (c.x || 0) + 1;
      });
      (J.wiki || []).forEach(x => { if (db.all('wseite').some(p => norm(p.title) === norm(x.title))) return; db.put('wseite', { ...x, updated: iso(today()), unread: false }); c.w++; });
      toast(`importé : ${c.e} events (+ ${c.m} déjà là, complétés) · ${c.t} aufgaben · ${c.x || 0} einsätze · ${c.w} fiches wiki`, 6000); ctx.render();
    },
    async bgPhoto(file, ctx, _f, el) {
      const sp = el?.dataset.sp || 'work';
      let img;
      try { img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(file); }); }
      catch { return toast(/hei[cf]/i.test(file.name + file.type) ? 'photo iphone (heic) illisible ici : envoie-la en jpg (capture d’écran ou « exporter »)' : 'cette image ne peut pas être lue', 6000); }
      const k = Math.min(1, 1280 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const b = { ...(db.single('bg') || {}) }; b[sp] = { ...(b[sp] || {}), img: c.toDataURL('image/jpeg', .7) };
      db.putSingle('bg', b); toast('photo enregistrée ✿'); ctx.render();
    },
    async importProjects(file, ctx) {
      try {
        const rows = await readSheet(file);
        const col = ['Anzeigename', 'Name', 'Projekt', 'Display Name'].find(c => rows[0] && c in rows[0]);
        if (!col) return toast('colonne du nom de projet introuvable');
        const list = filterProjects(rows.map(r => r[col]));
        M.saveSettings({ odooProjects: list }); toast(`${list.length} projets importés`); ctx.render();
      } catch (e) { toast('import impossible : ' + e.message); }
    },
    async importTasks(file, ctx) {
      try {
        const rows = await readSheet(file);
        const titles = [...new Set(rows.map(r => String(r.Titel || r.Name || '').trim()))]
          .filter(t => /^(SSM|EO\/SSM):/.test(t) || t === 'DS intern');
        const order = t => { const i = DEFAULT_TASKS.indexOf(t); return i < 0 ? 99 : i; };
        const list = titles.sort((a, b) => order(a) - order(b) || a.localeCompare(b));
        if (!list.length) return toast('aucune aufgabe ssm trouvée');
        // ids des tâches par projet (colonne « ID » de l'export) — compact : { titles, p: { projet: [id par titre] } }
        // seulement les projets gardés (intern + 2026 et après). id externe « __export__.project_task_54252_… » → 54252
        const idCol = ['ID', 'Externe ID', 'Datenbank-ID', 'id'].find(c => c in rows[0]), pCol = ['Projekt', 'Project'].find(c => c in rows[0]);
        const keep = new Set(filterProjects(rows.map(r => r[pCol])));
        const p = {}; let n = 0;
        if (idCol && pCol) rows.forEach(r => {
          const t = String(r.Titel || r.Name || '').trim(), pr = String(r[pCol] || '').trim(), raw = String(r[idCol] || '').trim(), i = list.indexOf(t);
          const id = (raw.match(/^\d+$/) || raw.match(/project_task_(\d+)/) || [])[1] || (/^\d+$/.test(raw) ? raw : null);
          if (i < 0 || !keep.has(pr) || !id) return;
          (p[pr] = p[pr] || Array(list.length).fill(0))[i] = +id; n++;
        });
        // on complète ce qui est déjà connu (un export de quelques projets ne fait rien perdre)
        const old = M.settings().taskIdx, all = [...new Set([...(M.settings().odooTasks || []), ...list])].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
        const map = {};
        if (old) Object.entries(old.p).forEach(([pr, ids]) => ids.forEach((id, i) => { if (id) (map[pr] = map[pr] || {})[old.titles[i]] = id; }));
        Object.entries(p).forEach(([pr, ids]) => ids.forEach((id, i) => { if (id) (map[pr] = map[pr] || {})[list[i]] = id; }));
        const merged = Object.fromEntries(Object.entries(map).map(([pr, m]) => [pr, all.map(t => m[t] || 0)]));
        M.saveSettings({ odooTasks: all, ...(n ? { taskIdx: { titles: all, p: merged }, taskIds: null } : {}) });
        toast(n ? `${n} ids importés pour ${Object.keys(p).length} projet(s) ✓` : 'pas de colonne « ID » dans ce fichier : dans odoo, ajoute le champ « ID » à l’export (avec titel et projekt)', 9000); ctx.render();
      } catch (e) { toast('import impossible : ' + e.message); }
    },
    async importHours(file, ctx) {
      // von / bis d'odoo : « 08:15 », 8.25 (heures) ou fraction de jour excel
      const hm = v => { if (v == null || v === '') return null; if (typeof v === 'string' && /\d:\d/.test(v)) return v.trim().slice(0, 5).padStart(5, '0'); let n = parseFloat(String(v).replace(',', '.')); if (isNaN(n)) return null; if (n < 1 && n > 0) n *= 24; const m = Math.round(n * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
      try {
        const rows = await readSheet(file);
        if (!rows.length || !('Menge' in rows[0]) || !('Datum' in rows[0])) return toast('colonnes datum / menge introuvables');
        // une ligne odoo est « déjà là » si tide a une entrée du même jour, même projet, même tâche, ±1 min (chaque entrée ne sert qu'une fois)
        const pool = {}; M.entries().forEach(e => { (pool[e.date] = pool[e.date] || []).push({ p: M.projectOf(e), t: e.task, h: e.h, e }); });
        const odooDay = {}; let added = 0, skipped = 0, off = 0, timed = 0;
        rows.forEach(r => {
          const date = toIso(r.Datum), h = parseFloat(String(r.Menge).replace(',', '.'));
          if (!date || !(h > 0)) return;
          if (/time off|abwesenheit/i.test(`${r.Aufgabe} ${r.Beschreibung}`)) { off++; return; } // absences : pas des heures travaillées
          const e = { date, project: String(r.Projekt || '').trim(), task: String(r.Aufgabe || '').trim(), desc: String(r.Beschreibung || '').trim(), h: Math.round(h * 60) / 60, von: hm(r.Von), bis: hm(r.Bis) };
          odooDay[date] = (odooDay[date] || 0) + e.h;
          const list = pool[date] || [], i = list.findIndex(x => x.p === e.project && x.t === e.task && Math.abs(x.h - e.h) < .02);
          if (i >= 0) { const x = list.splice(i, 1)[0].e, fix = {}; if (!x.von && e.von) { fix.von = e.von; fix.bis = e.bis; timed++; } if (x.h !== e.h) fix.h = e.h; if (Object.keys(fix).length) db.put('entry', { ...x, ...fix }); skipped++; return; } // déjà là : on reprend l'horaire d'odoo s'il manque
          db.put('entry', { ...e, event: M.eventForProject(e.project)?.id || null, exported: true }); added++;
        });
        // comparaison jour par jour sur la période du fichier (après l'ajout)
        const days = Object.keys(odooDay).sort(), tideDay = {};
        M.entries().forEach(e => { if (days.length && e.date >= days[0] && e.date <= days[days.length - 1]) tideDay[e.date] = (tideDay[e.date] || 0) + e.h; });
        abgleich = { added, skipped, off, from: days[0], to: days[days.length - 1], diff: [...new Set([...days, ...Object.keys(tideDay)])].sort().map(d => ({ d, o: odooDay[d] || 0, t: tideDay[d] || 0 })).filter(x => Math.abs(x.o - x.t) > .02) };
        toast(`${added} heures ajoutées · ${skipped} déjà là${timed ? ` · ${timed} horaires complétés` : ''}${off ? ` · ${off} absences ignorées` : ''}`, 7000); ctx.render();
      } catch (e) { toast('import impossible : ' + e.message); }
    },
    async restore(file, ctx) {
      if (!confirm('restaurer cette sauvegarde ? les données actuelles avec le même identifiant seront remplacées.')) return;
      try { const n = db.importAll(await file.text()); toast(`${n} éléments restaurés`); ctx.render(); }
      catch (e) { toast('fichier non valide'); }
    },
  },
};
