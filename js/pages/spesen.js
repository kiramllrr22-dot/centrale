// spesen : ticket fotografieren → lesen → prüfen → formular datasport (.xlsx) + belege drucken
import * as db from '../db.js';
import * as M from '../model.js';
import { $, esc, fmt, todayIso, toast, download } from '../util.js';
import { shrink, ocr, parse, readPdf } from '../ocr.js';

const KATS = [['reise', 'reisespesen', 'Reisespesen'], ['verpflegung', 'verpflegung', 'Verpflegungsspesen'], ['uebernachtung', 'übernachtung', 'Uebernachtungsspesen'], ['diverse', 'diverse', 'Diverse Spesen']];
const katLabel = k => (KATS.find(x => x[0] === k) || KATS[3])[1];
const ui = { month: todayIso().slice(0, 7), draft: null, busy: null, print: false };
const de = d => d ? d.split('-').reverse().join('.') : '';
const chf = n => (Math.round((+n || 0) * 100) / 100).toFixed(2);
const cfg = () => ({ name: '', nr: '', ...(M.settings().spesen || {}) });

const spesen = () => db.all('spese').filter(s => s.date?.startsWith(ui.month)).sort((a, b) => a.date.localeCompare(b.date));
const kms = () => db.all('km').filter(s => s.date?.startsWith(ui.month)).sort((a, b) => a.date.localeCompare(b.date));
function nearestEvent(date) {
  const evs = M.events().filter(e => e.date);
  return evs.sort((a, b) => Math.abs(new Date(a.date) - new Date(date)) - Math.abs(new Date(b.date) - new Date(date)))[0] || null;
}

/* ---------- excel ---------- */
let excelP = null;
const loadExcel = () => excelP ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/lib/exceljs.min.js'; s.onload = () => res(window.ExcelJS); s.onerror = rej; document.head.appendChild(s); });
const b64ToBuf = b => Uint8Array.from(atob(b), c => c.charCodeAt(0)).buffer;
const bufToB64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };

// ligne du formulaire où va un ticket (même ordre que buildXlsx)
const zeileOf = (s, list) => { const rows = list.filter(x => !x.ohneBeleg && x.kategorie === s.kategorie), i = rows.indexOf(s); return i < 0 || i > 21 ? null : (s.kategorie === 'diverse' ? 12 : 11) + i; };

