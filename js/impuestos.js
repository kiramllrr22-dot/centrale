// impuestos (canton de vaud) : calculs seuls, aucune donnée personnelle ici. résultat = estimation.
// sources : feuille cantonale vaud 2026 (afc) et « tableau des déductions 2026 » (vd.ch) ; ifd : form. 58c 2026,
// lettre-circulaire 2-221-D-2026 (2027) ; rabais cantonal 5 % en 2026, 12 % dès 2027 (votation du 27|09|26).
// 2027 : le barème vaudois indexé n'est pas encore publié → celui de 2026 est repris (très légèrement trop haut).

// [début de tranche, % sur la tranche]
const VD = [[0, 1], [1600, 2], [3400, 3], [5100, 4], [8300, 5], [11900, 6], [15100, 7], [23600, 8], [40500, 9], [57200, 10], [74400, 11], [91200, 12],
  [108100, 12.5], [135000, 13], [162000, 13.5], [192500, 14], [223000, 14.5], [256000, 15], [291700, 15.5]];
// [dès, impôt de base, francs par 100 francs en plus]
const IFD = {
  2026: {
    solo: [[15200, 0, .77], [33200, 138.6, .88], [43500, 229.2, 2.64], [58000, 612, 2.97], [76200, 1152.5, 5.94], [82100, 1502.95, 6.6], [108900, 3271.75, 8.8], [141500, 6140.55, 11], [185100, 10936.55, 13.2]],
    casados: [[29700, 0, 1], [53400, 237, 2], [61300, 395, 3], [79100, 929, 4], [94900, 1561, 5], [108700, 2251, 6], [120600, 2965, 7], [130500, 3658, 8], [138400, 4290, 9], [144300, 4821, 10], [148300, 5221, 11], [150400, 5452, 12], [152400, 5692, 13]],
  },
  2027: {
    solo: [[15300, 0, .77], [33400, 139.35, .88], [43700, 229.95, 2.64], [58300, 615.35, 2.97], [76500, 1155.85, 5.94], [82400, 1506.3, 6.6], [109400, 3288.3, 8.8], [142200, 6174.7, 11], [185900, 10981.7, 13.2]],
    casados: [[29900, 0, 1], [53700, 238, 2], [61600, 396, 3], [79500, 933, 4], [95400, 1569, 5], [109200, 2259, 6], [121200, 2979, 7], [131100, 3672, 8], [139100, 4312, 9], [145000, 4843, 10], [149000, 5243, 11], [151100, 5474, 12], [153100, 5714, 13]],
  },
};
export const AÑOS = {
  2026: { rebaja: .05, max3a: 7258 },
  2027: { rebaja: .12, max3a: 7373 },
};
const CANTON = 1.55;
const cien = n => Math.floor(Math.max(0, n) / 100) * 100;

export function baseVD(ingreso) {
  let t = 0;
  VD.forEach(([a, p], i) => { const b = VD[i + 1]?.[0] ?? Infinity; if (ingreso > a) t += (Math.min(ingreso, b) - a) * p / 100; });
  return t;
}
// impôts à partir des revenus imposables ; coef = coefficient communal en % (ex. 78.5)
export function impuesto({ ano, casados, icc, ifd, coef }) {
  const A = AÑOS[ano], I = cien(icc), det = cien(I / (casados ? 1.8 : 1));
  const base = det ? baseVD(det) / det * I : 0;
  const canton = base * CANTON * (1 - A.rebaja), comuna = base * coef / 100;
  const F = cien(ifd), tr = IFD[ano][casados ? 'casados' : 'solo'].filter(t => F >= t[0]).pop();
  let fed = tr ? tr[1] + (F - tr[0]) / 100 * tr[2] : 0;
  if (fed < 25) fed = 0; // sous 25 francs, l'ifd n'est pas perçu
  return { base, canton, comuna, fed, total: canton + comuna + fed };
}

// revenus imposables estimés à partir du salaire net annuel (case 11 du certificat de salaire).
// d = { neto, neto2, casados, seguro (primes − subsides, par an), tres (3a), transporte, comidas, alquiler (loyer net, par an), otros }
const entre = (n, a, b) => Math.min(b, Math.max(a, n));
export function imponible(d, ano) {
  const c = !!d.casados, n1 = +d.neto || 0, n2 = c ? +d.neto2 || 0 : 0;
  const prof = [n1, n2].reduce((a, n) => a + (n ? Math.min(n, entre(n * .03, 2000, 4000)) : 0), 0);
  const tres = Math.min(+d.tres || 0, AÑOS[ano].max3a * (n2 ? 2 : 1)), tr = +d.transporte || 0, com = Math.min(+d.comidas || 0, 3200 * (n2 ? 2 : 1));
  const seg = +d.seguro || 0, otros = +d.otros || 0, menor = Math.min(n1, n2);
  // canton et commune
  const neto = Math.max(0, n1 + n2 - prof - tr - com - tres - Math.min(seg, c ? 9900 : 5000) - (menor ? Math.min(menor, 1700) : 0) - otros);
  const casa = entre(Math.min(+d.alquiler || 0, c ? 13700 : 11100) - neto * .2, 0, 6800), r = neto - casa;
  const lim = c ? 22700 : 17000, modesto = Math.max(0, lim - Math.ceil(Math.max(0, r - lim - 99) / 200) * 100); // −100 par tranche de 200 au-dessus de la limite
  const fam = c && neto <= 126400 ? 1300 : 0;
  // confédération
  const ifd = Math.max(0, n1 + n2 - prof - Math.min(tr, 3300 * (n2 ? 2 : 1)) - com - tres - Math.min(seg, c ? 3700 : 1800) - otros - (c ? 2800 : 0) - (menor ? Math.min(menor, entre(menor * .5, 8600, 14100)) : 0));
  return { icc: Math.max(0, r - modesto - fam), ifd, ded: { prof, tr, com, tres, seg, casa, modesto } };
}
