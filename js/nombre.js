// devine le nom et le prix d'un produit à partir des mots lus sur la photo (calculs seuls, rien n'est deviné en silence : kira corrige)
// palabras [{ t, conf, x0, y0, x1, y1 }], marco { x, y, w, h } (0–1) = l'endroit où est le produit, W × H = taille de l'image lue
const RUIDO = /^(tienda|shop|store|menu|men[uü]|suche[n]?|search|buscar|rechercher|warenkorb|panier|carrello|cart|add|ajouter|hinzuf[uü]gen|kaufen|acheter|buy|comprar|bewertung(en)?|reviews?|avis|lieferbar|livraison|lieferung|disponible|verf[uü]gbar|chf|eur|fr|inkl|mwst|tva|home|zur[uü]ck|retour|login|konto|compte|cookies?|den|der|das|die|und|les|des|the|von|pour|f[uü]r|con|per)$/i;
const limpia = t => t.replace(/^[^\p{L}\d]+|[^\p{L}\d%.]+$/gu, '').replace(/\.$/, '');
const alto = p => p.y1 - p.y0;
export function adivina(palabras, marco, W, H) {
  const P = palabras.map(p => ({ ...p, t0: p.t.trim(), t: limpia(p.t) })).filter(p => p.t && p.conf > 55);
  const fuera = p => { const x = (p.x0 + p.x1) / 2 / W, y = (p.y0 + p.y1) / 2 / H; return x < marco.x || x > marco.x + marco.w || y < marco.y || y > marco.y + marco.h; };
  // prix : écrit en chf, ou un prix à côté du produit sur une page de boutique
  const chf = P.some(p => /^(chf|fr)\b/i.test(p.t)), eur = P.some(p => /€|eur\b/i.test(p.t0));
  const precios = P.map(p => ({ p, m: p.t0.match(/^(?:chf|fr\.?)?\s*(\d{1,4}[.,]\d{2}|\d{1,4}(?=\.[-–—]))/i) })).filter(z => z.m && (chf || (fuera(z.p) && !eur))).sort((a, b) => alto(b.p) - alto(a.p));
  const precio = precios.length ? +precios[0].m[1].replace(',', '.') : null;
  const palabra = p => /\p{L}{3}/u.test(p.t) && !RUIDO.test(p.t) && !(p.y0 < H * .07 && fuera(p));
  // titre de la boutique : la plus grande ligne nette hors du cadre, avec la suite si elle est sur deux lignes
  const L = []; P.filter(p => fuera(p) && p.conf > 80).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).forEach(p => {
    const l = L.find(z => Math.abs((z.y0 + z.y1) / 2 - (p.y0 + p.y1) / 2) < alto(p) * .5); if (l) { l.w.push(p); } else L.push({ y0: p.y0, y1: p.y1, w: [p] });
  });
  L.forEach(l => { l.w.sort((a, b) => a.x0 - b.x0); l.h = Math.max(...l.w.filter(palabra).map(alto), 0); });
  const buenas = L.filter(l => l.h && !l.w.some(p => /^(chf|fr)$/i.test(p.t)) && l.w.some(palabra) && l.w.filter(p => RUIDO.test(p.t)).length < l.w.length / 2);
  const T = [...buenas].sort((a, b) => b.h - a.h)[0]; let elegidas = [];
  if (T) {
    const i = buenas.indexOf(T), parecida = (a, b) => b && Math.abs(b.h - a.h) < a.h * .25 && b.y0 - a.y1 < a.h * 1.2;
    elegidas = [...(parecida(buenas[i - 1] || {}, T) ? buenas[i - 1].w : []), ...T.w, ...(parecida(T, buenas[i + 1]) ? buenas[i + 1].w : [])].filter(p => /[\p{L}\d]/u.test(p.t));
  } else {
    const G = P.filter(palabra).sort((a, b) => alto(b) - alto(a)), vistos = new Set();
    elegidas = G.filter(p => { const k = p.t.toLowerCase(); if (vistos.has(k) || alto(p) < alto(G[0]) * .4) return false; vistos.add(k); return true; }).slice(0, 3).sort((a, b) => a.y0 - b.y0);
  }
  const nombre = elegidas.slice(0, 7).map(p => p.t.toLocaleLowerCase('es')), otras = [];
  P.filter(palabra).sort((a, b) => alto(b) - alto(a)).forEach(p => { const k = p.t.toLocaleLowerCase('es'); if (!nombre.includes(k) && !otras.includes(k)) otras.push(k); });
  return { nombre, otras: otras.slice(0, 8), precio };
}
