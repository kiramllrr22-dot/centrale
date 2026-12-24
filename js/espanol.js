// español : chapitres d'exercices de l'appli « vida » (dan). calculs seuls : forme d'un chapitre, contrôles, prompt, lecture de la réponse.
// un chapitre a exactement la forme lue par vida (js/contenu.js) :
// { titre, lecon: { regle, ex:[[italien, espagnol, français]] }, quiz:[[question, bonne, fausse, fausse, pourquoi]], mots:[[es, fr, it]], ecoute:[phrase], dialogue:[['a'|'b', es, fr]] (b = dan), parler:[[es, fr]] }
export const PARTES = [['lecon', 'la regla'], ['quiz', 'quiz'], ['mots', 'palabras'], ['ecoute', 'escuchar'], ['dialogue', 'diálogo'], ['parler', 'hablar']];
export const vacio = () => ({ titre: '', lecon: { regle: '', ex: [] }, quiz: [], mots: [], ecoute: [], dialogue: [], parler: [] });
export const lista = (u, p) => p === 'lecon' ? u.lecon.ex : u[p];
export const filaVacia = p => ({ lecon: ['', '', ''], quiz: ['', '', '', '', ''], mots: ['', '', ''], ecoute: '', dialogue: ['a', '', ''], parler: ['', ''] })[p];

const limpio = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const fila = (r, n) => Array.from({ length: n }, (_, i) => limpio(Array.isArray(r) ? r[i] : i ? '' : r));
const filas = (a, n) => (Array.isArray(a) ? a : []).map(r => fila(r, n)).filter(r => r.some(Boolean));
// met n'importe quel objet à la bonne forme, tout en minuscules, sans lignes vides
export function normaliza(o) {
  o = o && typeof o === 'object' ? o : {};
  return {
    titre: limpio(o.titre), lecon: { regle: limpio(o.lecon?.regle), ex: filas(o.lecon?.ex, 3) }, quiz: filas(o.quiz, 5), mots: filas(o.mots, 3),
    ecoute: (Array.isArray(o.ecoute) ? o.ecoute : []).map(limpio).filter(Boolean),
    dialogue: filas(o.dialogue, 3).map(r => [r[0] === 'b' ? 'b' : 'a', r[1], r[2]]).filter(r => r[1] || r[2]), parler: filas(o.parler, 2),
  };
}

// contrôles : `mal` empêche l'envoi, `ojo` prévient seulement. `otras` = mots des autres chapitres (map es → titre)
export function revisa(o, otras = new Map()) {
  const u = normaliza(o), R = [], mal = (p, t) => R.push({ p, t, mal: true }), ojo = (p, t) => R.push({ p, t });
  if (!u.titre) mal('titre', 'falta el título');
  if (!u.lecon.regle) mal('lecon', 'falta la explicación de la regla');
  if (!u.lecon.ex.length) mal('lecon', 'la regla necesita al menos un ejemplo');
  if (u.lecon.ex.some(r => r.some(x => !x))) mal('lecon', 'un ejemplo está incompleto');
  if (u.quiz.length < 2) mal('quiz', 'el quiz necesita al menos 2 preguntas');
  u.quiz.forEach((q, i) => {
    if (q.some(x => !x)) mal('quiz', `la pregunta ${i + 1} está incompleta`);
    else if (new Set(q.slice(1, 4)).size < 3) mal('quiz', `la pregunta ${i + 1} tiene dos respuestas iguales`);
  });
  if (u.mots.length < 3) mal('mots', 'hacen falta al menos 3 palabras');
  if (u.mots.some(m => !m[0] || !m[1])) mal('mots', 'una palabra no tiene su traducción');
  const vistas = new Set();
  u.mots.forEach(m => {
    if (!m[0]) return;
    if (vistas.has(m[0])) mal('mots', `« ${m[0]} » está dos veces`); vistas.add(m[0]);
    if (otras.has(m[0])) ojo('mots', `« ${m[0]} » ya está en « ${otras.get(m[0])} »`);
  });
  if (!u.ecoute.length) mal('ecoute', 'falta al menos una frase para escuchar');
  u.ecoute.forEach((f, i) => { if (f.split(' ').length > 12) ojo('ecoute', `la frase ${i + 1} es larga (más de 12 palabras)`); });
  if (!u.dialogue.some(d => d[0] === 'b')) mal('dialogue', 'dan no dice nada en el diálogo');
  if (u.dialogue.some(d => !d[1] || !d[2])) mal('dialogue', 'una línea del diálogo está incompleta');
  if (!u.parler.length) mal('parler', 'falta al menos una frase para hablar');
  if (u.parler.some(d => !d[0] || !d[1])) mal('parler', 'una frase para hablar no tiene su traducción');
  // une phrase espagnole sans aucun point d'interrogation ouvrant, alors qu'elle en a un fermant
  [...u.ecoute.map(f => ['ecoute', f]), ...u.dialogue.map(d => ['dialogue', d[1]]), ...u.parler.map(d => ['parler', d[0]])]
    .forEach(([p, f]) => { if ((/\?/.test(f) && !/¿/.test(f)) || (/!/.test(f) && !/¡/.test(f))) ojo(p, `falta ¿ o ¡ en « ${f} »`); });
  return R;
}

