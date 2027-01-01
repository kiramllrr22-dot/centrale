// détourage d'un objet dans le navigateur : rien n'est envoyé. modèle u²-net « p » (apache 2.0, 4,5 mo, js/lib/u2netp.onnx)
// lancé par onnxruntime-web (mit, via jsdelivr, gardé en cache par sw.js).
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const N = 320; // taille d'entrée du modèle
let motorP = null;
function motor() {
  if (!motorP) {
    motorP = import(ORT + 'ort.wasm.min.mjs').then(async ort => {
      ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1;
      return { ort, s: await ort.InferenceSession.create(new URL('./lib/u2netp.onnx', import.meta.url).href) };
    });
    motorP.catch(() => { motorP = null; });
  }
  return motorP;
}
export const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
// fichier image → canvas réduit (la transparence est gardée)
export async function aLienzo(file, max = 1600) {
  const u = URL.createObjectURL(file);
  try {
    const i = new Image(); await new Promise((ok, ko) => { i.onload = ok; i.onerror = ko; i.src = u; });
    const k = Math.min(1, max / Math.max(i.width, i.height)), c = lienzo(i.width * k, i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(u); }
}
export function girar(c) { const r = lienzo(c.height, c.width), x = r.getContext('2d'); x.translate(r.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); return r; }
export function corta(c, b) { const r = lienzo(b.w * c.width, b.h * c.height); r.getContext('2d').drawImage(c, -b.x * c.width, -b.y * c.height); return r; }

// enlève les bords vides ; null si presque rien n'est resté
function ajusta(c) {
  const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return n < w * h * .03 ? null : corta(c, { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h });
}
// au moins 0,5 % de vide : l'image arrive déjà sans fond (une photo n'en a jamais)
export function transparente(c) {
  const p = lienzo(60, 60), x = p.getContext('2d'); x.drawImage(c, 0, 0, 60, 60); let n = 0;
  for (let d = x.getImageData(0, 0, 60, 60).data, i = 3; i < d.length; i += 4) if (d[i] < 20) n++;
  return n > 18;
}
// canvas → objet seul sur fond transparent (ou null si rien de net n'est trouvé)
export async function recorta(src) {
  // déjà détouré (« copier le sujet » sur iphone) : on garde tel quel
  if (transparente(src)) return ajusta(src);
  const { ort, s } = await motor(), c = lienzo(N, N), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.fillStyle = 'white'; x.fillRect(0, 0, N, N); x.drawImage(src, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data, t = new Float32Array(3 * N * N), M = [.485, .456, .406], D = [.229, .224, .225];
  let mx = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > mx) mx = d[i];
  for (let i = 0; i < N * N; i++) for (let q = 0; q < 3; q++) t[q * N * N + i] = (d[i * 4 + q] / mx - M[q]) / D[q];
  const r = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, N, N]) }))[s.outputNames[0]].data;
  let a = Infinity, b = -Infinity; for (const v of r) { if (v < a) a = v; if (v > b) b = v; }
  if (b < .3) return null; // le modèle n'est sûr de rien
  const m = x.createImageData(N, N); for (let i = 0; i < N * N; i++) m.data[i * 4 + 3] = 255 * Math.max(0, Math.min(1, ((r[i] - a) / (b - a) - .3) / .4));
  x.putImageData(m, 0, 0);
  const o = lienzo(src.width, src.height), y = o.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, o.width, o.height);
  y.globalCompositeOperation = 'source-in'; y.drawImage(src, 0, 0); return ajusta(o);
}
// image légère à enregistrer : webp transparent, sinon (safari) png un peu plus petit
export function ligera(c, sinFondo, max = 520) {
  const hacer = (m, tipo, q) => { const k = Math.min(1, m / Math.max(c.width, c.height)), r = lienzo(c.width * k, c.height * k), x = r.getContext('2d'); x.imageSmoothingQuality = 'high'; if (!sinFondo) { x.fillStyle = 'white'; x.fillRect(0, 0, r.width, r.height); } x.drawImage(c, 0, 0, r.width, r.height); return r.toDataURL(tipo, q); };
  if (!sinFondo) return hacer(max, 'image/jpeg', .8);
  const w = hacer(max, 'image/webp', .85); return w.startsWith('data:image/webp') ? w : hacer(400, 'image/png');
}
