// réglages (en français) : compte, cet appareil, objectifs, listes odoo, sauvegarde
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, local, download, toast, iso, today, shortOdoo, shortTask, INTERN, DEFAULT_TASKS } from '../util.js';

const XLSX_URL = '../lib/xlsx.mjs'; // sheetjs 0.18.5, copie locale
async function readSheet(file) {
  const XLSX = await import(XLSX_URL);
  const wb = XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}
// garde « Datasport intern » + projets de 2025 et après, sans les « Datasport intern <année> »
export function filterProjects(names) {
  const out = new Set();
  names.forEach(n => {
    n = String(n || '').trim(); if (!n) return;
    if (/^datasport intern$/i.test(n)) return out.add(INTERN);
    if (/datasport intern\s+20\d\d$/i.test(n)) return;
    const y = +(n.match(/(20\d\d)\s*$/) || [])[1];
    if (y >= 2025) out.add(n);
  });
  return [...out].sort();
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
        <p class="muted" style="font-size:.88rem">ce réglage ne concerne que cet appareil.</p></section>

      <form class="card" data-form="targets"><h2 class="sec" style="margin-top:0">objectifs de temps</h2>
        <div class="fgrid"><label>heures par semaine<input type="text" name="week" value="${st.weekTarget}" inputmode="decimal"></label>
        <label>heures par jour<input type="text" name="day" value="${st.dayTarget}" inputmode="decimal"></label></div>
        <button class="btn primary" style="margin-top:10px">enregistrer</button></form>

      <section class="card"><h2 class="sec" style="margin-top:0">odoo <small>${st.odooProjects.length} projets · ${st.odooTasks.length} aufgaben</small></h2>
        <p class="muted" style="font-size:.9rem">dans odoo, exporte la liste des projets (project.project) et celle des aufgaben (project.task), puis choisis les fichiers ici. on garde seulement « Datasport intern » et les projets de 2025 et après.</p>
        <div class="add-row"><label class="btn file">importer les projets<input type="file" accept=".xlsx,.xls,.csv" data-change="importProjects" hidden></label>
        <label class="btn file">importer les aufgaben<input type="file" accept=".xlsx,.xls,.csv" data-change="importTasks" hidden></label></div>
        ${st.odooProjects.length ? `<details style="margin-top:10px"><summary>voir les projets (${st.odooProjects.length})</summary><ul class="plist">${st.odooProjects.map(p => `<li><b>${esc(shortOdoo(p))}</b> <span class="muted">${esc(p)}</span></li>`).join('')}</ul></details>` : ''}
        <details><summary>voir les aufgaben (${st.odooTasks.length})</summary><ul class="plist">${st.odooTasks.map(t => `<li><b>${esc(shortTask(t))}</b> <span class="muted">${esc(t)}</span></li>`).join('')}</ul></details>
      </section>

      <section class="card"><h2 class="sec" style="margin-top:0">sauvegarde</h2>
        <p class="muted" style="font-size:.9rem">un fichier avec toutes tes données, à garder de temps en temps (en plus de la synchro).</p>
        <div class="add-row"><button class="btn" data-act="backup">télécharger une sauvegarde</button>
        <label class="btn file">restaurer une sauvegarde<input type="file" accept=".json" data-change="restore" hidden></label></div></section>
    </div>`;
  },
  actions: {
    syncNow(el, ctx) { db.sync().then(() => { toast(db.status.error ? 'erreur de synchro : ' + db.status.error : 'synchronisé ✿'); ctx.render(); }); },
    logout(el, ctx) { if (confirm('te déconnecter de cet appareil ?')) db.logout().then(() => location.reload()); },
    workDevice(el, ctx) { local.set('workDevice', el.checked); ctx.render(); },
    backup() { download(`centrale-sauvegarde-${iso(today())}.json`, db.exportAll(), 'application/json'); },
  },
  forms: {
    targets(form, ctx) {
      const w = parseFloat(form.week.value.replace(',', '.')), d = parseFloat(form.day.value.replace(',', '.'));
      if (!(w > 0) || !(d > 0)) return toast('nombre non valide');
      M.saveSettings({ weekTarget: w, dayTarget: d }); toast('enregistré'); ctx.render();
    },
  },
  files: {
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
        M.saveSettings({ odooTasks: list }); toast(`${list.length} aufgaben importées`); ctx.render();
      } catch (e) { toast('import impossible : ' + e.message); }
    },
    async restore(file, ctx) {
      if (!confirm('restaurer cette sauvegarde ? les données actuelles avec le même identifiant seront remplacées.')) return;
      try { const n = db.importAll(await file.text()); toast(`${n} éléments restaurés`); ctx.render(); }
      catch (e) { toast('fichier non valide'); }
    },
  },
};