async function buildXlsx() {
  const v = db.single('vorlage'); if (!v.b64) throw new Error('vorlage fehlt');
  const ExcelJS = await loadExcel(), wb = new ExcelJS.Workbook();
  await wb.xlsx.load(b64ToBuf(v.b64));
  const ws = n => wb.getWorksheet(n);
  const res = (sheet, addr, val) => { const c = sheet.getCell(addr); c.value = c.formula ? { formula: c.formula, result: val } : val; };
  const list = spesen(), c = cfg(), totals = {};
  const [y, m] = ui.month.split('-');
  const z = ws('Zusammenzug');
  z.getCell('B10').value = c.name; z.getCell('B11').value = c.nr;
  z.getCell('B12').value = new Date(+y, +m - 1, 1).toLocaleDateString('de-CH', { month: 'long', year: 'numeric' });
  z.getCell('B13').value = new Date().toLocaleDateString('de-CH');
  const over = [];
  KATS.forEach(([k, , sheetName]) => {
    const sh = ws(sheetName), first = k === 'diverse' ? 12 : 11, last = first + 21;
    const rows = list.filter(s => !s.ohneBeleg && s.kategorie === k);
    if (rows.length > 22) over.push(sheetName);
    let eur = 0, ch = 0;
    rows.slice(0, 22).forEach((s, i) => {
      const r = first + i;
      sh.getCell('A' + r).value = s.lieferant || '';
      sh.getCell('B' + r).value = [de(s.date), s.anlass].filter(Boolean).join(' · ');
      if (s.currency === 'EUR') { sh.getCell('C' + r).value = +s.betrag; eur += +s.betrag; } else { sh.getCell('D' + r).value = +s.betrag; ch += +s.betrag; }
    });
    res(sh, 'C' + (last + 1), eur); res(sh, 'D' + (last + 1), ch); totals[k] = { eur, ch };
  });
  const zRow = { reise: 18, verpflegung: 20, uebernachtung: 21, diverse: 22 };
  Object.entries(zRow).forEach(([k, r]) => { res(z, 'C' + r, totals[k].eur); res(z, 'E' + r, totals[k].ch); });
  res(z, 'C23', Object.values(totals).reduce((a, t) => a + t.eur, 0)); res(z, 'E23', Object.values(totals).reduce((a, t) => a + t.ch, 0));
  const km = kms().slice(0, 4); let kmSum = 0;
  km.forEach((k, i) => { const r = 29 + i; z.getCell('A' + r).value = k.strecke; z.getCell('B' + r).value = de(k.date); z.getCell('C' + r).value = +k.km; kmSum += +k.km; });
  const rate = +z.getCell('D33').value || 0.7;
  res(z, 'C33', kmSum); res(z, 'E33', Math.round(kmSum * rate * 100) / 100);
  const ob = list.filter(s => s.ohneBeleg).slice(0, 3); let obE = 0, obC = 0;
  ob.forEach((s, i) => { const r = 37 + i; z.getCell('A' + r).value = [s.lieferant, s.anlass].filter(Boolean).join(' · ');
    if (s.currency === 'EUR') { z.getCell('C' + r).value = +s.betrag; obE += +s.betrag; } else { z.getCell('E' + r).value = +s.betrag; obC += +s.betrag; } });
  res(z, 'C40', obE); res(z, 'E40', obC);
  // feuille d'aide : chaque ticket avec sa photo et l'endroit où il va (blatt + zeile)
  const bl = list.filter(s => s.beleg && !s.ohneBeleg);
  if (bl.length) {
    const h = wb.addWorksheet('Belege (Hilfe)');
    h.columns = [{ header: 'Nr', width: 5 }, { header: 'Blatt', width: 14 }, { header: 'Zeile', width: 7 }, { header: 'Datum', width: 11 }, { header: 'Lieferant', width: 22 }, { header: 'Betrag', width: 11 }, { header: 'Beleg', width: 30 }];
    h.getRow(1).font = { bold: true };
    bl.forEach((s, i) => {
      const r = i + 2, sheet = KATS.find(k => k[0] === s.kategorie)?.[2] || '';
      h.addRow([i + 1, sheet, zeileOf(s, list) ?? '—', de(s.date), s.lieferant || '', `${(+s.betrag).toFixed(2)} ${s.currency}`]);
      h.getRow(r).height = 165; h.getRow(r).alignment = { vertical: 'top' };
      const img = wb.addImage({ base64: s.beleg, extension: 'jpeg' });
      h.addImage(img, { tl: { col: 6, row: r - 1 }, ext: { width: 160, height: 215 } });
    });
  }
  wb.calcProperties.fullCalcOnLoad = true;
  const buf = await wb.xlsx.writeBuffer();
  return { buf, over, tooMany: kms().length > 4 || list.filter(s => s.ohneBeleg).length > 3 };
}

