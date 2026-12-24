// zeit → « freie tage » : import de l'export odoo des absences (hr.leave). rien n'est enregistré avant « übernehmen »
import * as db from '../db.js';
import * as M from '../model.js';
import { esc, fmt, iso, addDays, parseIso, hhmm, toast } from '../util.js';

const ART = ['ferien', 'krank', 'feiertag', 'kompensation'];
let imp = null; // lignes lues, en attente de contrôle : { von, bis, halbVon, halbBis, name, art, status ok|offen|weg, statusTxt, odoo, on }

const n1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
const tag = n => `${n1(n)} ${n === 1 ? 'tag' : 'tage'}`;
const kurz = d => fmt(d).slice(0, 5);
const span = r => r.von === r.bis ? fmt(r.von) : `${kurz(r.von)} – ${fmt(r.bis)}`;
// date excel (nombre), « 2026-01-31 … » ou « 31.01.2026 … » → 2026-01-31, sans décalage de fuseau
function datum(v) {
  if (typeof v === 'number' && v > 0) return new Date(Math.floor(v - 25569) * 864e5).toISOString().slice(0, 10);
  const s = String(v || '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[0];
  if ((m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
const artVon = t => /krank|unfall|sick/i.test(t) ? 'krank' : /komp|überst|überz/i.test(t) ? 'kompensation' : /feiertag/i.test(t) ? 'feiertag' : /ferien|urlaub|vacation/i.test(t) ? 'ferien' : '';
const statusVon = t => /^(genehmigt|bestätigt|approved|validated)$/i.test(t) ? 'ok' : /abgebrochen|abgelehnt|abgesagt|storniert|verweigert|nicht genehmigt|cancel|refus/i.test(t) ? 'weg' : 'offen';
const istHalb = t => !!t && !/ganz|full/i.test(t);

export function lesen(rows) {
  const out = []; let ohneDatum = 0;
  rows.forEach(r => {
    const s = k => String(r[k] ?? '').trim(), name = s('Abwesenheitsart');
    // « … des antrags » = jours demandés ; sinon début / fin avec heure
    const von = datum(r['Startdatum des Antrags']) || datum(r.Startdatum), bis = datum(r['Enddatum des Antrags']) || datum(r.Enddatum) || von;
    if (!von || bis < von) { if (name || von) ohneDatum++; return; }
    const art = artVon(name), status = statusVon(s('Status')), odoo = s('Requested Duration'), m = odoo.match(/^([\d.,]+)\s*(tag|day)/i), tage = m ? parseFloat(m[1].replace(',', '.')) : null;
    const halbVon = istHalb(s('Startdatum Typ')) || (von === bis && tage === .5);
    out.push({ von, bis, halbVon, halbBis: istHalb(s('Enddatum Typ')), name, art, status, statusTxt: s('Status'), odoo, tage, on: status === 'ok' && !!art });
  });
  return { rows: out.sort((a, b) => a.von.localeCompare(b.von)), ohneDatum };
}
// jours de chaque ligne : neu (à ajouter), da (déjà pareil dans tide), anders (déjà autre chose : jamais remplacé)
function rechnen(rows) {
  const abs = Object.fromEntries(M.absenzen().map(a => [a.date, a])), bleibt = new Set(), dazu = {};
  const jeTag = (r, fn) => { for (let d = r.von; d <= r.bis; d = iso(addDays(parseIso(d), 1))) { const f = M.feiertag(d); if (![0, 6].includes(parseIso(d).getDay()) && !(f && !f.halb)) fn(d, f); } };
  rows.filter(r => r.status !== 'weg').forEach(r => jeTag(r, d => bleibt.add(d)));
  return rows.map(r => {
    const x = { neu: [], da: [], anders: [], rest: [], summe: 0 };
    jeTag(r, (d, f) => {
      const halb = (d === r.von && r.halbVon) || (d === r.bis && r.halbBis) || (r.art === 'ferien' && !!f?.halb), a = abs[d] || dazu[d];
      x.summe += halb ? .5 : 1;
      if (r.status === 'weg') { if (abs[d] && abs[d].art === r.art && !bleibt.has(d)) x.rest.push(d); return; }
      if (!a) { const e = { date: d, art: r.art, halb }; x.neu.push(e); if (r.on) dazu[d] = e; }
      else if (a.art === r.art && !!a.halb === halb) x.da.push(d);
      else x.anders.push(`${kurz(d)} ${a.art}${a.halb ? ' ½' : ''}`);
    });
    return x;
  });
}
export function importBlock() {
  const knopf = '<div class="add-row" style="margin:10px 0"><label class="btn small file">absenzen aus odoo importieren<input type="file" accept=".xlsx,.xls,.csv" data-change="absImport" hidden></label></div>';
  if (!imp) return knopf;
  const R = rechnen(imp.rows), n = imp.rows.reduce((s, r, i) => s + (r.on ? R[i].neu.length : 0), 0);
  return `<div class="yc-panel" id="absImp"><b>absenzen aus odoo</b> <span class="muted">zuerst kontrollieren, noch ist nichts gespeichert</span>
    ${imp.rows.map((r, i) => {
      const x = R[i], weg = r.status === 'weg', info = [], warn = [];
      if (!weg) info.push(x.neu.length ? `${x.neu.length} × neu` : 'nichts neues'); if (x.da.length) info.push(`${x.da.length} × schon in tide`);
      if (r.odoo) info.push(`odoo : ${r.odoo}`);
      if (weg) info.push('wird nicht übernommen');
      if (r.status === 'offen') warn.push('noch nicht genehmigt');
      if (!weg && !r.art) warn.push('art wählen');
      if (!weg && r.tage != null && Math.abs(r.tage - x.summe) > .01) warn.push(`tide zählt ${tag(x.summe)}`);
      if (x.anders.length) warn.push(`bleibt wie in tide : ${x.anders.slice(0, 4).join(', ')}${x.anders.length > 4 ? ` +${x.anders.length - 4}` : ''}`);
      if (x.rest.length) warn.push(`steht noch in tide (${x.rest.length} × ab ${kurz(x.rest[0])}), im kalender löschen`);
      return `<div class="ai-row ${weg ? 'weg' : ''}"><input type="checkbox" data-change="absOn" data-i="${i}" ${r.on ? 'checked' : ''} ${weg || !r.art ? 'disabled' : ''} aria-label="${esc(r.name)} ${span(r)} übernehmen">
        <div><b class="num">${span(r)}</b> ${esc(r.name)} <span class="muted">· ${esc(r.statusTxt || 'ohne status')}</span>
          <div class="muted">${info.map(esc).join(' · ')}</div>${warn.length ? `<div class="warn">⚠ ${warn.map(esc).join(' · ')}</div>` : ''}</div>
        ${weg ? '' : `<select data-change="absArt" data-i="${i}" aria-label="art in tide">${r.art ? '' : '<option value="">art …</option>'}${ART.map(a => `<option ${a === r.art ? 'selected' : ''}>${a}</option>`).join('')}</select>`}</div>`;
    }).join('')}
    ${imp.ohneDatum ? `<p class="warn">⚠ ${imp.ohneDatum} zeile(n) ohne gültiges datum ausgelassen</p>` : ''}
    <div class="add-row"><button class="btn small primary" data-act="absOk" ${n ? '' : 'disabled'}>${n ? `${n} ${n === 1 ? 'tag' : 'tage'} übernehmen` : 'nichts zu übernehmen'}</button><button class="btn small" data-act="absWeg">abbrechen</button></div></div>`;
}
export const actions = {
  absWeg(el, ctx) { imp = null; ctx.render(); },
  absOk(el, ctx) {
    const vor = M.ueberSaldo(), R = rechnen(imp.rows); let n = 0;
    imp.rows.forEach((r, i) => { if (r.on) R[i].neu.forEach(e => { db.put('absenz', e); n++; }); });
    imp = null; const diff = vor == null ? 0 : M.ueberSaldo() - vor;
    toast(`${n} ${n === 1 ? 'tag' : 'tage'} eingetragen · saldo ${Math.abs(diff) < 1 / 120 ? 'unverändert' : (diff > 0 ? '+' : '−') + hhmm(Math.abs(diff))}`, 5000); ctx.render();
  },
};
export const changes = {
  absOn(el, ctx) { imp.rows[+el.dataset.i].on = el.checked; ctx.render(); },
  absArt(el, ctx) { const r = imp.rows[+el.dataset.i]; if (!r.art && el.value) r.on = r.status === 'ok'; r.art = el.value; ctx.render(); },
};
export const files = {
  async absImport(file, ctx) {
    try {
      const XLSX = await import('../lib/xlsx.mjs'), wb = XLSX.read(await file.arrayBuffer());
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      if (!rows.length || !('Abwesenheitsart' in rows[0]) || !['Startdatum', 'Startdatum des Antrags'].some(k => k in rows[0])) return toast('spalten « abwesenheitsart » / « startdatum » nicht gefunden', 5000);
      const L = lesen(rows); if (!L.rows.length) return toast('keine absenz mit datum gefunden');
      imp = L; ctx.render(); document.getElementById('absImp')?.scrollIntoView({ block: 'center' });
    } catch (e) { toast('import nicht möglich : ' + e.message); }
  },
};
