// stockage : copie locale dans le navigateur + synchronisation avec supabase (table items).
// chaque donnée = { id, kind, data, deleted, updated_at }. dernière écriture gagne.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { uuid } from './util.js';

const KEY = 'centrale.db.v1';
let cache = { items: {}, lastPull: null, queue: [] };

// copie locale dans indexeddb (beaucoup plus de place que localStorage, ~5 mo, trop petit avec les photos).
// l'ancienne copie localStorage est reprise une fois puis effacée.
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('centrale', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idbDo = (mode, fn) => idb().then(d => new Promise((res, rej) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }));
let useIdb = true;
export const ready = (async () => {
  try {
    const v = await idbDo('readonly', st => st.get(KEY));
    if (v) cache = { ...cache, ...v };
    dirty();
    const raw = localStorage.getItem(KEY);
    if (raw) {
      if (!v) cache = { ...cache, ...JSON.parse(raw) };
      await idbDo('readwrite', st => st.put(cache, KEY));
      localStorage.removeItem(KEY);
    }
  } catch {
    useIdb = false;
    try { const raw = localStorage.getItem(KEY); if (raw) cache = { ...cache, ...JSON.parse(raw) }; } catch { }
  }
})();

export const configured = !!(SUPABASE_URL && SUPABASE_KEY);
export let sb = null;
let listeners = [], pushT = null;
export const status = { online: navigator.onLine, syncing: false, lastSync: null, error: null, user: null, remoteVersion: 0 };

let warned = false;
let persistT = null;
function persist() {
  if (useIdb) { clearTimeout(persistT); persistT = setTimeout(() => idbDo('readwrite', st => st.put(cache, KEY)).catch(fail), 60); return; }
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { fail(); }
}
function fail() {
  { if (!warned) { warned = true; document.dispatchEvent(new CustomEvent('centrale:toast', { detail: 'mémoire de l’appareil pleine : les données restent en ligne, mais enlève des photos (fond, idées, tickets) pour que tout marche hors ligne' })); } }
}
addEventListener('pagehide', () => { if (persistT) { clearTimeout(persistT); persistT = null; idbDo('readwrite', st => st.put(cache, KEY)).catch(() => { }); } });
function emit() { listeners.forEach(f => f()); }
export const onChange = f => listeners.push(f);

/* ---------- lecture ---------- */
// index par type, refait seulement après un changement (évite de parcourir toutes les données à chaque appel)
let byKind = null;
const dirty = () => { byKind = null; };
export function all(kind) {
  if (!byKind) { byKind = {}; for (const r of Object.values(cache.items)) if (!r.deleted) (byKind[r.kind] ||= []).push(r); }
  return (byKind[kind] || []).map(r => ({ ...r.data, id: r.id }));
}
export function get(id) { const r = cache.items[id]; return r && !r.deleted ? { ...r.data, id: r.id } : null; }

/* ---------- écriture ---------- */
export function put(kind, obj) {
  const id = obj.id || uuid();
  const { id: _, ...data } = obj;
  cache.items[id] = { id, kind, data, deleted: false, updated_at: cache.items[id]?.updated_at || null };
  queue(id); return id;
}
export function del(id) {
  if (!cache.items[id]) return;
  cache.items[id].deleted = true; queue(id);
}
// objets uniques (réglages, timer) : id fixe par type
const SINGLE = { settings: '00000000-0000-4000-8000-000000000001', timer: '00000000-0000-4000-8000-000000000002', vorlage: '00000000-0000-4000-8000-000000000003', dfvorlage: '00000000-0000-4000-8000-000000000004', timeline: '00000000-0000-4000-8000-000000000005', bg: '00000000-0000-4000-8000-000000000006', deporte: '00000000-0000-4000-8000-000000000007' };
export const single = (kind, def = {}) => ({ ...def, ...(get(SINGLE[kind]) || {}), id: SINGLE[kind] });
export const putSingle = (kind, obj) => put(kind, { ...obj, id: SINGLE[kind] });

const rev = {}; // nombre de modifications par élément : repère ce qui change pendant un envoi
function queue(id) {
  dirty();
  rev[id] = (rev[id] || 0) + 1;
  if (!cache.queue.includes(id)) cache.queue.push(id);
  persist(); emit();
  clearTimeout(pushT); pushT = setTimeout(sync, 800);
}