export function prompt({ etapa, sub, titulos, palabras, idea }) {
  return `écris un chapitre d’exercices pour une petite application qui apprend l’espagnol à mon amoureux. il est francophone, il comprend bien l’espagnol mais le parle peu, et il le mélange avec l’italien.

l’étape : ${etapa}${sub ? ` (${sub})` : ''}.
le sujet : ${idea || 'propose toi-même un sujet qui va avec l’étape'}.
chapitres qui existent déjà, à ne pas répéter : ${titulos.join(', ') || 'aucun'}.
mots déjà appris, à éviter dans la liste « mots » : ${palabras.join(', ') || 'aucun'}.

l’espagnol
- espagnol du venezuela, naturel et parlé : ustedes et jamais vosotros, carro, jugo, plata, celular, chévere, rumbear. jamais de mots d’espagne (coche, zumo, móvil, vale, coger, guay).
- phrases courtes, 12 mots au maximum, grammaire irréprochable, accents et ¿ ? ¡ ! compris.
- les explications et les traductions sont en français naturel. tout en minuscules, sans prénoms.

le contenu
- lecon : une règle utile en 2 à 4 phrases, qui part d’un piège entre l’italien et l’espagnol, et 3 ou 4 exemples [italien, espagnol, français].
- quiz : 5 questions [question, bonne réponse, mauvaise, mauvaise, pourquoi en une phrase]. une seule réponse doit être juste, et les mauvaises doivent être de vrais pièges.
- mots : 8 mots utiles [espagnol avec l’article pour les noms, français, italien].
- ecoute : 3 phrases en espagnol.
- dialogue : 4 à 6 lignes ["a" ou "b", espagnol, français]. « a » commence, « b » c’est lui.
- parler : 3 phrases à dire à voix haute [espagnol, français].
- vérifie chaque mot italien et chaque faux ami avant de répondre.

réponds uniquement avec un bloc de code json, exactement dans cette forme :
\`\`\`json
{
  "titre": "titre court en français",
  "lecon": { "regle": "…", "ex": [["italien", "espagnol", "français"]] },
  "quiz": [["question", "bonne réponse", "mauvaise", "mauvaise", "pourquoi"]],
  "mots": [["el mot", "le mot", "parola"]],
  "ecoute": ["…"],
  "dialogue": [["a", "…", "…"], ["b", "…", "…"]],
  "parler": [["…", "…"]]
}
\`\`\``;
}
// réponse collée → chapitre, ou erreur en espagnol
export function lee(texto) {
  const t = String(texto || ''), a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no encuentro el capítulo en este texto : copia toda la respuesta de claude.');
  let o; try { o = JSON.parse(t.slice(a, b + 1)); } catch { throw new Error('la respuesta está cortada o mal escrita : pídele a claude que la repita entera.'); }
  const u = normaliza(o);
  if (!PARTES.some(([p]) => lista(u, p).length)) throw new Error('esta respuesta no contiene ejercicios.');
  return u;
}
export const palabrasDe = (caps, salvo) => { const m = new Map(); caps.filter(c => c !== salvo).forEach(c => (c.unit.mots || []).forEach(w => m.set(limpio(w[0]), c.unit.titre))); return m; };