/* ---------- vues ---------- */
function draftForm() {
  const d = ui.draft, evs = M.events();
  return `<form class="card add" data-form="saveSpese">
    <h2 class="sec" style="margin-top:0">${d.id ? 'spese bearbeiten' : 'neue spese'} ${d.ocrDone ? '<small>vom ticket gelesen — bitte prüfen</small>' : ''}</h2>
    <div class="spese-edit">${d.beleg ? `<img src="${d.beleg}" alt="beleg" class="beleg-big">` : ''}
    <div class="fgrid">
      <label>datum<input type="date" name="date" value="${esc(d.date || todayIso())}" required></label>
      <label>kategorie<select name="kategorie">${KATS.map(([k, l]) => `<option value="${k}" ${d.kategorie === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>lieferant / geschäft<input type="text" name="lieferant" value="${esc(d.lieferant || '')}"></label>
      <label>anlass<input type="text" name="anlass" list="anlassList" value="${esc(d.anlass || '')}"><datalist id="anlassList">${evs.map(e => `<option value="${esc(e.name)}">`).join('')}</datalist></label>
      <label>betrag<input type="text" name="betrag" inputmode="decimal" value="${d.betrag ?? ''}" required></label>
      <label>währung<select name="currency"><option ${d.currency !== 'EUR' ? 'selected' : ''}>CHF</option><option ${d.currency === 'EUR' ? 'selected' : ''}>EUR</option></select></label>
    </div></div>
    <label class="chk" style="margin-top:8px"><input type="checkbox" name="ohneBeleg" ${d.ohneBeleg ? 'checked' : ''}> ohne beleg (seite 1, max. 3)</label>
    <div class="dlg-actions"><button type="button" class="btn" data-act="cancelSpese">abbrechen</button><button class="btn primary">speichern</button></div>
  </form>`;
}

function printView(list) {
  return `<div class="print-belege"><h1 class="title">belege ${esc(ui.month)}</h1>${KATS.map(([k, l]) => {
    const rows = list.filter(s => s.kategorie === k && s.beleg && !s.ohneBeleg);
    return rows.length ? `<h2 class="sec">${l}</h2><div class="beleg-grid">${rows.map(s => `<figure><img src="${s.beleg}" alt=""><figcaption><b>${l.split(' ')[0]} · zeile ${zeileOf(s, list) ?? '—'}</b><br>${fmt(s.date)} · ${esc(s.lieferant)} · ${chf(s.betrag)} ${s.currency}</figcaption></figure>`).join('')}</div>` : '';
  }).join('')}<p class="no-print"><button class="btn" data-act="closePrint">zurück</button></p></div>`;
}

export default {
  render() {
    const list = spesen(), km = kms(), c = cfg(), hasV = !!db.single('vorlage').b64;
    if (ui.print) return printView(list);
    const tot = KATS.map(([k, l]) => { const r = list.filter(s => s.kategorie === k && !s.ohneBeleg); return { k, l, n: r.length, chf: r.filter(s => s.currency !== 'EUR').reduce((a, s) => a + +s.betrag, 0), eur: r.filter(s => s.currency === 'EUR').reduce((a, s) => a + +s.betrag, 0) }; });
    const kmSum = km.reduce((a, k) => a + +k.km, 0);
    return `<h1 class="title">spesen</h1><p class="subtitle">ticket fotografieren, prüfen, formular herunterladen</p>
    ${!hasV || !c.name ? `<p class="hint">einmalig : unten unter « einstellungen » deinen namen und die excel-vorlage eintragen.</p>` : ''}
    <div class="weeknav"><label class="chk">periode <input type="month" data-change-month value="${ui.month}" aria-label="periode"></label></div>

    ${ui.draft ? draftForm() : `<div class="card spese-add">
      <label class="btn primary file big">📷 ticket fotografieren<input type="file" accept="image/*" capture="environment" data-change="ticket" hidden></label>
      <label class="btn file big">📄 bild oder pdf hochladen<input type="file" accept="image/*,application/pdf,.pdf" data-change="ticket" hidden></label>
      <button class="btn" data-act="manualSpese">ohne foto erfassen</button>
      ${ui.busy ? `<p class="muted">${esc(ui.busy)}</p>` : ''}
    </div>`}

    <div class="grid" style="margin-top:14px">${tot.map(t => `<div class="card"><div class="stat num">${chf(t.chf)}</div><div class="stat-label">${t.l} · ${String(t.n).padStart(2, '0')} belege${t.eur ? ` · eur ${chf(t.eur)}` : ''}</div></div>`).join('')}
      <div class="card"><div class="stat num">${kmSum}</div><div class="stat-label">km privatfahrzeug</div></div></div>

    <h2 class="sec">belege ${esc(ui.month)}</h2>
    <div class="card" style="padding:6px 10px;overflow-x:auto">${list.length ? `<table class="entries"><tr><th></th><th>datum</th><th>kategorie</th><th>lieferant</th><th>anlass</th><th>betrag</th><th></th></tr>
      ${list.map(s => `<tr><td>${s.beleg ? `<img src="${s.beleg}" alt="" class="beleg-thumb">` : s.ohneBeleg ? '<span class="tag jaune">ohne</span>' : ''}</td><td class="num">${fmt(s.date)}</td><td>${katLabel(s.kategorie)}</td><td>${esc(s.lieferant)}</td><td>${esc(s.anlass)}</td><td class="num">${chf(s.betrag)} ${s.currency === 'EUR' ? 'eur' : ''}</td>
        <td style="white-space:nowrap"><button class="ico" data-act="editSpese" data-id="${s.id}" aria-label="bearbeiten">✎</button><button class="ico" data-act="delSpese" data-id="${s.id}" aria-label="löschen">✕</button></td></tr>`).join('')}</table>` : '<p class="muted">noch keine belege in dieser periode.</p>'}</div>

    <h2 class="sec">privatfahrzeug <small>max. 4 fahrten · bewilligung nötig</small></h2>
    <form class="card add" data-form="addKm"><div class="add-row"><input type="text" name="strecke" placeholder="strecke, z.b. neuchâtel – genève" required><input type="date" name="date" value="${todayIso()}" required><input type="text" name="km" placeholder="km" inputmode="numeric" required style="max-width:100px"><button class="btn primary">+</button></div>
      ${km.map(k => `<div class="term"><span class="num muted">${fmt(k.date)}</span><span>${esc(k.strecke)} · ${k.km} km</span><button type="button" class="ico" data-act="delKm" data-id="${k.id}" aria-label="löschen">✕</button></div>`).join('')}</form>

    <div class="export-row">
      <button class="btn primary" data-act="exportXlsx" ${hasV && list.length + km.length ? '' : 'disabled'}>formular herunterladen (.xlsx)</button>
      <button class="btn" data-act="printBelege" ${list.some(s => s.beleg) ? '' : 'disabled'}>belege drucken / pdf</button>
    </div>
    <p class="muted" style="font-size:.85rem">die originalbelege bleiben pflicht : auf a4 kleben und mit dem formular abgeben.</p>

    <details class="card" style="margin-top:14px"><summary>einstellungen</summary>
      <form data-form="spesenCfg" class="fgrid" style="margin-top:10px"><label>mitarbeiter/in<input type="text" name="name" value="${esc(c.name)}"></label><label>mitarbeiter nr.<input type="text" name="nr" value="${esc(c.nr)}"></label>
        <div style="align-self:end"><button class="btn primary">speichern</button></div></form>
      <p style="margin-top:12px">${hasV ? '✓ vorlage gespeichert' : '<span class="warn">noch keine vorlage</span>'} · <label class="btn small file">vorlage (.xlsx) hochladen<input type="file" accept=".xlsx" data-change="vorlage" hidden></label></p>
    </details>`;
  },
  actions: {
    manualSpese(el, ctx) { const e = nearestEvent(todayIso()); ui.draft = { anlass: e?.name || '', currency: 'CHF', kategorie: 'verpflegung' }; ctx.render(); },
    cancelSpese(el, ctx) { ui.draft = null; ctx.render(); },
    editSpese(el, ctx) { ui.draft = { ...db.get(el.dataset.id) }; ctx.render(); window.scrollTo(0, 0); },
    delSpese(el, ctx) { if (confirm('beleg löschen ?')) { db.del(el.dataset.id); ctx.render(); } },
    delKm(el, ctx) { db.del(el.dataset.id); ctx.render(); },
    printBelege(el, ctx) { ui.print = true; ctx.render(); setTimeout(() => window.print(), 300); },
    closePrint(el, ctx) { ui.print = false; ctx.render(); },
    async exportXlsx(el, ctx) {
      try {
        el.disabled = true; toast('formular wird erstellt …');
        const { buf, over, tooMany } = await buildXlsx();
        download(`spesen-${ui.month}.xlsx`, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        if (over.length || tooMany) toast('achtung : zu viele zeilen — nicht alles passt ins formular');
        else toast('formular heruntergeladen ✿');
      } catch (e) { toast(e.message === 'vorlage fehlt' ? 'zuerst die vorlage hochladen (einstellungen)' : 'fehler : ' + e.message); }
      finally { el.disabled = false; }
    },
  },
  forms: {
    saveSpese(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), b = parseFloat(String(v.betrag).replace(/['’ ]/g, '').replace(',', '.'));
      if (!(b > 0)) return toast('betrag fehlt');
      const d = ui.draft, ev = M.events().find(e => e.name === v.anlass.trim());
      db.put('spese', { ...d, ocrDone: undefined, date: v.date, kategorie: v.kategorie, lieferant: v.lieferant.trim(), anlass: v.anlass.trim(), event: ev?.id || null, betrag: b, currency: v.currency, ohneBeleg: !!v.ohneBeleg });
      ui.month = v.date.slice(0, 7); ui.draft = null; toast('gespeichert'); ctx.render();
    },
    addKm(form, ctx) {
      const v = Object.fromEntries(new FormData(form)), km = parseFloat(String(v.km).replace(',', '.'));
      if (!(km > 0)) return toast('km fehlt');
      db.put('km', { strecke: v.strecke.trim(), date: v.date, km }); ctx.render();
    },
    spesenCfg(form, ctx) { const v = Object.fromEntries(new FormData(form)); M.saveSettings({ spesen: { ...cfg(), name: v.name.trim(), nr: v.nr.trim() } }); toast('gespeichert'); ctx.render(); },
  },
  files: {
    async ticket(file, ctx) {
      try {
        ui.busy = 'datei wird vorbereitet …'; ctx.render();
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        let big, small, pdfText = '';
        if (isPdf) ({ big, small, text: pdfText } = await readPdf(file));
        else { big = await shrink(file, 1600, .85); small = await shrink(file, 900, .6); }
        const e0 = nearestEvent(todayIso());
        ui.draft = { beleg: small, anlass: e0?.name || '', currency: 'CHF', kategorie: 'diverse' };
        try {
          ui.busy = 'ticket wird gelesen … (beim ersten mal ca. 30 sek.)'; ctx.render();
          const text = pdfText.length > 20 ? pdfText : await ocr(big, p => { const el = $('.spese-add .muted'); if (el) el.textContent = `ticket wird gelesen … ${Math.round(p * 100)} %`; });
          const r = parse(text);
          const ev = r.date ? nearestEvent(r.date) : e0;
          Object.assign(ui.draft, { date: r.date || todayIso(), betrag: r.amount ?? '', currency: r.currency, lieferant: r.lieferant, kategorie: r.kategorie, anlass: ev?.name || ui.draft.anlass, ocrDone: true });
        } catch { toast('lesen nicht möglich — bitte von hand ausfüllen'); }
      } catch (e) { toast('datei konnte nicht geöffnet werden'); }
      ui.busy = null; ctx.render();
    },
    async vorlage(file, ctx) {
      try {
        const buf = await file.arrayBuffer(); const ExcelJS = await loadExcel(), wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
        if (!wb.getWorksheet('Zusammenzug') || !wb.getWorksheet('Reisespesen')) return toast('das ist nicht das spesenformular');
        db.putSingle('vorlage', { b64: bufToB64(buf), name: file.name }); toast('vorlage gespeichert ✿'); ctx.render();
      } catch (e) { toast('vorlage nicht lesbar : ' + e.message); }
    },
  },
  changes: {},
};

// sélecteur de période (input month hors formulaire)
document.addEventListener('change', e => { if (e.target.matches?.('[data-change-month]')) { ui.month = e.target.value || todayIso().slice(0, 7); document.dispatchEvent(new CustomEvent('centrale:render')); } });
