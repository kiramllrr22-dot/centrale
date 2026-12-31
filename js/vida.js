// lien avec l'appli d'espagnol « vida » (même site github pages, dossier voisin) et sa base supabase (celle du site de la boda, pas celle de tide).
// rien de vida n'est recopié ici : contenu, dessins, adresse et clé publique sont lus dans vida. la connexion admin de kira est la même que dans les coulisses ;
// le mot de passe n'est jamais gardé. on lit et on écrit seulement `vida_reglages.data.unidades` : jamais la progression de dan.
export const VIDA = new URL('../vida/', location.href).href;
const script = f => new Promise((ok, no) => { const s = document.createElement('script'); s.src = VIDA + f; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('sin conexión con la app de dan')); }; document.head.append(s); });
let conf = null, carga = null;
const config = () => conf ||= script('js/config.js').catch(e => { conf = null; throw e; });
export function contenido() { // { etapas, unidades (celles du code), dibujos }
  carga ||= Promise.all([script('js/contenu.js'), script('js/dibujos.js'), config()]).then(() => ({ etapas: window.ETAPES, unidades: window.UNITES, dibujos: window.DIBUJOS })).catch(e => { carga = null; throw e; });
  return carga;
}
let cli = null;
export async function cliente() { // aussi utilisé par bodaweb.js : un seul client pour cette base
  await config();
  if (!cli) { const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'); cli = createClient(window.VIDA_CONFIG.url, window.VIDA_CONFIG.cle); }
  return cli;
}
const falla = e => { if (e) throw new Error(e.message || 'la base no responde'); };
async function esAdmin(c) { const r = await c.rpc('is_admin'); falla(r.error); return !!r.data; }
export async function conectada() { const c = await cliente(), { data } = await c.auth.getSession(); return !!data.session && await esAdmin(c); }
export async function entrar(email, password) {
  const c = await cliente(), r = await c.auth.signInWithPassword({ email, password });
  if (r.error) throw new Error(/invalid/i.test(r.error.message) ? 'correo o contraseña incorrectos' : r.error.message);
  if (!await esAdmin(c)) { await c.auth.signOut({ scope: 'local' }); throw new Error('esta cuenta no es administradora'); }
}
export async function salir() { const c = await cliente(); await c.auth.signOut({ scope: 'local' }); }
// relit toujours la version en ligne juste avant d'écrire, pour ne rien effacer de ce que les coulisses ont enregistré
async function cambia(f) {
  const c = await cliente(), a = await c.from('vida_reglages').select('data').eq('id', 1).maybeSingle(); falla(a.error);
  if (!a.data) throw new Error('no puedo leer los ajustes de la app');
  const unidades = f(structuredClone(a.data.data.unidades || {}));
  const b = await c.from('vida_reglages').update({ data: { ...a.data.data, unidades } }).eq('id', 1).select('data').maybeSingle(); falla(b.error);
  if (!b.data) throw new Error('la base no aceptó el cambio');
}
export const enviar = (stage, id, unit) => cambia(U => {
  const L = U[stage] = U[stage] || [], n = { id, ...unit }, i = L.findIndex(x => x.id === id);
  if (i < 0) L.push(n); else L[i] = n; return U;
});
export const quitar = (stage, id) => cambia(U => { U[stage] = (U[stage] || []).filter(x => x.id !== id); if (!U[stage].length) delete U[stage]; return U; });