/* ---------- sauvegarde complète ---------- */
export const exportAll = () => JSON.stringify({ version: 1, exported: new Date().toISOString(), items: Object.values(cache.items) }, null, 1);
export function importAll(json) {
  const d = JSON.parse(json); let n = 0;
  (d.items || []).forEach(r => { if (r.id && r.kind) { cache.items[r.id] = { ...r }; queue(r.id); n++; } });
  persist(); emit(); return n;
}

/* ---------- supabase ---------- */
export async function init() {
  if (!configured) return null;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const { data } = await sb.auth.getSession();
  status.user = data.session?.user || null;
  sb.auth.onAuthStateChange((_e, s) => { status.user = s?.user || null; emit(); });
  window.addEventListener('online', () => { status.online = true; sync(); });
  window.addEventListener('offline', () => { status.online = false; emit(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setInterval(sync, 30000);
  return status.user;
}
export async function login(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  status.user = data.user;
  // si l'appareil a changé de compte, on repart de zéro
  if (cache.owner && cache.owner !== data.user.id) cache = { items: {}, lastPull: null, queue: [] }; dirty();
  cache.owner = data.user.id; persist();
  await sync(); return data.user;
}
export async function logout() { await sb?.auth.signOut(); status.user = null; emit(); }

let running = false;
export async function sync() {
  if (!sb || !status.user || running || !navigator.onLine) return;
  running = true; status.syncing = true; status.error = null; emit();
  try {
    // 1) envoyer les changements locaux
    const ids = [...cache.queue], sent = Object.fromEntries(ids.map(id => [id, rev[id]]));
    if (ids.length) {
      const rows = ids.map(id => cache.items[id]).filter(Boolean).map(r => ({ id: r.id, kind: r.kind, data: r.data, deleted: r.deleted }));
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await sb.from('items').upsert(rows.slice(i, i + 200));
        if (error) throw error;
      }
      // un élément modifié pendant l'envoi reste en attente : sa nouvelle version part à la synchro suivante
      cache.queue = cache.queue.filter(id => !(id in sent) || rev[id] !== sent[id]);
    }
    // 2) recevoir les changements des autres appareils
    // pages de 1000 : la suivante reprend à la même heure (gte), car plusieurs lignes peuvent avoir la même heure.
    // `fullPull` : une seule fois par appareil, tout relire pour récupérer ce qui a pu manquer avant le 23|12|26.
    const first = !cache.fullPull;
    let from = first ? null : cache.lastPull, more = true, changed = 0, page = 0, skip = 0;
    while (more) {
      let q = sb.from('items').select('*').order('updated_at', { ascending: true }).order('id', { ascending: true }).range(skip, skip + 999);
      if (from) q = page ? q.gte('updated_at', from) : q.gt('updated_at', from);
      const { data, error } = await q;
      if (error) throw error;
      data.forEach(r => {
        if (cache.queue.includes(r.id)) return;
        const old = cache.items[r.id];
        if (!old || old.deleted !== r.deleted || JSON.stringify(old.data) !== JSON.stringify(r.data)) changed++;
        cache.items[r.id] = { id: r.id, kind: r.kind, data: r.data, deleted: r.deleted, updated_at: r.updated_at };
      });
      const last = data.length ? data[data.length - 1].updated_at : from;
      skip = page && last === from ? skip + data.length : 0; // toute la page a la même heure : on avance dedans
      from = last; page++;
      more = data.length === 1000;
    }
    const moved = cache.lastPull !== from;
    cache.lastPull = from; cache.fullPull = true;
    if (changed) { status.remoteVersion++; dirty(); }
    status.lastSync = new Date();
    if (changed || moved || first || ids.length) persist(); // pas de réécriture de toute la copie locale si rien n'a changé
  } catch (e) {
    status.error = e.message || String(e);
  } finally {
    running = false; status.syncing = false; emit();
    if (cache.queue.length && !status.error) { clearTimeout(pushT); pushT = setTimeout(sync, 800); }
  }
}
export const pending = () => cache.queue.length;
export const known = id => !!cache.items[id]; // existe ou a existé (même supprimé)
