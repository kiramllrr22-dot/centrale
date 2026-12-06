// petits outils partagés
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = (n, l = 2) => String(n).padStart(l, '0');
export const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => iso(today());
export const parseIso = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const fmt = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}|${m}|${y.slice(2)}`; };
export const daysTo = s => Math.round((parseIso(s) - today()) / 864e5);
export const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
export const hhmm = h => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h${pad(m % 60)}`; };
// "1h30", "1:30", "1.5", "90m" → heures décimales
export function parseDuration(s) {
  s = String(s || '').trim().toLowerCase().replace(',', '.');
  let m;
  if ((m = s.match(/^(\d+)\s*[h:]\s*(\d{1,2})?$/))) return +m[1] + (+(m[2] || 0)) / 60;
  if ((m = s.match(/^(\d+)\s*m(in)?$/))) return +m[1] / 60;
  if (/^\d+(\.\d+)?$/.test(s)) return +s;
  return NaN;
}

/* ---------- odoo ---------- */
// "28112 Course de l'Escalade, Genève 2026" → "course de l'escalade 26"
export function shortOdoo(full) {
  if (!full) return '';
  if (/^datasport intern$/i.test(full.trim())) return 'intern';
  const year = (full.match(/(20\d\d)\s*$/) || [])[1];
  const name = full.replace(/^\d+\s+/, '').replace(/\s*20\d\d\s*$/, '').split(',')[0].trim();
  return (name + (year ? ' ' + year.slice(2) : '')).toLowerCase();
}
export const INTERN = 'Datasport intern';
export const DEFAULT_TASKS = ['SSM: Vorbereitungsarbeiten', 'SSM: Onreg Konfig', 'SSM: Timing Konfig', 'SSM: Datenimport Teilnehmer (SSM)',
  'SSM: Materialplanung', 'SSM: Personalplanung', 'SSM: Einsatzdoku', 'SSM: Nachbearbeitung', 'SSM: Abrechnung', 'DS intern'];
export const shortTask = t => String(t || '').replace(/^SSM:\s*/, '').replace(' (SSM)', '');

export const EVENT_COLORS = ['#7E9FD6', '#D98DAE', '#9A86C9', '#9FD8D8', '#E8B98A', '#8FCBA0', '#E6C36A', '#B39DDB', '#F2A7A7', '#86B6C9'];
export const ROLES = ['EL', 'ZM', 'TM', 'AM', 'andere'];
// ssm = je suis responsable de la course (mine). à part : est-ce que je vais vor ort ? rolle 'SSM' = non (vorOrtWer = qui y va)
export const vorOrtIch = e => !!e && !!e.rolle && e.rolle !== 'SSM';
export const rolleTxt = e => vorOrtIch(e) ? 'vor ort als ' + e.rolle : 'nicht vor ort' + (e?.vorOrtWer ? ' · vor ort : ' + e.vorOrtWer : '');
export const rolleSelect = cur => `<label>ich vor ort als<select name="rolle">${ROLES.map(r => `<option ${cur === r ? 'selected' : ''}>${r}</option>`).join('')}<option value="SSM" ${cur === 'SSM' ? 'selected' : ''}>— nicht vor ort —</option></select></label>`;
export const MS_PRESETS = ['anmeldung offen', 'onreg schluss', 'stnr-prod', 'startlisten', 'vor ort', 'nachbearbeitung', 'abrechnung'];

/* ---------- petit stockage local par appareil (non synchronisé) ---------- */
export const local = {
  get(k, def) { try { const v = localStorage.getItem('centrale.' + k); return v === null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem('centrale.' + k, JSON.stringify(v)); } catch { } },
};

export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

let toastT;
export function toast(msg, ms = 3200) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}

// thème clair / sombre (par appareil) : auto suit le système
export function applyTheme() {
  const t = local.get('theme', 'auto'), dark = t === 'dunkel' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
