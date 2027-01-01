// lecture d'un ticket dans le navigateur (tesseract.js, gratuit, rien n'est envoyé à un service d'ia)
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js';
let workerP = null;

// image réduite (pour l'ocr et pour garder une copie légère du ticket)
export async function shrink(file, max = 1400, q = .8) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  return c.toDataURL('image/jpeg', q);
}

function worker(onProgress = () => { }) {
  if (!workerP) { workerP = import(TESS).then(T => (T.default || T).createWorker('deu+fra+ita', 1, { logger: m => m.status === 'recognizing text' && onProgress(m.progress) })); workerP.catch(() => { workerP = null; }); }
  return workerP;
}
// lignes avec la position de chaque mot (tableaux : heures de départ dans tools/startzeit.js)
export async function ocrLines(dataUrl) { const { data } = await (await worker()).recognize(dataUrl); return data.lines || []; }

// mots éparpillés (emballage, page de boutique) : [{ t, conf, x0, y0, x1, y1 }]
export async function ocrWords(image) {
  const w = await worker(); await w.setParameters({ tessedit_pageseg_mode: '11' });
  try { const { data } = await w.recognize(image); return (data.words || []).map(p => ({ t: p.text, conf: p.confidence, ...p.bbox })); }
  finally { await w.setParameters({ tessedit_pageseg_mode: '6' }); } // valeur de départ de tesseract.js
}

export async function ocr(dataUrl, onProgress = () => { }) {
  const w = await worker(onProgress);
  const { data } = await w.recognize(dataUrl);
  return data.text || '';
}

const KAT = [
  ['uebernachtung', /hotel|ibis|motel|übernacht|uebernacht|nuit|nuitée|chambre|zimmer|b&b|airbnb|logement/i],
  ['reise', /sbb|cff|ffs|bahn|zug|billet|ticket|taxi|uber|benzin|diesel|tank|shell|avia|esso|bp |migrol|socar|tamoil|parking|parkhaus|vignette|maut|péage|bus|tram/i],
  ['verpflegung', /restaurant|café|cafe|bistro|bar |pizz|kebab|burger|mcdonald|coop|migros|denner|lidl|aldi|spar|bäck|boulang|kiosk|k kiosk|avec|selecta|menu|essen|repas/i],
];
// devine date, montant, monnaie, commerce et catégorie depuis le texte lu
export function parse(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const num = s => parseFloat(s.replace(/['’ ]/g, '').replace(',', '.'));
  const AMT = /(\d{1,4}(?:['’ ]\d{3})*[.,]\d{2})(?!\d)/g;
  let amount = null;
  const key = /(total|summe|gesamt|betrag|zu zahlen|zahlung|bezahlt|bar|karte|montant|à payer|a payer|totale|importo)/i;
  for (let i = lines.length - 1; i >= 0 && amount === null; i--) {
    if (key.test(lines[i])) { const m = [...lines[i].matchAll(AMT)]; if (m.length) amount = num(m[m.length - 1][1]); }
  }
  if (amount === null) { const all = [...text.matchAll(AMT)].map(m => num(m[1])).filter(n => n > 0 && n < 5000); if (all.length) amount = Math.max(...all); }
  let date = null; const dm = text.match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4}|\d{2})(?!\d)/);
  if (dm) { let y = +dm[3]; if (y < 100) y += 2000; const m = +dm[2], d = +dm[1]; if (m >= 1 && m <= 12 && d >= 1 && d <= 31) date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  const currency = /\b(eur|euro)\b|€/i.test(text) && !/\bchf\b|fr\./i.test(text) ? 'EUR' : 'CHF';
  const lieferant = (lines.find(l => /[a-zà-ü]{3,}/i.test(l) && !/^\d/.test(l)) || '').slice(0, 40);
  const kategorie = (KAT.find(([, re]) => re.test(text)) || ['diverse'])[0];
  return { amount, date, currency, lieferant, kategorie };
}

// pdf : texte direct si le pdf en contient, sinon image de la 1re page pour l'ocr
export async function readPdf(file) {
  const pdfjs = await import('./lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./lib/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await doc.getPage(1);
  const tc = await page.getTextContent();
  let text = '', lastY = null;
  tc.items.forEach(it => { const y = Math.round(it.transform[5]); if (lastY !== null && Math.abs(y - lastY) > 2) text += '\n'; else if (text) text += ' '; text += it.str; lastY = y; });
  const vp0 = page.getViewport({ scale: 1 }), scale = Math.min(3, 1600 / Math.max(vp0.width, vp0.height));
  const vp = page.getViewport({ scale }), c = document.createElement('canvas');
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  const big = c.toDataURL('image/jpeg', .85);
  const k = Math.min(1, 900 / Math.max(c.width, c.height)), s = document.createElement('canvas');
  s.width = Math.round(c.width * k); s.height = Math.round(c.height * k); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
  return { text: text.trim(), big, small: s.toDataURL('image/jpeg', .6) };
}
