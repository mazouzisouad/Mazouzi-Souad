'use strict';
/* Mon planner — tout l'état tient dans S : un petit document par élément (id -> objet, champ t = type).
   Dans un artifact claude.ai les documents vont dans la base privée de la personne ; ailleurs, dans le navigateur. */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get(k) { try { return localStorage.getItem('planner-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('planner-' + k, v); return true; } catch { return false; } } };
let lang = ls.get('lang') || 'fr', mode = ls.get('mode') || '';
const T = (f, e) => (lang === 'fr' ? f : e);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- dates (toujours locales) ---------- */
const p2 = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const D = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const today = () => iso(new Date());
const add = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = (s) => (D(s).getDay() + 6) % 7;
const monday = (s) => add(s, -dow(s));
const weekOf = (s) => { const m = monday(s); return [...Array(7)].map((_, i) => add(m, i)); };
const addMonth = (ym, n) => { const d = D(ym); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
const lastDay = (ym) => { const d = D(ym); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
const inMonth = (ym, day) => `${ym}-${p2(Math.min(day, lastDay(ym)))}`;
const fmt = (s, o) => D(s).toLocaleDateString(T('fr-FR', 'en-US'), o);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (s) => fmt(s, { day: 'numeric', month: 'short' });
const wdShort = (s) => cap(fmt(s, { weekday: 'short' }).replace('.', ''));
const wdLong = (s) => cap(fmt(s, { weekday: 'long' }));
const monthName = (ym) => cap(fmt(ym + '-01', { month: 'long', year: 'numeric' }));
const span = (a) => `${short(a[0])} – ${short(a[a.length - 1])}`;
const tm = (t) => { if (!t) return ''; const [h, m] = t.split(':'); return lang === 'fr' ? `${+h}:${m}` : `${+h % 12 || 12}:${m} ${+h < 12 ? 'am' : 'pm'}`; };
const dayNames = () => weekOf('2024-01-01');
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const eur = (n) => new Intl.NumberFormat(T('fr-FR', 'en-IE'), { style: 'currency', currency: 'EUR', minimumFractionDigits: Math.round(n * 100) % 100 ? 2 : 0 }).format(n);
const mins = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ' ' + p2(n % 60) : ''}` : `${n} min`);

/* ---------- stockage ---------- */
let S = {}, col = null, ready = false, status = 'wait';
const dirty = new Set(), flying = new Set();
function setStatus(s) { status = s; const e = $('#sync'); if (e) e.textContent = statusText(); }
const statusText = () => ({ wait: T('Connexion…', 'Connecting…'), slow: T('Connexion lente…', 'Slow connection…'), sync: T('Synchronisé', 'Synced'), save: T('Enregistrement…', 'Saving…'), local: T('Sur cet appareil', 'On this device'), err: T('Non enregistré', 'Not saved') }[status]);
function save(id) {
  if (!col) { setStatus(ls.set('data', JSON.stringify(S)) ? 'local' : 'err'); return; }
  dirty.add(id); setStatus('save'); pump();
}
function pump() {
  for (const id of [...dirty]) {
    if (flying.size >= 4) return;
    if (flying.has(id)) continue;
    dirty.delete(id); flying.add(id);
    const ref = col.doc(id);
    (S[id] ? ref.set(clone(S[id])) : ref.delete()).then(() => {
      flying.delete(id); if (!dirty.size && !flying.size) setStatus('sync'); pump();
    }, (e) => {
      flying.delete(id); dirty.add(id); setStatus('err');
      if (['unavailable', 'resource_exhausted'].includes(e && e.code)) setTimeout(pump, 5000);
      else toast(T('Un changement n’a pas pu être enregistré.', 'A change could not be saved.'), pump, T('Réessayer', 'Retry'));
    });
  }
}
const can = () => ready || (toast(T('Encore un instant, le planner se connecte…', 'One moment, still connecting…')), false);
function put(id, doc, quiet) { if (!can()) return false; if (typeof remember === 'function') remember(id); S[id] = doc; save(id); if (!quiet) render(); return true; }
const patch = (id, o, quiet) => put(id, { ...S[id], ...o }, quiet);
function drop(id, msg) {
  if (!can()) return; const old = S[id]; if (!old) return;
  delete S[id]; save(id); render();
  toast(msg || T('Supprimé', 'Deleted'), () => put(id, old));
}
const all = (t) => Object.entries(S).filter(([, d]) => d.t === t).map(([id, d]) => ({ id, ...d })).sort((a, b) => (a.o || 0) - (b.o || 0));
const make = (t, o, quiet) => { const id = t + '-' + uid(); return put(id, { t, o: Date.now(), ...o }, quiet) && id; };
const day = (dt) => S['day-' + dt] || {};
const setDay = (dt, o) => put('day-' + dt, { ...day(dt), t: 'day', ...o });
const cfg = () => ({
  goal: 3, water: 8, sc: {}, pm: '12,12', pa: '1', owed0: 0, pmin: 20,
  cats: [['cou', T('Courses', 'Groceries'), '#4f9a45'], ['loy', T('Logement', 'Rent'), '#3f87cf'], ['ess', T('Essence', 'Gas'), '#d9651a'], ['fac', T('Factures & abonnements', 'Bills & subscriptions'), '#7356c8'], ['cre', T('Crédits & cartes', 'Loans & credit cards'), '#2f9a80'], ['loi', T('Loisirs', 'Fun & entertainment'), '#c79a1d'], ['vet', T('Vêtements', 'Clothes'), '#d14a6b'], ['aut', T('Autre', 'Other'), '#8d8582']].map(([id, n, c]) => ({ id, n, c })),
  types: [['yog', 'Yoga', '#4f9a45'], ['gym', T('Muscu', 'Gym'), '#3f87cf'], ['car', 'Cardio', '#d9651a'], ['mar', T('Marche', 'Walk'), '#c79a1d']].map(([id, n, c]) => ({ id, n, c })), ...S.cfg,
});
const setCfg = (o) => put('cfg', { ...S.cfg, t: 'cfg', ...o });
const look = (list, id) => list.find((x) => x.id === id) || { n: T('Autre', 'Other'), c: '#8d8582' };

/* ---------- logique ---------- */
const active = (x, dt) => (x.from || '') <= dt && (!x.to || dt <= x.to) && (x.date ? x.date === dt : !x.days || !x.days.length || x.days.includes(dow(dt)));
const on = (t, dt) => all(t).filter((x) => active(x, dt)).map((x) => atT(x, dt));
const done = (dt, id) => !!(day(dt).done || {})[id];
const byTime = (a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.o || 0) - (b.o || 0);
const SECS = () => [['am', T('Peau du matin', 'Morning skin'), 'var(--or)'], ['pm', T('Peau du soir', 'Night skin'), 'var(--pk)'], ['ha', T('Cheveux', 'Hair'), 'var(--ok)']];
const cnt = (l, dt) => [l.filter((x) => done(dt, x.id)).length, l.length];
const cntD = (l) => [l.filter((x) => x.done).length, l.length];
const sumC = (...a) => a.reduce((r, x) => [r[0] + x[0], r[1] + x[1]], [0, 0]);
const pct = ([a, b]) => (b ? Math.round((a / b) * 100) : 0);
function stats(dt) {
  const s = { track: sumC(cnt(on('track', dt), dt), cnt(on('habit', dt), dt), prayed(dt)), work: cntD(all('task').filter((x) => x.date === dt)), fit: cntD(all('wo').filter((x) => x.date === dt)), self: cnt(on('step', dt), dt), sched: cnt(on('sched', dt), dt) };
  s.well = sumC(s.fit, s.self); s.all = sumC(s.track, s.work, s.well, s.sched); return s;
}
const evOn = (e, dt) => e.date === dt || (e.rep && dt > e.date && ({ week: dow(dt) === dow(e.date), month: inMonth(dt.slice(0, 7), +e.date.slice(8)) === dt, year: dt.slice(5) === e.date.slice(5) }[e.rep]));
const events = (dt) => all('event').filter((e) => evOn(e, dt)).map((e) => atT(e, dt)).sort(byTime);
const tasksOn = (dt) => all('task').filter((x) => x.date === dt).map((x) => atT(x, dt)).sort(byTime);
function months(a, b) { const r = []; for (let m = a.slice(0, 7); m <= b.slice(0, 7); m = addMonth(m, 1)) r.push(m); return r; }
function incomes(a, b) {
  const r = [];
  for (const x of all('inc')) {
    const hit = (d) => d >= a && d <= b && d >= x.date && (!x.to || d <= x.to) && r.push({ ...x, at: d });
    if (!x.rep) hit(x.date);
    else if (x.rep === 'month') months(a, b).forEach((m) => hit(inMonth(m, +x.date.slice(8))));
    else { const st = x.rep === '2week' ? 14 : 7; for (let d = a; d <= b; d = add(d, 1)) if (Math.round((D(d) - D(x.date)) / 864e5) % st === 0) hit(d); }
  }
  return r.sort((p, q) => q.at.localeCompare(p.at));
}
const bills = (a, b) => all('bill').flatMap((x) => months(a, b).filter((m) => m >= x.from && (!x.to || m < x.to)).map((m) => ({ ...x, m, at: inMonth(m, x.due || 1) }))).filter((x) => x.at >= a && x.at <= b).sort((p, q) => p.at.localeCompare(q.at));

/* ---------- prière : même calcul que l'appli « Mes prières » (Paris) ---------- */
const TZ = 'Europe/Paris', LAT = 48.8566, LNG = 2.3522, rad = (d) => (d * Math.PI) / 180, deg = (x) => (x * 180) / Math.PI;
const PRAY = [['fajr', 'Fajr', 'الفجر', '#cfc3f2', '#ffdcd2'], ['dhuhr', 'Dhuhr', 'الظهر', '#bfe1f3', '#eef8fc'], ['asr', 'Asr', 'العصر', '#f9dfa4', '#fff6dc'], ['maghrib', 'Maghrib', 'المغرب', '#f6b5b5', '#ffe2cf'], ['isha', 'Isha', 'العشاء', '#a99fde', '#d8d1f4']];
function sunPos(D0) {
  const g = (357.529 + .98560028 * D0) % 360, q = (280.459 + .98564736 * D0) % 360, L = (q + 1.915 * Math.sin(rad(g)) + .02 * Math.sin(rad(2 * g))) % 360, e = 23.439 - 3.6e-7 * D0;
  let RA = deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15; RA = ((RA % 24) + 24) % 24; let eqt = q / 15 - RA; eqt -= 24 * Math.round(eqt / 24);
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt };
}
function ptimes(dt) {
  const c = cfg(), [y, m, d] = dt.split('-').map(Number), base = Date.UTC(y, m - 1, d), s = sunPos(base / 864e5 + 2440587.5 + .5 - 2451545), noon = 12 - s.eqt - LNG / 15;
  const ha = (a) => deg(Math.acos((-Math.sin(rad(a)) - Math.sin(rad(s.decl)) * Math.sin(rad(LAT))) / (Math.cos(rad(s.decl)) * Math.cos(rad(LAT))))) / 15;
  const rise = noon - ha(.833), set = noon + ha(.833), night = 24 - (set - rise), safe = (v, a, b, k) => b + k * (isNaN(v) ? (night * a) / 60 : Math.min(Math.abs(v - b), (night * a) / 60));
  const [fa, ia] = c.pm.split(',').map(Number), as = deg(Math.atan(1 / (+c.pa + Math.tan(rad(Math.abs(LAT - s.decl)))))), H = (h) => new Date(base + h * 36e5);
  return { fajr: H(safe(noon - ha(fa), fa, rise, -1)), sunrise: H(rise), dhuhr: H(noon + 1 / 60), asr: H(noon + ha(-as)), maghrib: H(set + 1 / 60), isha: H(safe(noon + ha(ia), ia, set, 1)) };
}
const ptm = (d) => tm(d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }));
const isP = (v) => v === 'ok' || v === 'late';
const prayed = (dt) => { const d = day(dt), p = d.pray || {}; return d.exempt ? [0, 0] : [PRAY.filter(([k]) => isP(p[k])).length, 5]; };
function nextPrayer() { const n = new Date(); for (const d of [today(), add(today(), 1)]) { const t = ptimes(d); for (const [k, f] of PRAY) if (t[k] > n) return { k, f, t: t[k], id: d + k }; } }
const pLeft = (n) => { const m = Math.max(0, Math.round((n.t - Date.now()) / 6e4)), h = Math.floor(m / 60); return h ? `${h} h ${p2(m % 60)}` : `${m} min`; };
const utc = (dt) => { const [y, m, d] = dt.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const hijri = (dt) => { try { return utc(dt).toLocaleDateString(T('fr-FR', 'en-US') + '-u-ca-islamic-umalqura', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).replace(/ AH$/, ''); } catch { return ''; } };
const hijriN = (dt) => { try { const o = {}; for (const p of new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'numeric' }).formatToParts(utc(dt))) o[p.type] = +p.value; return [o.month, o.day]; } catch { return [0, 0]; } };
// horaires en minutes, conflits et créneaux libres
const toM = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5), fromM = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`, LEN = 30, pmC = new Map();
function pmn(dt) { const c = cfg(), k = dt + c.pm + c.pa; if (!pmC.has(k)) { const t = ptimes(dt); pmC.set(k, Object.fromEntries(PRAY.map(([p]) => [p, toM(t[p].toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }))]))); } return pmC.get(k); }
const ANCS = () => [['', T('Heure fixe', 'Fixed time')], ...PRAY.flatMap(([k, f]) => [['b-' + k, T('Juste avant ', 'Right before ') + f], ['a-' + k, T('Juste après ', 'Right after ') + f]])];
// heure réelle d'un élément ce jour-là : décalage du jour, sinon calage sur une prière, sinon heure fixe
function atT(x, dt) {
  const mv = (day(dt).mv || {})[x.id]; if (mv) return { ...x, time: mv, moved: true };
  if (!x.anc) return x; const [w, k] = x.anc.split('-'), p = pmn(dt)[k], m = w === 'a' ? p + cfg().pmin : p - (x.len || LEN);
  return { ...x, time: fromM(Math.min(1439, Math.max(0, m))) };
}
const agenda = (dt) => [...on('sched', dt), ...tasksOn(dt), ...events(dt), ...all('wo').filter((x) => x.date === dt)].sort(byTime);
const isDone = (x, dt) => (typeof x.done === 'boolean' ? x.done : done(dt, x.id));
// première prière qui tombe pendant l'élément (au-delà de 90 min on prévoit une pause au lieu d'un conflit)
function clash(x, dt) {
  if (!x.time || dt < today() || day(dt).exempt || isDone(x, dt)) return null; const a = toM(x.time), l = x.len || LEN, p = pmn(dt), n = cfg().pmin; if (l > 90) return null;
  const h = PRAY.find(([k]) => a < p[k] + n && a + l > p[k]); return h ? { k: h[0], f: h[1], at: fromM(p[h[0]]) } : null;
}
const pauses = (x, dt) => { if (!x.time || (x.len || 0) <= 90 || day(dt).exempt) return ''; const a = toM(x.time), p = pmn(dt), l = PRAY.filter(([k]) => p[k] >= a && p[k] < a + x.len); return l.length ? T('Pause prière : ', 'Prayer break: ') + l.map(([k, f]) => `${f} ${tm(fromM(p[k]))}`).join(', ') : ''; };
const clashes = (dt) => agenda(dt).map((x) => [x, clash(x, dt)]).filter((y) => y[1]);
function freeSlot(dt, x) {
  const l = x.len || LEN, n = cfg().pmin, w = toM(x.time), p = pmn(dt), nw = new Date(), min = dt === today() ? nw.getHours() * 60 + nw.getMinutes() : 0;
  const busy = [...(day(dt).exempt ? [] : PRAY.map(([k]) => [p[k], p[k] + n])), ...agenda(dt).filter((y) => y.id !== x.id && y.time && (y.len || LEN) <= 90 && !isDone(y, dt)).map((y) => [toM(y.time), toM(y.time) + (y.len || LEN)])];
  const ok = (a) => a >= min && a + l <= 1440 && busy.every(([s, e]) => a >= e || a + l <= s), c = [...busy.flatMap(([s, e]) => [e, s - l]), w, min].filter(ok).map((a) => [Math.ceil(a / 5) * 5, Math.floor(a / 5) * 5, a].find(ok));
  return c.length ? fromM(c.sort((a, b) => Math.abs(a - w) - Math.abs(b - w) || b - a)[0]) : null;
}
// change l'heure : pour un élément qui se répète, seulement ce jour-là
function setAt(id, dt, time) { const x = S[id]; if (x.t === 'sched' || x.rep) put('day-' + dt, { ...day(dt), t: 'day', mv: { ...day(dt).mv, [id]: time } }, true); else { const mv = { ...day(dt).mv }; if (mv[id]) { delete mv[id]; put('day-' + dt, { ...day(dt), mv }, true); } patch(id, { time, ...(x.anc ? { anc: '' } : {}) }, true); } }
const nameOf = (x) => x.title || look(cfg().types, x.type).n;
const clashTag = (x, dt) => { const k = clash(x, dt); return k ? ` ${btn('fix1', `⚠ ${k.f} ${tm(k.at)}`, 'tag', { id: x.id, d: dt }, T('Pendant la prière. Décaler', 'During prayer. Move it'))}` : ''; };
const whenNote = (x, dt) => [x.anc && !x.moved ? (ANCS().find((a) => a[0] === x.anc) || [])[1] : '', x.moved ? T('décalé ce jour', 'moved this day') : '', x.note, pauses(x, dt)].filter(Boolean).join(' · ');
const clashCard = (dt) => { const l = clashes(dt); return l.length ? `<section class="card alert" role="alert"><div class="ch"><h2>⚠ ${T(`${l.length > 1 ? l.length + ' choses tombent' : 'Une chose tombe'} pendant une prière`, `${l.length} item${l.length > 1 ? 's' : ''} during a prayer`)}</h2>${l.length > 1 ? btn('fixAll', T('Tout décaler', 'Move all'), 'btn k', { d: dt }) : ''}</div>${l.map(([x, k]) => { const f = freeSlot(dt, x); return `<div class="it"><div class="tx">${esc(nameOf(x))}<small>${tm(x.time)} · ${k.f} ${T('à', 'at')} ${tm(k.at)}</small></div>${f ? btn('fix1', T('Mettre à ', 'Move to ') + tm(f), 'btn', { id: x.id, d: dt }) : `<span class="mut sm">${T('aucun créneau libre', 'no free slot')}</span>`}</div>`; }).join('')}</section>` : ''; };
// signale un conflit juste après un enregistrement
function warnAfter(id, dt) { const x = S[id] && agenda(dt).find((y) => y.id === id), k = x && clash(x, dt), f = k && freeSlot(dt, x); if (k) toast(T(`⚠ « ${nameOf(x)} » tombe pendant ${k.f} (${tm(k.at)})`, `⚠ “${nameOf(x)}” is during ${k.f} (${tm(k.at)})`), f ? () => A.fix1({ id, d: dt }) : null, f ? T('Mettre à ', 'Move to ') + tm(f) : ''); }

function fastNote(dt) {
  const [m, d] = hijriN(dt), w = dow(dt);
  if (m === 10 && d === 1) return T('Aïd al-Fitr : on ne jeûne pas ce jour-là.', 'Eid al-Fitr: no fasting that day.');
  if (m === 12 && d === 10) return T('Aïd al-Adha : on ne jeûne pas ce jour-là.', 'Eid al-Adha: no fasting that day.');
  if (m === 12 && d > 10 && d < 14) return T('Jour de Tachriq : on ne jeûne pas.', 'Day of Tashriq: no fasting.');
  if (m === 9) return T(`Ramadan, jour ${d}.`, `Ramadan, day ${d}.`);
  const l = [m === 12 && d === 9 && T('jour d’Arafa', 'day of Arafah'), m === 12 && d < 9 && T('dix premiers jours de Dhou al-Hijja', 'first ten days of Dhul-Hijjah'), m === 1 && d === 10 && T('Achoura', 'Ashura'), m === 1 && d === 9 && T('veille d’Achoura', 'eve of Ashura'), m === 10 && d > 1 && T('six jours de Chawwal', 'six days of Shawwal'), d > 12 && d < 16 && T('jour blanc', 'white day'), w === 0 && T('lundi', 'Monday'), w === 3 && T('jeudi', 'Thursday')].filter(Boolean);
  return l.length ? T('Jeûne recommandé : ', 'Recommended fast: ') + l.join(', ') + '.' : '';
}

/* sauvegarde de l'appli « Mes prières » : {months:{'2026-12':{days:{'05':{p:{fajr:'ok'},r,j,kahf}}}}, cfg:{method,asr}, extra:{owedBefore,sadaqa:[{id,d,a,t}]}} */
function readBackup(txt) {
  const a = txt.indexOf('{'), z = txt.lastIndexOf('}'); if (a < 0 || z < a) return null; const raw = txt.slice(a, z + 1); let o;
  try { o = JSON.parse(raw); } catch { try { o = JSON.parse(raw.replace(/[“”„]/g, '"')); } catch { return null; } }
  if (!o || !o.months || typeof o.months !== 'object') return null; const days = {}, c = o.cfg || {}, x = o.extra || {};
  for (const [m, v] of Object.entries(o.months)) for (const [n, q] of Object.entries((v && v.days) || {})) {
    const dt = `${m}-${n}`; if (!/^\d{4}-\d\d-\d\d$/.test(dt) || iso(D(dt)) !== dt || !q || typeof q !== 'object') continue;
    const pray = {}; for (const [k] of PRAY) if (['ok', 'late', 'miss'].includes((q.p || {})[k])) pray[k] = q.p[k];
    const e = q.r === true, fast = ['fast', 'qada', 'owed'].includes(q.j) ? q.j : e && hijriN(dt)[0] === 9 ? 'owed' : '';
    if (Object.keys(pray).length || e || fast || q.kahf === true) days[dt] = { pray, exempt: e, fast, kahf: q.kahf === true };
  }
  return { days, pm: ['12,12', '15,15', '18,17'].includes(c.method) ? c.method : '', pa: ['1', '2'].includes(String(c.asr)) ? String(c.asr) : '', owed0: Math.min(9999, Math.max(0, Math.round(num(x.owedBefore)))),
    sadaqa: (Array.isArray(x.sadaqa) ? x.sadaqa : []).filter((g) => g && num(g.a) > 0 && /^\d{4}-\d\d-\d\d$/.test(g.d) && iso(D(g.d)) === g.d && /^\d{1,20}$/.test(String(g.id))) };
}
// mine : en cas de différence, ce qui est déjà dans le planner gagne
function importBackup(b, mine, sad) {
  const old = {}, set = (id, d) => { if (JSON.stringify(S[id]) === JSON.stringify(d)) return false; old[id] = S[id] || null; return put(id, d, true); }; let days = 0, gifts = 0;
  for (const [dt, n] of Object.entries(b.days)) {
    const c = day(dt), had = Object.values(c.pray || {}).some(Boolean), o = { ...c, t: 'day' };
    const pray = mine ? { ...n.pray, ...Object.fromEntries(Object.entries(c.pray || {}).filter((x) => x[1])) } : { ...c.pray, ...n.pray };
    if (!mine) { o.exempt = n.exempt; if (n.fast) o.fast = n.fast; } else { if (c.exempt == null && !had && n.exempt) o.exempt = true; if (!c.fast && n.fast) o.fast = n.fast; }
    if (Object.keys(pray).length) o.pray = pray; if (n.kahf) o.kahf = true; if (o.exempt === false && c.exempt == null) delete o.exempt;
    if (set('day-' + dt, o)) days++;
  }
  const s0 = S.cfg || {}, c = { ...s0, t: 'cfg', ...(S.cfg ? {} : { pre: true }) }; for (const k of ['pm', 'pa', 'owed0']) if (b[k] && (!mine || !s0[k])) c[k] = b[k];
  if (['pm', 'pa', 'owed0'].some((k) => c[k] !== s0[k])) set('cfg', c);
  if (sad) for (const g of b.sadaqa) { const id = 'exp-sadaqa' + g.id; if (!S[id] && set(id, { t: 'exp', o: +g.id, amt: Math.round(num(g.a) * 100) / 100, title: 'Sadaqa' + (g.t ? ' · ' + String(g.t).slice(0, 60) : ''), date: g.d, cat: 'aut' })) gifts++; }
  return { days, gifts, old };
}

/* ---------- interface ---------- */
const TABS = () => [['today', T('Aujourd’hui', 'Today')], ['prayer', T('Prière', 'Prayer')], ['work', T('Travail', 'Work')], ['calendar', T('Calendrier', 'Calendar')], ['groceries', T('Courses', 'Groceries')], ['selfcare', T('Soins', 'Self-care')], ['fitness', T('Sport', 'Fitness')], ['notebook', T('Carnet', 'Notebook')], ['money', T('Budget', 'Money')], ['rules', T('Règles', 'Rules')]];
let ui = { tab: 'today', dt: today(), day0: today(), ym: today().slice(0, 7), work: 'day', money: 'month', sc: 'routine', prio: 'med', cat: '', list: '', page: '', tool: 'type', ink: '#141011', draft: {} };
const dv = (id, d = '') => esc(ui.draft[id] ?? d);
const attrs = (o) => Object.entries(o).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
const btn = (a, label, cls = 'btn', o = {}, aria) => `<button type="button" class="${cls}" data-a="${a}"${attrs(o)}${aria ? ` aria-label="${esc(aria)}" title="${esc(aria)}"` : ''}>${label}</button>`;
const plus = (a, o, l) => btn(a, '+', 'rd k', o, l || T('Ajouter', 'Add'));
const PR = () => [['high', T('Haute', 'High'), '#cc3d4a'], ['med', T('Moyenne', 'Medium'), '#dc8527'], ['low', T('Basse', 'Low'), '#4c8f7c'], ['no', T('Aucune', 'None'), '#9b908c']];
const prC = (p) => (PR().find((x) => x[0] === p) || PR()[3])[2];
const dotC = (c) => `<i class="dot" style="--c:${esc(c)}"></i>`;
const drop1 = '<svg width="20" height="26" viewBox="0 0 20 26"><path d="M10 1C14 8 18 12 18 17a8 8 0 0 1-16 0C2 12 6 8 10 1z"/></svg>';
const ring = (n, p, isOn) => `<span class="ring"><svg viewBox="0 0 42 42" fill="none" stroke="currentColor" stroke-width="3.5"><circle cx="21" cy="21" r="18" opacity="${isOn ? .3 : .15}"/><circle cx="21" cy="21" r="18" opacity="${p ? .65 : 0}" pathLength="100" stroke-dasharray="${p} 100" stroke-linecap="round"/></svg>${n}</span>`;
function stones(ps, big = true) { // de bas en haut : programme, bien-être, travail, suivis
  const st = [[85, 165, 74, 31, 'var(--gr)'], [88, 119, 62, 26, 'var(--pk)'], [84, 79, 52, 22, 'var(--or)'], [82, 43, 39, 18, 'var(--be)']];
  const u = big ? 'b' : 's';
  return `<svg viewBox="0 0 170 204" role="img" aria-label="${T('Pile de galets', 'Stone stack')}" ${big ? '' : 'width="28" height="34"'}><ellipse cx="88" cy="195" rx="78" ry="7" fill="#000" opacity=".13"/>` + st.map(([x, y, a, b, c], i) =>
    `<clipPath id="${u}${i}"><rect x="${x - a}" y="${y - b}" width="${(2 * a * ps[i]) / 100}" height="${2 * b}"/></clipPath><ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="var(--in)"/><ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}" opacity=".42"/><g clip-path="url(#${u}${i})"><ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}"/><ellipse cx="${x - a * .2}" cy="${y - b * .42}" rx="${a * .55}" ry="${b * .3}" fill="#fff" opacity=".16"/></g>`).join('') +
    [[62, 38], [74, 48], [88, 36], [98, 47], [81, 42]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="#7a5f48" opacity=".6"/>`).join('') + '</svg>';
}
const nav2 = (a, label, back, backLabel) => '<div class="row">' + btn(a, '‹', 'rd', { n: -1 }, T('Précédent', 'Previous')) + `<h1>${label}</h1>` + btn(a, '›', 'rd', { n: 1 }, T('Suivant', 'Next')) + '</div>' + (back ? btn(a, backLabel, 'btn', { n: 0 }) : '');
function strip(sc) {
  const w = weekOf(ui.dt);
  return `<div class="row w" style="margin-top:16px">${btn('week', '‹', 'rd', { n: -7 }, T('Semaine précédente', 'Previous week'))}<span>${span(w)}</span>${btn('week', '›', 'rd', { n: 7 }, T('Semaine suivante', 'Next week'))}${btn('week', T('Aujourd’hui', 'Today'), 'btn', { n: 0 })}</div>
  <div class="week${sc ? ' sc' : ''}">${w.map((d) => { const st = stats(d), o = d === ui.dt; return `<button class="wd${o ? ' on' : ''}" data-a="goto" data-d="${d}" aria-label="${esc(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}"${o ? ' aria-current="date"' : ''}>${wdShort(d)}${ring(+d.slice(8), pct(sc ? st.self : st.all), o)}${sc ? `<small>${esc(cfg().sc[dow(d)] || '')}</small>` : ''}</button>`; }).join('')}</div>`;
}
// ligne à cocher
function line({ id, ok, past, a = 'tick', d, time, title, note, extra = '', edit, right = '', pre = '' }) {
  const c = ok ? 'ok' : past ? 'ko' : '';
  return `<div class="it ${c}"><button class="ck" role="checkbox" aria-checked="${!!ok}" aria-label="${esc(title)}" data-a="${a}" data-id="${id}"${d ? ` data-d="${d}"` : ''}><i>${ok ? '✓' : past ? '✕' : ''}</i></button>${time !== undefined ? `<span class="tm">${tm(time)}</span>` : ''}<div class="tx">${pre}<span>${esc(title)}</span>${extra}${note ? `<small>${esc(note)}</small>` : ''}</div>${right}${edit ? btn(edit, '•••', 'mo', { id }, T('Modifier', 'Edit') + ' ' + title) : ''}</div>`;
}
const empty = (t) => `<p class="empty">${t}</p>`;
const ch = (title, right) => `<div class="ch"><h2>${title}</h2><span class="mut sm">${right[0] || ''}</span>${right[1] || ''}</div>`;
const fr = (c) => `${c[0]}/${c[1]}`;

const V = {};
V.today = () => {
  const dt = ui.dt, s = stats(dt), past = dt < today(), dd = day(dt), c = cfg();
  const tasks = tasksOn(dt), wos = all('wo').filter((x) => x.date === dt).sort(byTime);
  const box = (title, x, color, rows, tab) => `<div><div class="row"><h3>${title}</h3><b class="sp">${pct(x)}%</b></div><div class="pb" style="--c:${color}"><i style="width:${pct(x)}%"></i></div><span class="mut sm">${T(`${x[0]} sur ${x[1]} fait${x[0] > 1 ? 's' : ''}`, `${x[0]} of ${x[1]} done`)}</span>${rows}${btn('tab', T('Ouvrir', 'Open') + ' →', 'lnk', { t: tab })}</div>`;
  const strike = (o, t) => (o ? `<s class="mut">${esc(t)}</s>` : esc(t));
  const up = []; for (let i = 1; i <= 7; i++) events(add(today(), i)).forEach((e) => up.push([add(today(), i), e]));
  const rem = all('rem'), open = rem.filter((r) => !r.done), sch = on('sched', dt).sort(byTime), tr = on('track', dt), hb = on('habit', dt);
  const moods = T(['Lourd', 'Bas', 'Moyen', 'Bien', 'Top'], ['Heavy', 'Low', 'Okay', 'Good', 'Bright']);
  return `${(!S.cfg || S.cfg.pre) && ready ? `<section class="card" style="margin-bottom:16px"><h2>${T('Bienvenue dans ton planner', 'Welcome to your planner')}</h2><p class="mut" style="margin:6px 0 14px">${T('Pars d’un modèle de routine que tu modifies ensuite, ou d’une page vide.', 'Start from a sample routine you can edit, or from a blank page.')}</p><div class="row w">${btn('starter', T('Partir du modèle', 'Use the sample'), 'btn k')}${btn('blank', T('Commencer vide', 'Start blank'))}</div></section>` : ''}
  <section class="card hero"><div><h1>${wdLong(dt)}</h1><button data-a="label" class="lnk mut">${fmt(dt, { day: 'numeric', month: 'long' })} · ${esc(dd.label || T('nommer la journée', 'name this day'))}</button></div>
  ${stones([s.sched, s.well, s.work, s.track].map(pct))}
  <div><div class="big">${pct(s.all)}%</div><span class="mut sm">${T(`${s.all[0]} sur ${s.all[1]} faits · ${s.all[1] - s.all[0]} à faire`, `${s.all[0]} of ${s.all[1]} done · ${s.all[1] - s.all[0]} not done`)}</span>
  <div class="leg">${[[T('Suivis', 'Trackers'), s.track, 'var(--be)'], [T('Travail', 'Work'), s.work, 'var(--or)'], [T('Bien-être', 'Wellness'), s.well, 'var(--pk)'], [T('Programme', 'Schedule'), s.sched, 'var(--gr)']].map(([n, x, k]) => `<i class="dot" style="--c:${k}"></i><span>${n}</span><span class="mut">${fr(x)}</span>`).join('')}</div></div></section>
  ${strip()}${clashCard(dt)}
  <section class="card" style="margin-top:16px"><div class="ch"><h2>${T('Prières', 'Prayers')}</h2><span class="mut sm">${dd.exempt ? T('Dispensée', 'Exempt') : fr(prayed(dt))}</span>${btn('tab', T('Ouvrir', 'Open'), 'btn', { t: 'prayer' })}</div>${dd.exempt ? '' : `<div class="p5">${PRAY.map(([k, f]) => { const v = (dd.pray || {})[k]; return `<button class="${isP(v) ? 'ok' : v === 'miss' ? 'ko' : ''}" data-a="prayT" data-k="${k}" role="checkbox" aria-checked="${isP(v)}"><span class="ck"><i>${isP(v) ? '✓' : v === 'miss' ? '✕' : ''}</i></span>${f}<small>${ptm(ptimes(dt)[k])}</small></button>`; }).join('')}</div>`}</section>
  <section class="card tri">${box(T('Travail', 'Work'), s.work, 'var(--or)', tasks.slice(0, 4).map((x) => `<div class="row">${dotC(prC(x.prio))}<span>${strike(x.done, x.title)}</span></div>`).join(''), 'work')}
  ${box(T('Sport', 'Fitness'), s.fit, 'var(--or)', wos.map((x) => { const y = look(c.types, x.type); return `<div class="row">${dotC(y.c)}<span>${strike(x.done, y.n)}</span><span class="mut sm sp">${[tm(x.time), x.len ? mins(x.len) : ''].filter(Boolean).join(' · ')}</span></div>`; }).join(''), 'fitness')}
  ${box(T('Soins', 'Self-care'), s.self, 'var(--pk)', SECS().map(([k, n, col2]) => `<div class="row">${dotC(col2)}<span>${n}</span><span class="mut sm sp">${fr(cnt(on('step', dt).filter((x) => x.sec === k), dt))}</span></div>`).join(''), 'selfcare')}</section>
  <div class="g g3"><section class="card">${ch(T(`Programme de ${wdLong(dt).toLowerCase()}`, `${wdLong(dt)} schedule`), [fr(s.sched), plus('eSched')])}${sch.map((x) => line({ ...x, ok: done(dt, x.id), past, time: x.time || '', note: whenNote(x, dt), extra: clashTag(x, dt), edit: 'eSched' })).join('') || empty(T('Rien de prévu. Ajoute une étape avec +, elle peut revenir chaque semaine.', 'Nothing planned. Add a step with +; it can repeat every week.'))}</section>
  <section class="card">${ch(T('Suivis', 'Trackers'), [fr(cnt(tr, dt)), plus('eTrack')])}${tr.map((x) => line({ ...x, ok: done(dt, x.id), past, note: [x.count ? T('Jour ', 'Day ') + (Math.round((D(dt) - D(x.from)) / 864e5) + 1) : '', x.note].filter(Boolean).join(' · '), edit: 'eTrack' })).join('') || empty(T('Vitamines, lecture… ajoute ce que tu veux suivre.', 'Vitamins, reading… add what you want to track.'))}
  <div class="sub">${T('Eau', 'Water')}<span>${T(`${dd.water || 0} verre${dd.water > 1 ? 's' : ''} sur ${c.water}`, `${dd.water || 0} of ${c.water} glasses`)}</span></div><div class="drops">${[...Array(c.water)].map((_, i) => btn('water', drop1, i < (dd.water || 0) ? 'on' : '', { n: i + 1 }, T(`${i + 1} verres`, `${i + 1} glasses`))).join('')}</div>
  <div class="sub">${T('Humeur', 'Mood')}<span>${dd.mood ? moods[dd.mood - 1] : ''}</span></div><div class="opts">${moods.map((m, i) => btn('mood', m, 'chip' + (dd.mood === i + 1 ? ' on' : ''), { n: i + 1 })).join('')}</div>
  <div class="sub">${T('Énergie', 'Energy')}<span>${dd.energy ? T(`${dd.energy} sur 5`, `${dd.energy} of 5`) : ''}</span></div><div class="opts">${[1, 2, 3, 4, 5].map((i) => btn('energy', i, 'chip' + (dd.energy === i ? ' on' : ''), { n: i })).join('')}</div></section>
  <div><section class="card">${ch(T('À venir', 'Coming up'), ['', btn('tab', T('Calendrier', 'Calendar'), 'btn', { t: 'calendar' })])}${up.map(([d, e]) => `<div class="it"><i class="dot" style="--c:${esc(e.color)}"></i><div class="tx">${esc(e.title)}<small>${wdShort(d)} ${short(d)} ${tm(e.time)}</small></div></div>`).join('') || empty(T('Rien dans les 7 prochains jours', 'Nothing in the next 7 days'))}</section>
  <section class="card">${ch(T('Rappels', 'Reminders'), [T(`${open.length} en cours`, `${open.length} open`), plus('eRem')])}${rem.filter((r) => !r.done || r.done === today()).map((x) => line({ ...x, ok: x.done, a: 'tickRem', edit: 'eRem' })).join('') || empty(T('Rien à retenir. Ajoute avec + : ça reste affiché chaque jour jusqu’à ce que tu coches.', 'Nothing to remember. Add something with + and it stays every day until you check it off.'))}</section>
  <section class="card">${ch(T('Habitudes', 'Habits'), [fr(cnt(hb, dt)), plus('eHabit')])}${hb.map((x) => line({ ...x, ok: done(dt, x.id), past, edit: 'eHabit', extra: `<div class="dots" aria-hidden="true">${[6, 5, 4, 3, 2, 1, 0].map((n) => `<i class="${done(add(dt, -n), x.id) ? 'on' : ''}"></i>`).join('')}</div>` })).join('') || empty(T('Chaque habitude montre ses 7 derniers jours.', 'Each habit shows its last 7 days.'))}</section></div></div>`;
};
const PST = () => [['ok', T('À l’heure', 'On time'), 'var(--ok)'], ['late', T('En retard', 'Late'), 'var(--or)'], ['miss', T('Manquée', 'Missed'), 'var(--no)']];
V.prayer = () => {
  const dt = ui.dt, dd = day(dt), p = dd.pray || {}, t = ptimes(dt), n = nextPrayer(), now = new Date(), c = cfg(), w = weekOf(dt), ym = dt.slice(0, 7), days = [...Array(lastDay(ym))].map((_, i) => inMonth(ym, i + 1));
  const cur = dt === today() ? PRAY.filter(([k]) => t[k] <= now).map((x) => x[0]).pop() : '', live2 = days.filter((d) => d <= today() && !day(d).exempt), k3 = PST().map(([v]) => live2.reduce((s, d) => s + PRAY.filter(([k]) => (day(d).pray || {})[k] === v).length, 0));
  let streak = 0; for (let d = today(), i = 0; i < 1500; i++, d = add(d, -1)) { if (day(d).exempt) continue; if (prayed(d)[0] === 5) streak++; else if (d !== today()) break; }
  const fd = all('day'), owed = fd.filter((x) => x.fast === 'owed').length + (c.owed0 || 0), made = fd.filter((x) => x.fast === 'qada').length, left = Math.max(0, owed - made);
  return `<section class="card sum"><div><span id="pnl">${T('Prochaine prière', 'Next prayer')} : ${n.f}, ${ptm(n.t)}</span><div class="big" id="pcd">${pLeft(n)}</div><span class="mut">${cap(fmt(today(), { day: 'numeric', month: 'long' }))} · ${hijri(today())}</span></div>
  <div class="tiles"><div>${T('Aujourd’hui', 'Today')}<b>${day(today()).exempt ? '–' : fr(prayed(today()))}</b></div><div>${T('Jours complets d’affilée', 'Full days in a row')}<b>${streak}</b></div><div>${T('Ramadan à rattraper', 'Fasts to make up')}<b>${left} ${T(left > 1 ? 'jours' : 'jour', left === 1 ? 'day' : 'days')}</b></div></div></section>
  <div class="row w" style="margin-top:16px">${btn('week', '‹', 'rd', { n: -7 }, T('Semaine précédente', 'Previous week'))}<span>${span(w)}</span>${btn('week', '›', 'rd', { n: 7 }, T('Semaine suivante', 'Next week'))}${btn('week', T('Aujourd’hui', 'Today'), 'btn', { n: 0 })}</div>
  <div class="week">${w.map((d) => `<button class="wd${d === dt ? ' on' : ''}" data-a="goto" data-d="${d}" aria-label="${esc(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}"${d === dt ? ' aria-current="date"' : ''}>${wdShort(d)}${ring(+d.slice(8), pct(prayed(d)), d === dt)}</button>`).join('')}</div>
  ${clashCard(dt)}<div class="pr5">${PRAY.map(([k, f, ar, a, b]) => `<section class="card${k === cur ? ' cur' : ''}"><div class="sky" style="--a:${a};--b:${b}"><span lang="ar" dir="rtl">${ar}</span><b>${ptm(t[k])}</b><span>${k === 'dhuhr' && dow(dt) === 4 ? 'Jumu’a' : f}</span></div>${dd.exempt ? `<p class="empty" style="text-align:center">${T('Dispensée', 'Exempt')}</p>` : PST().map(([v, l]) => btn('pray', l, `chip ${v}${p[k] === v ? ' on' : ''}`, { k, v }, `${f} : ${l}`).replace('<button', `<button aria-pressed="${p[k] === v}"`)).join('')}</section>`).join('')}</div>
  <div class="g g2"><section class="card">${ch(T('Mon tapis', 'My rug') + ' · ' + monthName(ym), [`${live2.reduce((s, d) => s + prayed(d)[0], 0)}/${live2.length * 5}`, `<span class="row" style="gap:6px">${btn('rugM', '‹', 'rd', { n: -1 }, T('Mois précédent', 'Previous month'))}${btn('rugM', '›', 'rd', { n: 1 }, T('Mois suivant', 'Next month'))}</span>`])}<div class="rug" style="--n:${days.length}">${PRAY.map(([k]) => days.map((d) => `<i class="${day(d).exempt ? 'ex' : (day(d).pray || {})[k] || (d > today() ? 'fu' : '')}"></i>`).join('')).join('')}</div>
  <div class="lg" style="margin-top:12px">${PST().map(([, l, x], i) => `<span>${dotC(x)}${l} <b>${k3[i]}</b></span>`).join('')}</div><p class="empty">${T('Une colonne par jour, de Fajr en haut à Isha en bas.', 'One column per day, Fajr at the top to Isha at the bottom.')}</p></section>
  <div><section class="card"><h2>${T('Ce jour-là', 'This day')}</h2><div class="chips">${btn('exempt', T('Dispensée de prière', 'Exempt from prayer'), 'chip' + (dd.exempt ? ' on' : ''))}${dow(dt) === 4 ? btn('kahf', T('Al-Kahf lue', 'Al-Kahf read'), 'chip' + (dd.kahf ? ' on' : '')) : ''}</div><div class="sub">${T('Jeûne', 'Fasting')}</div><div class="chips">${[['fast', T('Jeûné', 'Fasted')], ['qada', T('Rattrapage fait', 'Made up')], ['owed', T('À rattraper', 'To make up')]].map(([v, l]) => btn('fast', l, 'chip' + (dd.fast === v ? ' on' : ''), { v })).join('')}</div><p class="empty">${fastNote(dt)}${dow(dt) === 4 ? ' ' + T('Vendredi : sourate Al-Kahf.', 'Friday: Surah Al-Kahf.') : ''}</p></section>
  <section class="card"><div class="ch"><h2>${T('Horaires', 'Times')}</h2>${btn('prayCfg', T('Régler', 'Adjust'))}</div><p class="empty">${T(`Calculés pour Paris. Lever du soleil à ${ptm(t.sunrise)}. Quelques minutes d’écart sont possibles avec ta mosquée.`, `Calculated for Paris. Sunrise at ${ptm(t.sunrise)}. They may differ from your mosque by a few minutes.`)}</p><a class="lnk" style="color:inherit" href="https://mazouzisouad.github.io/Prieres/" target="_blank" rel="noopener">${T('Ouvrir « Mes prières »', 'Open “Mes prières”')} →</a></section>
  <section class="card"><h2>${T('Mes anciennes coches', 'My earlier records')}</h2><p class="empty">${T('Récupère ici tout ce que tu as coché dans « Mes prières ».', 'Bring in everything you ticked in “Mes prières”.')}</p>${btn('prayImp', T('Importer ma sauvegarde', 'Import my backup'), 'btn k wide')}</section></div></div>`;
};
const taskLine = (x, more) => line({ ...x, time: undefined, ok: x.done, a: 'tickTask', past: x.date < today(), edit: 'eTask', note: x.nt ?? [tm(x.time), whenNote(x, x.date)].filter(Boolean).join(' · '), extra: clashTag(x, x.date), pre: `<i class="dot" style="--c:${prC(x.prio)};margin-right:7px"></i>`, right: more || '' });
V.work = () => {
  const dt = ui.dt, seg = `<div class="seg">${[['day', T('Jour', 'Day')], ['week', T('Semaine', 'Week')]].map(([k, n]) => btn('set', n, ui.work === k ? 'on' : '', { k: 'work', v: k })).join('')}</div>`;
  const w = weekOf(dt), wk = ui.work === 'week', on1 = tasksOn;
  const head = `<div class="row w head">${seg}${nav2(wk ? 'week7' : 'day1', wk ? span(w) : cap(fmt(dt, { weekday: 'long', day: 'numeric', month: 'short' })), !w.includes(today()) || (!wk && dt !== today()), T('Aujourd’hui', 'Today'))}<span class="sp"></span>${plus('eTask')}</div>`;
  if (wk) return head + `<div class="scroll"><div class="wk7">${w.map((d) => `<section class="card"><h3>${wdShort(d)} ${+d.slice(8)}</h3>${on1(d).map((x) => taskLine(x)).join('') || empty('—')}${btn('eTask', '+ ' + T('Tâche', 'Task'), 'lnk mut', { d })}</section>`).join('')}</div></div>`;
  const l = on1(dt), late = all('task').filter((x) => !x.done && x.date < today()).sort((a, b) => a.date.localeCompare(b.date)), nx = all('task').filter((x) => !x.done && x.date > today() && x.date <= add(today(), 7)).map((x) => atT(x, x.date)).sort((a, b) => a.date.localeCompare(b.date));
  return head + `<div class="g g2"><section class="card">${ch(dt === today() ? T('Au programme aujourd’hui', 'Today’s agenda') : T('Au programme', 'Agenda'), [fr(cntD(l)) + T(' faites', ' done')])}
  <form data-f="task"><div class="row"><input id="d-task" value="${dv('d-task')}" placeholder="${T('Ajouter une tâche', 'Add a task')}" aria-label="${T('Tâche', 'Task')}"><input id="d-tasktime" type="time" value="${dv('d-tasktime')}" style="width:112px;flex:none" aria-label="${T('Heure', 'Time')}"></div>
  <div class="chips">${PR().map(([k, n, c]) => btn('set', dotC(c) + n, 'chip' + (ui.prio === k ? ' on' : ''), { k: 'prio', v: k })).join('')}</div><button class="btn k wide">${T('Ajouter la tâche', 'Add task')}</button></form>
  <div style="margin-top:12px">${l.map((x) => taskLine(x)).join('') || empty(T('Rien de prévu. Ajoute une tâche ci-dessus.', 'Nothing planned yet. Add a task above.'))}</div></section>
  <div><section class="card">${ch(T('En retard', 'Carried over'), [String(late.length), late.length ? btn('moveAll', T('Tout à aujourd’hui', 'Move all to today')) : ''])}${late.map((x) => taskLine({ ...x, nt: wdShort(x.date) + ' ' + short(x.date) }, btn('moveTask', T('Auj.', 'Today'), 'btn', { id: x.id }))).join('') || empty(T('Rien en retard.', 'All caught up.'))}</section>
  <section class="card">${ch(T('7 prochains jours', 'Next 7 days'), [String(nx.length)])}${nx.map((x) => taskLine({ ...x, nt: wdShort(x.date) + ' ' + short(x.date) + ' ' + tm(x.time) })).join('') || empty(T('Rien de prévu sur 7 jours.', 'Nothing planned for the next 7 days.'))}</section></div></div>`;
};
const monthGrid = (ym) => { const s = monday(ym + '-01'), n = Math.ceil((dow(ym + '-01') + lastDay(ym)) / 7) * 7; return [...Array(n)].map((_, i) => add(s, i)); };
V.calendar = () => {
  const ym = ui.ym, hi = []; for (let i = 1; i <= lastDay(ym); i++) events(inMonth(ym, i)).forEach((e) => hi.push([inMonth(ym, i), e]));
  return `<div class="row w head">${nav2('month', monthName(ym), ym !== today().slice(0, 7), T('Ce mois-ci', 'This month'))}<span class="sp"></span>${plus('eEvent')}</div>
  <section class="card cal">${dayNames().map((d) => `<span>${wdShort(d)}</span>`).join('')}${monthGrid(ym).map((d) => `<button class="cd${d.slice(0, 7) !== ym ? ' out' : ''}${d === today() ? ' now' : ''}" data-a="openDay" data-d="${d}" aria-label="${esc(fmt(d, { day: 'numeric', month: 'long' }))}, ${events(d).length} ${T('événement(s)', 'event(s)')}"><b>${+d.slice(8)}</b>${day(d).label ? `<span class="ev">${esc(day(d).label)}</span>` : ''}${events(d).slice(0, 3).map((e) => `<span class="ev" style="--c:${esc(e.color)}">${clash(e, d) ? '⚠ ' : ''}${tm(e.time)} ${esc(e.title)}</span>`).join('')}</button>`).join('')}</section>
  <section class="card" style="margin-top:16px">${ch(T('Les temps forts du mois', 'This month’s highlights'), [String(hi.length)])}${hi.map(([d, e]) => `<div class="it"><i class="dot" style="--c:${esc(e.color)}"></i><div class="tx">${esc(e.title)}${clashTag(e, d)}<small>${[wdShort(d) + ' ' + short(d), tm(e.time), e.note].filter(Boolean).map(esc).join(' · ')}</small></div>${btn('eEvent', '•••', 'mo', { id: e.id }, T('Modifier', 'Edit'))}</div>`).join('') || empty(T('Touche un jour pour ajouter un événement.', 'Tap a day to add an event.'))}</section>`;
};
V.groceries = () => {
  const L = all('list').reverse(), cur = L.find((l) => l.id === ui.list) || L[0], w = weekOf(ui.dt), n = cur ? [cur.items.filter((i) => i.ok).length, cur.items.length] : [0, 0];
  return `<div class="g side" style="margin-top:0"><section class="card">${ch(T('Listes', 'Lists'), ['', plus('eList')])}${L.map((l) => btn('set', `<span class="row"><span>${esc(l.title)}</span><span class="sp sm">${l.items.filter((i) => i.ok).length}/${l.items.length}</span></span>${l.note ? `<small>${esc(l.note)}</small>` : ''}`, 'gl' + (l === cur ? ' on' : ''), { k: 'list', v: l.id })).join('') || empty(T('Crée ta première liste avec +.', 'Create your first list with +.'))}</section>
  <section class="card">${cur ? `${ch(esc(cur.title), [fr(n) + T(' pris', ' got'), btn('eList', '•••', 'mo', { id: cur.id }, T('Modifier la liste', 'Edit list'))])}${cur.note ? `<p class="mut">${esc(cur.note)}</p>` : ''}
  <form data-f="item" class="row" style="margin:10px 0"><input id="d-item" value="${dv('d-item')}" placeholder="${T('Ajouter un article', 'Add item')}" aria-label="${T('Article', 'Item')}"><input id="d-qty" value="${dv('d-qty')}" placeholder="${T('Qté', 'Qty')}" aria-label="${T('Quantité', 'Quantity')}" style="width:76px;flex:none"><button class="btn k">${T('Ajouter', 'Add')}</button></form>
  ${cur.items.map((i) => line({ id: i.id, title: i.n, note: i.q, ok: i.ok, a: 'tickItem', right: btn('delItem', '✕', 'mo', { id: i.id }, T('Retirer', 'Remove') + ' ' + i.n) })).join('') || empty(T('La liste est vide.', 'This list is empty.'))}` : empty(T('Aucune liste ouverte.', 'No list open.'))}</section></div>
  <section class="card" style="margin-top:16px"><div class="ch"><h2>${T('Repas de la semaine', 'Meals this week')}</h2>${btn('copyMeals', T('Copier la semaine passée', 'Copy last week'))}</div><div class="row">${btn('week', '‹', 'rd', { n: -7 }, T('Semaine précédente', 'Previous week'))}<span>${span(w)}</span>${btn('week', '›', 'rd', { n: 7 }, T('Semaine suivante', 'Next week'))}</div>
  <div class="scroll" style="padding:2px"><div class="meals">${w.map((d) => `<div class="${d === today() ? 'now' : ''}"><div class="row"><b>${wdShort(d)}</b><span class="sp mut">${+d.slice(8)}</span></div>${mealsOf(d).map((m, i) => `<button class="meal" data-a="eMeal" data-d="${d}" data-n="${i}"><small>${esc(m.n)}</small>${m.x ? esc(m.x) : `<span class="mut">${T('À prévoir', 'Tap to plan')}</span>`}</button>`).join('')}${btn('eMeal', '+ ' + T('Repas', 'Meal'), 'lnk mut sm', { d, n: -1 })}</div>`).join('')}</div></div></section>`;
};
const mealsOf = (d) => (S['meals-' + d] ? S['meals-' + d].m : [T('Petit-déj', 'Breakfast'), T('Déjeuner', 'Lunch'), T('Dîner', 'Dinner')].map((n) => ({ n, x: '' })));
V.selfcare = () => {
  const dt = ui.dt, pr = all('prod'), seg = `<div class="row" style="justify-content:center;margin-bottom:14px"><div class="seg">${btn('set', 'Routine', ui.sc === 'routine' ? 'on' : '', { k: 'sc', v: 'routine' })}${btn('set', T('Produits', 'Products') + ' ' + pr.length, ui.sc === 'prod' ? 'on' : '', { k: 'sc', v: 'prod' })}</div></div>`;
  if (ui.sc === 'prod') return seg + `<div class="g gn">${SECS().map(([k, n, c]) => { const l = pr.filter((p) => p.sec === k); return `<section class="card">${ch(dotC(c) + ' ' + n, [String(l.length), plus('eProd', { sec: k })])}${l.map((p) => `<div class="it"><div class="tx">${esc(p.title)} ${p.buy ? `<span class="tag">${T('à acheter', 'to buy')}</span>` : ''}${p.note ? `<small>${esc(p.note)}</small>` : ''}</div>${p.buy ? btn('prodToList', T('+ Courses', '+ List'), 'btn sm', { id: p.id }) : ''}${btn('eProd', '•••', 'mo', { id: p.id }, T('Modifier', 'Edit') + ' ' + p.title)}</div>`).join('') || empty(T('Aucun produit ici.', 'No products here.'))}</section>`; }).join('')}</div>`;
  return seg + `<div class="row w"><h1>${cap(fmt(dt, { weekday: 'long', day: 'numeric', month: 'short' }))}</h1><span class="mut">${esc(cfg().sc[dow(dt)] || '')}</span>${btn('scName', T('Nommer le jour', 'Rename day'))}</div>${strip(1)}
  <div class="g gn">${SECS().map(([k, n, c]) => { const l = on('step', dt).filter((x) => x.sec === k); return `<section class="card">${ch(dotC(c) + ' ' + n, [fr(cnt(l, dt))])}${l.map((x) => { const v = { ...x, ...(day(dt).swap || {})[x.id] }; return line({ ...v, id: x.id, ok: done(dt, x.id), past: dt < today(), edit: 'eStep', extra: v.buy ? ` <em class="tag" style="font-style:normal">${T('à acheter', 'to buy')}</em>` : '', right: btn('swap', '⇄', 'rd', { id: x.id }, T('Remplacer', 'Swap') + ' ' + v.title) }); }).join('')}${btn('eStep', '+ ' + T('Ajouter une étape', 'Add step'), 'lnk mut', { sec: k })}</section>`; }).join('')}</div>`;
};
V.fitness = () => {
  const w = weekOf(ui.dt), c = cfg(), inW = (ws) => all('wo').filter((x) => x.date >= ws && x.date <= add(ws, 6)), l = inW(w[0]), ok = l.filter((x) => x.done), act = new Set(ok.map((x) => x.date)).size;
  let streak = 0, m = w[0]; if (ok.length < c.goal) m = add(m, -7); while (inW(m).filter((x) => x.done).length >= c.goal && streak < 520) { streak++; m = add(m, -7); }
  const by = c.types.concat({ id: '', ...look([], '') }).map((t) => { const z = ok.filter((x) => (t.id ? x.type === t.id : !c.types.some((y) => y.id === x.type))); return { ...t, k: z.length, m: z.reduce((s, x) => s + (x.len || 0), 0) }; }).filter((t) => t.k);
  const steps = w.reduce((s, d) => s + (day(d).steps || 0), 0), td = w.includes(today()) ? today() : ui.dt, tw = all('wo').filter((x) => x.date === td).sort(byTime), ym = td.slice(0, 7), yes = new Set(all('wo').filter((x) => x.done).map((x) => x.date));
  return `<div class="row w head">${nav2('week7', span(w), !w.includes(today()), T('Cette semaine', 'This week'))}<span class="sp"></span>${plus('eWo')}</div>
  <section class="card sum"><div><span>${T('Séances cette semaine', 'Workouts this week')}</span><div class="big">${ok.length}<span class="mut" style="font-size:.5em;font-weight:500"> /${c.goal}</span></div><p>${btn('goal', `<u>${T(`Objectif : ${c.goal} par semaine`, `Goal: ${c.goal} a week`)}</u>`, 'lnk')} ${ok.length >= c.goal ? T('· Objectif atteint 🎉', '· Goal reached 🎉') : ''}</p><span class="mut">${T('Prévues', 'Planned')} : ${fr(cntD(l))}</span></div>
  <div><div class="tiles"><div>${T('Temps total', 'Total time')}<b>${mins(ok.reduce((s, x) => s + (x.len || 0), 0))}</b></div><div>${T('Série', 'Week streak')}<b>${streak} ${T('sem.', 'wk')}</b></div><div>${T('Jours actifs', 'Active days')}<b>${act}/7</b></div><button data-a="steps">${T('Pas ✎', 'Steps ✎')}<b>${steps.toLocaleString(T('fr-FR', 'en-US'))}</b></button></div><div class="stk">${by.map((t) => `<i style="--c:${esc(t.c)};flex:${t.m || 20}"></i>`).join('')}</div><div class="lg">${by.map((t) => `<span>${dotC(t.c)}${esc(t.n)} <b>${t.k}</b>${t.m ? ' · ' + mins(t.m) : ''}</span>`).join('') || T('Coche une séance pour remplir la barre.', 'Check a workout to fill the bar.')}</div></div></section>
  <div class="g g2"><section class="card">${ch(T('Journal des séances', 'Workout log'), [`${act}/7`, btn('types', T('Modifier les types', 'Edit types'))])}${w.map((d) => { const x = l.filter((y) => y.date === d).sort(byTime); return `<div class="log"><div>${wdShort(d)}<small>${+d.slice(8)}</small></div><div>${x.map((y) => woLine(y)).join('') || `<p class="empty" style="padding:11px 0">${T('Repos', 'Rest')}</p>`}</div>${btn('eWo', '+', 'mo', { d }, T('Ajouter une séance', 'Add workout') + ' ' + wdLong(d))}</div>`; }).join('')}</section>
  <div><section class="card">${ch(td === today() ? T('Séances du jour', 'Today’s workouts') : wdLong(td), [fr(cntD(tw))])}${tw.map((y) => woLine(y)).join('') || empty(T('Jour de repos.', 'Rest day.'))}</section>
  <section class="card dark">${`<div class="ch"><h2>${T('Jours d’entraînement', 'Training days')}</h2><span class="sm">${cap(fmt(ym + '-01', { month: 'long' }))}</span></div>`}<div class="tr">${dayNames().map((d) => `<span>${wdShort(d).slice(0, 2)}</span>`).join('')}${'<b></b>'.repeat(dow(ym + '-01'))}${[...Array(lastDay(ym))].map((_, i) => { const d = inMonth(ym, i + 1); return `<i class="${yes.has(d) ? 'y' : d < today() ? 'past' : ''}${d === today() ? ' now' : ''}">${i + 1}</i>`; }).join('')}</div></section></div></div>`;
};
const woLine = (y) => { const t = look(cfg().types, y.type); return line({ id: y.id, title: t.n, ok: y.done, a: 'tickWo', past: y.date < today(), edit: 'eWo', pre: `<i class="dot" style="--c:${esc(t.c)};margin-right:7px"></i>`, note: [tm(y.time), y.len ? mins(y.len) : '', y.note, pauses(y, y.date)].filter(Boolean).join(' · '), extra: clashTag(y, y.date) }); };
V.money = () => {
  const mo = ui.money === 'month', w = weekOf(ui.dt), a = mo ? ui.ym + '-01' : w[0], b = mo ? inMonth(ui.ym, 31) : w[6], c = cfg(), cat = ui.cat || c.cats[0].id;
  const inc = incomes(a, b), bl = bills(a, b), ex = all('exp').filter((x) => x.date >= a && x.date <= b).sort((p, q) => q.date.localeCompare(p.date) || q.o - p.o), S0 = (l) => l.reduce((s, x) => s + x.amt, 0);
  const I = S0(inc), B = S0(bl), X = S0(ex), left = I - B - X, who = {}; inc.forEach((x) => { const k = x.who || T('Revenus', 'Income'); who[k] = (who[k] || 0) + x.amt; });
  const by = c.cats.concat({ id: '', ...look([], ''), n: T('Sans catégorie', 'No category') }).map((k) => ({ ...k, v: S0([...bl, ...ex].filter((x) => (k.id ? x.cat === k.id : !c.cats.some((y) => y.id === x.cat)))) })).filter((k) => k.v > 0), per = T(mo ? 'ce mois-ci' : 'cette semaine', mo ? 'this month' : 'this week');
  return `<div class="row w head"><div class="seg">${btn('set', T('Mois', 'Month'), mo ? 'on' : '', { k: 'money', v: 'month' })}${btn('set', T('Semaine', 'Week'), mo ? '' : 'on', { k: 'money', v: 'week' })}</div>${nav2(mo ? 'month' : 'week7', mo ? monthName(ui.ym) : span(w), mo ? ui.ym !== today().slice(0, 7) : !w.includes(today()), T('Maintenant', 'Now'))}</div>
  <section class="card sum"><div><span>${T('Reste', 'Left')} ${per}</span><div class="big"${left < 0 ? ' style="color:var(--no)"' : ''}>${eur(left)}</div><span class="mut">${T('Revenus', 'Income')} ${eur(I)} – ${T('dépensé', 'spent')} ${eur(B + X)}</span></div>
  <div><div class="tiles">${Object.entries(who).map(([n, v]) => `<div>${esc(n)}<b>${eur(v)}</b></div>`).join('')}<div>${T('Factures', 'Bills')}<b>${eur(B)}</b></div><div>${T('Dépenses', 'Spending')}<b>${eur(X)}</b></div></div><div class="stk">${by.map((k) => `<i style="--c:${esc(k.c)};flex:${k.v}"></i>`).join('')}${left > 0 ? `<span style="flex:${left}"></span>` : ''}</div><div class="lg">${by.map((k) => `<span>${dotC(k.c)}${esc(k.n)} <b>${eur(k.v)}</b></span>`).join('')}<span>${T('Reste', 'Left')} <b>${eur(left)}</b></span></div></div></section>
  <div class="g gn"><div><section class="card">${ch(T('Dépenses', 'Spending'), [eur(X)])}<form data-f="exp"><div class="row"><input id="d-amt" inputmode="decimal" value="${dv('d-amt')}" placeholder="0,00 €" aria-label="${T('Montant', 'Amount')}" style="width:104px;flex:none"><input id="d-what" value="${dv('d-what')}" placeholder="${T('Pour quoi (facultatif)', 'What for (optional)')}" aria-label="${T('Pour quoi', 'What for')}"></div><input id="d-expd" type="date" value="${dv('d-expd', today())}" aria-label="Date" style="margin-top:10px"><div class="chips">${c.cats.map((k) => btn('set', dotC(k.c) + esc(k.n), 'chip' + (cat === k.id ? ' on' : ''), { k: 'cat', v: k.id })).join('')}</div><button class="btn k wide">${T('Ajouter la dépense', 'Add expense')}</button></form>
  <div style="margin-top:10px">${ex.map((x) => { const k = look(c.cats, x.cat); return `<div class="it"><i class="dot" style="--c:${esc(k.c)}"></i><div class="tx">${esc(x.title || k.n)}<small>${esc(k.n)} · ${short(x.date)}</small></div><span class="amt">${eur(x.amt)}</span>${btn('eExp', '•••', 'mo', { id: x.id }, T('Modifier', 'Edit'))}</div>`; }).join('') || empty(T('Aucune dépense ', 'No expenses ') + per + '.')}</div></section>
  <section class="card">${ch(T('Où c’est parti', 'Where it went'), ['', btn('cats', T('Catégories', 'Categories'))])}${[...by].sort((p, q) => q.v - p.v).map((k) => `<div style="padding:7px 0"><div class="row"><span>${esc(k.n)}</span><span class="sp amt">${eur(k.v)}</span></div><div class="pb" style="--c:${esc(k.c)};margin-top:5px"><i style="width:${(k.v / (B + X)) * 100}%"></i></div></div>`).join('') || empty(T('Les dépenses se rangent ici par catégorie.', 'Spending is grouped here by category.'))}</section></div>
  <section class="card">${ch(T('Factures du mois', 'Monthly bills'), [`${bl.filter((x) => (x.paid || {})[x.m]).length}/${bl.length} ${T('payées', 'paid')}`, plus('eBill')])}${bl.map((x) => { const k = look(c.cats, x.cat); return line({ id: x.id, d: x.m, a: 'pay', title: x.title, ok: (x.paid || {})[x.m], note: `${k.n} · ${T('le', 'due')} ${short(x.at)}`, right: `<span class="amt">${eur(x.amt)}</span>`, edit: 'eBill' }); }).join('') || empty(T('Loyer, électricité, abonnements : ajoute-les une fois, ils reviennent chaque mois.', 'Rent, power, subscriptions: add them once and they return monthly.'))}</section>
  <section class="card">${ch(T('Revenus', 'Income'), [eur(I), plus('eInc')])}${inc.map((x) => `<div class="it">${x.who ? `<span class="chip sm" style="min-height:32px">${esc(x.who)}</span>` : ''}<div class="tx">${esc(x.title)}<small>${wdShort(x.at)} ${short(x.at)}</small></div><span class="amt">${eur(x.amt)}</span>${btn('eInc', '•••', 'mo', { id: x.id }, T('Modifier', 'Edit'))}</div>`).join('') || empty(T('Ajoute une paie, ponctuelle ou régulière.', 'Add a paycheck, one-off or recurring.'))}</section></div>`;
};
V.rules = () => { const l = all('rule'); return `<div class="row head"><h1>${T('Mes règles', 'My rules')}</h1><span class="sp"></span>${plus('eRule')}</div>${l.length ? `<div class="g gn">${l.map((r) => `<section class="card">${btn('eRule', esc(r.title) + (r.note ? `<small>${esc(r.note)}</small>` : ''), 'rule', { id: r.id })}</section>`).join('')}</div>` : `<section class="card">${empty(T('Écris ici les règles que tu te fixes : ce que tu fais, ce que tu ne fais plus.', 'Write the rules you set for yourself: what you do, what you no longer do.'))}</section>`}`; };

/* ---------- carnet ---------- */
const pages = () => all('page').sort((a, b) => (b.at || '').localeCompare(a.at || '') || b.o - a.o);
const curPage = () => S[ui.page] ? ui.page : (pages()[0] || {}).id || '';
const clean = (h) => (window.DOMPurify ? DOMPurify.sanitize(h || '', { FORBID_TAGS: ['style', 'form', 'input', 'button', 'img', 'video', 'audio', 'svg', 'math'] }) : esc(new DOMParser().parseFromString(h || '', 'text/html').body.textContent));
const plain = (h) => new DOMParser().parseFromString((h || '').replace(/<\/(div|p|li|h\d)>|<br>/g, ' $&'), 'text/html').body.textContent;
V.notebook = () => {
  const id = curPage(), p = S[id], dr = ui.tool !== 'type', t = (a, l, x, aria) => `<button type="button" class="t" data-a="${a}"${attrs(x)} aria-label="${esc(aria)}" title="${esc(aria)}">${l}</button>`;
  const cols = ['#141011', '#cc3d4a', '#dc8527', '#4f8b4b', '#3f87cf', '#7356c8'], hl = ['#ffe58a', '#ffc9d2', '#c9e8c0', '#c5e0f7'];
  return `<div class="g side" style="margin-top:0"><section class="card">${ch('Pages', ['', plus('newPage', {}, T('Nouvelle page', 'New page'))])}${pages().map((x) => btn('page', `<span class="row"><span>${esc(x.title || T('Sans titre', 'Untitled'))}</span><span class="sp sm">${x.at ? short(x.at) : ''}</span></span><small>${esc(plain(x.html).trim().slice(0, 60))}</small>`, 'gl' + (x.id === id ? ' on' : ''), { id: x.id })).join('') || empty(T('Aucune page.', 'No pages.'))}</section>
  ${p ? `<div style="gap:0"><section class="card" style="padding:12px"><div class="seg">${[['type', T('Écrire', 'Type')], ['pencil', T('Crayon', 'Pencil')], ['marker', T('Surligneur', 'Marker')], ['eraser', T('Gomme', 'Eraser')]].map(([k, n]) => btn('tool', n, ui.tool === k ? 'on' : '', { v: k })).join('')}</div>
  <div class="tools" style="margin-top:8px">${dr ? (ui.tool === 'eraser' ? `<span class="mut" style="padding:0 8px">${T('Passe sur un trait pour l’effacer.', 'Swipe over a stroke to erase it.')}</span>` : cols.map((c) => `<button class="t sw" data-a="inkc" data-c="${c}" aria-label="${T('Couleur', 'Color')} ${c}" style="${ui.ink === c ? 'background:var(--line)' : ''}"><i style="--c:${c === cols[0] ? 'var(--ink)' : c}"></i></button>`).join('')) :
    t('cmd', 'H1', { c: 'formatBlock', v: 'H1' }, T('Grand titre', 'Heading 1')) + t('cmd', 'H2', { c: 'formatBlock', v: 'H2' }, T('Titre', 'Heading 2')) + t('cmd', 'Aa', { c: 'formatBlock', v: 'DIV' }, T('Texte', 'Body text')) + t('cmd', '<b>B</b>', { c: 'bold' }, T('Gras', 'Bold')) + t('cmd', '<i>I</i>', { c: 'italic' }, T('Italique', 'Italic')) + t('cmd', '<u>U</u>', { c: 'underline' }, T('Souligné', 'Underline')) + t('cmd', '<s>S</s>', { c: 'strikeThrough' }, T('Barré', 'Strikethrough')) + t('cmd', '•–', { c: 'insertUnorderedList' }, T('Liste', 'List')) + t('cmd', '1.', { c: 'insertOrderedList' }, T('Liste numérotée', 'Numbered list')) + t('cmd', '☑', { c: 'check' }, T('Cases à cocher', 'Checklist')) + t('cmd', '—', { c: 'insertHorizontalRule' }, T('Séparateur', 'Divider')) + cols.slice(1).map((c) => `<button class="t sw" data-a="cmd" data-c="foreColor" data-v="${c}" aria-label="${T('Couleur du texte', 'Text color')} ${c}"><i style="--c:${c};width:20px;height:20px"></i></button>`).join('') + hl.map((c) => `<button class="t sw" data-a="cmd" data-c="hiliteColor" data-v="${c}" aria-label="${T('Surligner', 'Highlight')} ${c}"><i style="--c:${c};border-radius:6px;width:24px;height:18px"></i></button>`).join('') + t('cmd', 'T×', { c: 'removeFormat' }, T('Effacer le style', 'Clear format'))}
  <span class="sp"></span>${t('undo', '↶', {}, T('Annuler', 'Undo'))}${t('redo', '↷', {}, T('Rétablir', 'Redo'))}${t('delPage', '🗑', { id }, T('Supprimer la page', 'Delete page'))}</div></section>
  <div class="sheet"><input id="ptitle" value="${esc(p.title)}" placeholder="${T('Sans titre', 'Untitled')}" aria-label="${T('Titre', 'Title')}"><div id="ed" contenteditable="${!!window.DOMPurify}" role="textbox" aria-multiline="true" aria-label="${T('Texte de la page', 'Page text')}" data-p="${T('Commence à écrire…', 'Start writing…')}">${clean(p.html)}</div><canvas id="ink" class="${dr ? 'draw' : ''}"></canvas></div></div>` : `<section class="card">${empty(T('Crée une page avec +.', 'Create a page with +.'))}</section>`}</div>`;
};
let edT = 0, edPage = '', redo = [];
function flush() { if (!edT) return; clearTimeout(edT); edT = 0; const e = $('#ed'); if (e && S[edPage]) patch(edPage, { html: e.innerHTML === '<br>' ? '' : e.innerHTML, title: $('#ptitle').value, at: today() }, true); }
function edited() { edPage = curPage(); clearTimeout(edT); edT = setTimeout(() => { flush(); }, 900); }
const inkId = () => 'ink-' + curPage(), strokes = () => (S[inkId()] || { s: [] }).s;
let live = null;
function paint() {
  const c = $('#ink'); if (!c) return; const w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round';
  for (const k of live ? [...strokes(), live] : strokes()) {
    g.globalAlpha = k.k === 'm' ? .35 : 1; g.lineWidth = k.k === 'm' ? 18 : 2.4; g.strokeStyle = k.c === '#141011' ? getComputedStyle(document.body).color : k.c; g.beginPath(); g.moveTo(k.p[0] * w, k.p[1] * w); for (let i = 2; i < k.p.length; i += 2) g.lineTo(k.p[i] * w, k.p[i + 1] * w); if (k.p.length === 2) g.lineTo(k.p[0] * w + .1, k.p[1] * w); g.stroke();
  }
}
const inkRO = new ResizeObserver(paint);
function bindInk() {
  inkRO.disconnect(); const c = $('#ink'); if (!c) return; inkRO.observe(c);
  const at = (e) => { const b = c.getBoundingClientRect(); return [+((e.clientX - b.left) / b.width).toFixed(4), +((e.clientY - b.top) / b.width).toFixed(4)]; };
  let down = false, kept = null;
  const rub = ([x, y]) => { kept = kept.filter((k) => { for (let i = 0; i < k.p.length; i += 2) if (Math.hypot(k.p[i] - x, k.p[i + 1] - y) < .018) return false; return true; }); S[inkId()] = { t: 'ink', s: kept }; paint(); };
  c.onpointerdown = (e) => { if (!can()) return; e.preventDefault(); document.activeElement.blur(); down = true; c.setPointerCapture(e.pointerId); if (ui.tool === 'eraser') { kept = strokes(); rub(at(e)); } else live = { k: ui.tool === 'marker' ? 'm' : 'p', c: ui.ink, p: at(e) }; paint(); };
  c.onpointermove = (e) => { if (!down) return; const q = at(e); if (kept) return rub(q); const p = live.p, n = p.length; if (Math.hypot(p[n - 2] - q[0], p[n - 1] - q[1]) > .0025) { p.push(...q); paint(); } };
  c.onpointerup = c.onpointercancel = () => { if (!down) return; down = false; if (kept) { kept = null; save(inkId()); return; } const s = live; live = null; redo = []; const next = { t: 'ink', s: [...strokes(), s] }; if (JSON.stringify(next).length > 240000) { toast(T('Page pleine de dessins : continue sur une nouvelle page.', 'This page is full of drawing: continue on a new one.')); paint(); return; } put(inkId(), next, true); paint(); };
}

/* ---------- rendu ---------- */
let lastTab = '', later = false;
function top_() {
  $('#top').innerHTML = `<div class="bar">${btn('settings', stones([100, 100, 100, 100], false), 'logo', {}, T('Réglages', 'Settings'))}<nav aria-label="${T('Onglets', 'Tabs')}">${TABS().map(([k, n]) => btn('tab', n, ui.tab === k ? 'on' : '', { t: k })).join('')}</nav><span class="sp"></span>${btn('lang', lang.toUpperCase(), 'btn', {}, T('Passer en anglais', 'Switch to French'))}${btn('mode', { '': 'Auto', light: T('☀ Clair', '☀ Light'), dark: T('☾ Sombre', '☾ Dark') }[mode], 'btn', {}, T('Changer de thème', 'Change theme'))}<span id="sync" role="status">${statusText()}</span></div>`;
  const n = $('nav'), o = $('nav .on'); n.scrollLeft = o.offsetLeft - n.offsetLeft - (n.clientWidth - o.offsetWidth) / 2;
  document.documentElement.lang = lang; if (mode) document.documentElement.dataset.mode = mode; else delete document.documentElement.dataset.mode;
}
function render(force) {
  const a = document.activeElement;
  if (!force && ui.tab === 'notebook' && lastTab === 'notebook' && (edT || live || (a && (a.id === 'ed' || a.id === 'ptitle')))) { later = true; return; }
  later = false; const id = a && a.id, sel = a && 'selectionStart' in a && a.type !== 'date' && a.type !== 'time' ? [a.selectionStart, a.selectionEnd] : 0, same = lastTab === ui.tab, sc = same ? [...document.querySelectorAll('#app .scroll')].map((x) => x.scrollLeft) : [];
  const key = a && a.dataset && a.dataset.a && $('#app').contains(a) ? JSON.stringify(a.dataset) : '';
  if (!same) { lastTab = ui.tab; top_(); scrollTo(0, 0); }
  $('#app').innerHTML = V[ui.tab]();
  document.querySelectorAll('#app .scroll').forEach((x, i) => { if (sc[i] != null) x.scrollLeft = sc[i]; else { const t = x.querySelector('.now'); if (t) x.scrollLeft = t.offsetLeft - x.offsetLeft - 20; } });
  const f = id && same && document.getElementById(id); if (f && $('#app').contains(f)) { f.focus({ preventScroll: true }); if (sel && sel[0] != null) try { f.setSelectionRange(...sel); } catch { /* champ sans curseur */ } }
  else if (key && same) { const b = [...document.querySelectorAll('#app [data-a]')].find((x) => JSON.stringify(x.dataset) === key); if (b) b.focus({ preventScroll: true }); }
  if (ui.tab === 'notebook') bindInk();
}
let toastT;
function toast(msg, undo, label) { const e = $('#toast'); e.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button>${label || T('Annuler', 'Undo')}</button>` : ''}`; if (undo) $('button', e).onclick = () => { e.classList.remove('on'); undo(); }; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), undo ? 10000 : 5000); }

/* ---------- fenêtres ---------- */
// champ : [clé, libellé, type, options]
function form(title, fields, v, ok, del, more) {
  if (!can()) return; const dl = $('#dlg'); const days = new Set(v.days || []);
  dl.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${fields.map(([k, l, ty = 'text', o]) => {
    const x = esc(v[k] ?? ''), id = 'f-' + k;
    if (ty === 'check') return `<label class="chkl"><input type="checkbox" id="${id}"${v[k] ? ' checked' : ''}>${l}</label>`;
    if (ty === 'days') return `<div class="fl">${l}<div class="days">${dayNames().map((d, i) => `<button type="button" data-day="${i}" class="${days.has(i) ? 'on' : ''}" aria-pressed="${days.has(i)}" aria-label="${wdLong(d)}">${wdShort(d).slice(0, 2)}</button>`).join('')}</div></div>`;
    if (ty === 'select') return `<label>${l}<select id="${id}">${o.map(([a, n]) => `<option value="${esc(a)}"${String(v[k] ?? '') === String(a) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    if (ty === 'area') return `<label>${l}<textarea id="${id}">${x}</textarea></label>`;
    if (ty === 'amt' || ty === 'int') return `<label>${l}<input id="${id}" inputmode="${ty === 'amt' ? 'decimal' : 'numeric'}" value="${lang === 'fr' ? x.replace('.', ',') : x}"></label>`;
    return `<label>${l}<input id="${id}" type="${ty}" value="${x}"${o === 1 ? ' required' : ''}></label>`;
  }).join('')}<button class="btn k wide">${T('Enregistrer', 'Save')}</button><div class="row">${del ? `<button type="button" class="btn red" id="b-del">${T('Supprimer', 'Delete')}</button>` : ''}${more ? `<button type="button" class="btn" id="b-more">${more[0]}</button>` : ''}<button type="button" class="btn sp" id="b-x">${T('Fermer', 'Close')}</button></div></form>`;
  dl.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => { const i = +b.dataset.day; days.has(i) ? days.delete(i) : days.add(i); b.classList.toggle('on'); b.setAttribute('aria-pressed', days.has(i)); }; });
  const read = () => { const r = {}; for (const [k, , ty] of fields) { const e = $('#f-' + k, dl); r[k] = ty === 'days' ? [...days].sort() : ty === 'check' ? e.checked : ty === 'amt' ? num(e.value) : ty === 'int' ? Math.max(0, Math.round(num(e.value))) : e.value.trim(); } return r; };
  $('form', dl).onsubmit = (e) => { e.preventDefault(); const r = read(); dl.close(); ok(r); };
  $('#b-x', dl).onclick = () => dl.close(); if (del) $('#b-del', dl).onclick = () => { dl.close(); del(); }; if (more) $('#b-more', dl).onclick = () => { const r = read(); dl.close(); more[1](r); };
  dl.showModal(); if (matchMedia('(pointer:coarse)').matches) document.activeElement.blur();
}
function listEdit(title, key) {
  if (!can()) return; const dl = $('#dlg'); let l = clone(cfg()[key]);
  const grab = () => { dl.querySelectorAll('[data-i]').forEach((r) => { l[r.dataset.i].n = $('[type=text]', r).value.trim(); l[r.dataset.i].c = $('[type=color]', r).value; }); };
  const draw = () => {
    dl.innerHTML = `<form method="dialog"><h2>${title}</h2>${l.map((x, i) => `<div class="row" data-i="${i}"><input type="color" value="${esc(x.c)}" aria-label="${T('Couleur', 'Color')}"><input type="text" value="${esc(x.n)}" aria-label="${T('Nom', 'Name')}"><button type="button" class="mo" data-rm="${i}" aria-label="${T('Retirer', 'Remove')}">✕</button></div>`).join('')}<button type="button" class="btn" id="l-add">+ ${T('Ajouter', 'Add')}</button><button class="btn k">${T('Enregistrer', 'Save')}</button><button type="button" class="btn" id="l-x">${T('Fermer', 'Close')}</button></form>`;
    $('#l-add').onclick = () => { grab(); l.push({ id: uid(), n: '', c: '#8d8582' }); draw(); }; $('#l-x').onclick = () => dl.close();
    dl.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { grab(); l.splice(+b.dataset.rm, 1); draw(); }; });
    $('form', dl).onsubmit = (e) => { e.preventDefault(); grab(); l = l.filter((x) => x.n); if (l.length) setCfg({ [key]: l }); dl.close(); };
  }; draw(); dl.showModal();
}
// crée ou modifie un élément ; un élément récurrent supprimé garde son historique passé
function edit(t, id, title, fields, def, fix = (r) => r) {
  const old = S[id], v = old ? { ...def, ...old } : def;
  const keep = ['sched', 'track', 'habit', 'step'].includes(t);
  form(title, fields, v, (r) => { r = fix(r); if (!r) return; const k = old ? patch(id, r) && id : make(t, { ...(keep ? { from: ui.dt } : {}), ...r }); if (k && ['sched', 'event', 'wo'].includes(t)) { if (t === 'sched' && (day(ui.dt).mv || {})[k]) { const mv = { ...day(ui.dt).mv }; delete mv[k]; setDay(ui.dt, { mv }); } warnAfter(k, t === 'sched' ? ui.dt : r.date); } },
    old && (() => { if (keep && !old.date && old.from < ui.dt) { patch(id, { to: add(ui.dt, -1) }); toast(T('Retiré à partir de ce jour', 'Removed from this day on'), () => put(id, old)); } else drop(id); }));
}
const need = (r) => (r.title ? r : null);
const F = { title: () => ['title', T('Titre', 'Title'), 'text', 1], note: () => ['note', T('Détail (facultatif)', 'Detail (optional)')], len: () => ['len', T('Durée en minutes (30 si vide)', 'Length in minutes (30 if empty)'), 'int'], anc: () => ['anc', T('Moment', 'When'), 'select', ANCS()], time: () => ['time', T('Heure', 'Time'), 'time'], date: () => ['date', 'Date', 'date', 1], days: () => ['days', T('Jours (aucun = tous les jours)', 'Days (none = every day)'), 'days'] };
const tick = (o) => { const d = o.d || ui.dt, m = { ...day(d).done }; m[o.id] ? delete m[o.id] : (m[o.id] = 1); setDay(d, { done: m }); };
const REP = () => [['', T('Une seule fois', 'Once')], ['week', T('Chaque semaine', 'Every week')], ['2week', T('Toutes les 2 semaines', 'Every 2 weeks')], ['month', T('Chaque mois', 'Every month')], ['year', T('Chaque année', 'Every year')]];
const shift = (o, k) => { ui.dt = +o.n ? add(ui.dt, +o.n * k) : today(); ui.ym = ui.dt.slice(0, 7); render(); };

const A = {
  tab(o) { flush(); if (location.hash.slice(1) !== o.t) try { location.hash = o.t; } catch { /* cadre */ } ui.tab = o.t; render(true); },
  lang() { flush(); lang = lang === 'fr' ? 'en' : 'fr'; ls.set('lang', lang); top_(); render(true); drawChat(); },
  mode() { mode = { '': 'light', light: 'dark', dark: '' }[mode]; ls.set('mode', mode); top_(); paint(); },
  set(o) { ui[o.k] = o.v; render(); }, goto(o) { ui.dt = o.d; render(); },
  week: (o) => shift(o, 1), day1: (o) => shift(o, 1), week7: (o) => shift(o, 7),
  month(o) { ui.ym = +o.n ? addMonth(ui.ym, +o.n) : today().slice(0, 7); render(); },
  tick, water(o) { const n = +o.n, c = day(ui.dt).water || 0; setDay(ui.dt, { water: c === n ? n - 1 : n }); },
  mood(o) { setDay(ui.dt, { mood: day(ui.dt).mood === +o.n ? 0 : +o.n }); }, energy(o) { setDay(ui.dt, { energy: day(ui.dt).energy === +o.n ? 0 : +o.n }); },
  label() { form(T('Nom de la journée', 'Name this day'), [['label', T('Ex. journée maison, bureau…', 'E.g. home day, office day…')]], day(ui.dt), (r) => setDay(ui.dt, r)); },
  eSched(o) { edit('sched', o.id, o.id ? T('Modifier l’étape', 'Edit step') : T('Nouvelle étape', 'New step'), [F.title(), F.anc(), F.time(), F.len(), F.note(), F.days()], { days: [dow(ui.dt)] }, need); },
  eTrack(o) { edit('track', o.id, T('Suivi', 'Tracker'), [F.title(), F.note(), ['count', T('Compter les jours depuis le début', 'Count days since start'), 'check'], F.days()], {}, need); },
  eHabit(o) { edit('habit', o.id, T('Habitude', 'Habit'), [F.title(), F.note(), F.days()], {}, need); },
  eRem(o) { edit('rem', o.id, T('Rappel', 'Reminder'), [F.title(), F.note()], {}, need); },
  tickRem(o) { patch(o.id, { done: S[o.id].done ? '' : today() }); },
  eTask(o) {
    const old = S[o.id], fl = [F.title(), F.date(), F.anc(), F.time(), F.len(), ['prio', T('Priorité', 'Priority'), 'select', PR().map((x) => [x[0], x[1]])], F.note()], v = old || { date: o.d || ui.dt, prio: ui.prio };
    form(T('Tâche', 'Task'), fl, v, (r) => { if (!r.title || !r.date) return; const k = old ? patch(o.id, r) && o.id : make('task', { ...r, done: false }); if (k) warnAfter(k, r.date); }, old && (() => drop(o.id)), old && [T('Dupliquer', 'Duplicate'), (r) => r.title && r.date && make('task', { ...r, done: false })]);
  },
  tickTask(o) { patch(o.id, { done: !S[o.id].done }); }, moveTask(o) { const d = S[o.id].date; patch(o.id, { date: today() }); toast(T('Déplacée à aujourd’hui', 'Moved to today'), () => patch(o.id, { date: d })); },
  moveAll() { if (!can()) return; const l = all('task').filter((x) => !x.done && x.date < today()); l.forEach((x) => patch(x.id, { date: today() }, true)); render(); toast(T('Tout est passé à aujourd’hui', 'All moved to today'), () => { l.forEach((x) => patch(x.id, { date: x.date }, true)); render(); }); },
  openDay(o) {
    const l = events(o.d); if (!l.length) return A.eEvent(o); const dl = $('#dlg');
    dl.innerHTML = `<h2>${cap(fmt(o.d, { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>${l.map((e) => `<div class="it"><i class="dot" style="--c:${esc(e.color)}"></i><div class="tx">${esc(e.title)}${clashTag(e, o.d)}<small>${[tm(e.time), e.note].filter(Boolean).map(esc).join(' · ')}</small></div>${btn('eEvent', '•••', 'mo', { id: e.id }, T('Modifier', 'Edit'))}</div>`).join('')}<div class="row" style="margin-top:14px">${btn('eEvent', T('+ Événement', '+ Event'), 'btn k', { d: o.d })}${btn('closeDlg', T('Fermer', 'Close'), 'btn sp')}</div>`; if (!dl.open) dl.showModal();
  },
  closeDlg() { $('#dlg').close(); },
  eEvent(o) { if ($('#dlg').open) $('#dlg').close(); const d = o.d || (ui.ym === today().slice(0, 7) ? today() : ui.ym + '-01'); edit('event', o.id, T('Événement', 'Event'), [F.title(), F.date(), F.time(), F.len(), ['rep', T('Répétition', 'Repeat'), 'select', REP().filter((x) => x[0] !== '2week')], ['color', T('Couleur', 'Color'), 'color'], F.note()], { date: d, color: '#5f97ab' }, (r) => (r.title && r.date ? r : null)); },
  eList(o) { const old = S[o.id]; form(T('Liste de courses', 'Grocery list'), [F.title(), F.note()], old || { title: cap(fmt(today(), { weekday: 'short', day: 'numeric', month: 'short' })) }, (r) => { if (!r.title) return; if (old) patch(o.id, r); else { ui.list = make('list', { ...r, items: [] }, true); render(); } }, old && (() => drop(o.id))); },
  tickItem(o) { const id = listId(); patch(id, { items: S[id].items.map((i) => (i.id === o.id ? { ...i, ok: !i.ok } : i)) }); },
  delItem(o) { const id = listId(), was = S[id].items; patch(id, { items: was.filter((i) => i.id !== o.id) }); toast(T('Article retiré', 'Item removed'), () => patch(id, { items: was })); },
  eMeal(o) { const l = clone(mealsOf(o.d)), n = +o.n, m = n < 0 ? { n: T('Goûter', 'Snack'), x: '' } : l[n], w = (x) => put('meals-' + o.d, { t: 'meals', m: x }); form(wdLong(o.d), [['n', T('Repas', 'Meal'), 'text', 1], ['x', T('Au menu', 'Menu'), 'area']], m, (r) => { n < 0 ? l.push(r) : (l[n] = r); w(l); }, n >= 0 && (() => { l.splice(n, 1); w(l); })); },
  copyMeals() { if (!can()) return; let k = 0; for (const d of weekOf(ui.dt)) { const p = S['meals-' + add(d, -7)]; if (p && p.m.some((m) => m.x) && !mealsOf(d).some((m) => m.x)) { put('meals-' + d, clone(p), true); k++; } } render(); toast(k ? T(`${k} jour(s) copié(s), les jours déjà remplis n’ont pas bougé`, `${k} day(s) copied; planned days were left alone`) : T('Rien à copier de la semaine passée', 'Nothing to copy from last week')); },
  scName() { const c = cfg(), k = dow(ui.dt); form(T(`Chaque ${wdLong(ui.dt).toLowerCase()}`, `Every ${wdLong(ui.dt)}`), [['n', T('Ex. soir exfoliation, jour de shampoing', 'E.g. exfoliate night, wash day')]], { n: c.sc[k] }, (r) => setCfg({ sc: { ...c.sc, [k]: r.n } })); },
  eStep(o) { edit('step', o.id, T('Étape de soin', 'Self-care step'), [F.title(), F.note(), ['sec', T('Moment', 'Section'), 'select', SECS()], ['buy', T('À acheter', 'To buy'), 'check'], F.days()], { sec: o.sec }, need); },
  swap(o) {
    const x = S[o.id], pr = all('prod').filter((p) => p.sec === x.sec);
    form(T('Remplacer', 'Swap') + ' ' + x.title, [...(pr.length ? [['p', T('Par un de mes produits', 'With one of my products'), 'select', [['', '—'], ...pr.map((p) => [p.id, p.title])]]] : []), ['title', T('Ou écris le nom', 'Or type a name')], ['w', T('Pour', 'For'), 'select', [['day', T('Ce jour seulement', 'This day only')], ['all', T('Tous les jours', 'Every day')]]]], { w: 'day' }, (r) => {
      const p = S[r.p], n = p ? { title: p.title, note: p.note || '', buy: !!p.buy } : r.title ? { title: r.title, note: '', buy: false } : null; if (!n) return;
      const sw = { ...day(ui.dt).swap }; if (r.w === 'all') { if (sw[o.id]) { delete sw[o.id]; setDay(ui.dt, { swap: sw }); } patch(o.id, n); } else setDay(ui.dt, { swap: { ...sw, [o.id]: n } });
    }, null, (day(ui.dt).swap || {})[o.id] && [T('Remettre l’original', 'Restore original'), () => { const sw = { ...day(ui.dt).swap }; delete sw[o.id]; setDay(ui.dt, { swap: sw }); }]);
  },
  eProd(o) { edit('prod', o.id, T('Produit', 'Product'), [F.title(), F.note(), ['sec', T('Rayon', 'Section'), 'select', SECS()], ['buy', T('À acheter', 'To buy'), 'check']], { sec: o.sec }, need); },
  prodToList(o) { if (!can()) return; let id = listId(); if (!id) id = make('list', { title: T('Courses', 'Groceries'), items: [] }, true); patch(id, { items: [...S[id].items, { id: uid(), n: S[o.id].title, q: '', ok: false }] }); toast(T('Ajouté à la liste ', 'Added to ') + S[id].title); },
  eWo(o) { const c = cfg(); edit('wo', o.id, T('Séance', 'Workout'), [['type', 'Type', 'select', c.types.map((t) => [t.id, t.n])], F.date(), F.time(), ['len', T('Durée (min)', 'Length (min)'), 'int'], F.note(), ['done', T('Faite', 'Done'), 'check']], { date: o.d || ui.dt, type: c.types[0].id }, (r) => (r.date ? r : null)); },
  tickWo(o) { patch(o.id, { done: !S[o.id].done }); }, types() { listEdit(T('Types de séance', 'Workout types'), 'types'); }, cats() { listEdit(T('Catégories', 'Categories'), 'cats'); },
  goal() { form(T('Objectif', 'Goal'), [['goal', T('Séances par semaine', 'Workouts a week'), 'int']], cfg(), (r) => setCfg({ goal: Math.max(1, r.goal) })); },
  steps() { form(T('Nombre de pas', 'Steps'), [['date', 'Date', 'date', 1], ['steps', T('Pas de la journée', 'Steps that day'), 'int']], { date: ui.dt, steps: day(ui.dt).steps }, (r) => r.date && setDay(r.date, { steps: r.steps })); },
  eExp(o) { edit('exp', o.id, T('Dépense', 'Expense'), [['amt', T('Montant (€)', 'Amount (€)'), 'amt'], ['title', T('Pour quoi', 'What for')], F.date(), ['cat', T('Catégorie', 'Category'), 'select', cfg().cats.map((c) => [c.id, c.n])]], {}, (r) => (r.amt > 0 && r.date ? r : null)); },
  eBill(o) {
    const old = S[o.id], ym = ui.money === 'month' ? ui.ym : ui.dt.slice(0, 7);
    form(T('Facture mensuelle', 'Monthly bill'), [F.title(), ['amt', T('Montant (€)', 'Amount (€)'), 'amt'], ['due', T('Jour du mois', 'Day of month'), 'int'], ['cat', T('Catégorie', 'Category'), 'select', cfg().cats.map((c) => [c.id, c.n])]], old || { due: 1, cat: 'fac' }, (r) => { if (!r.title) return; r.due = Math.min(31, Math.max(1, r.due)); old ? patch(o.id, r) : make('bill', { ...r, from: ym }); },
      old && (() => { if (old.from < ym) { patch(o.id, { to: ym }); toast(T('Facture arrêtée à partir de ce mois', 'Bill stopped from this month'), () => put(o.id, old)); } else drop(o.id); }));
  },
  pay(o) { const p = { ...S[o.id].paid }; p[o.d] ? delete p[o.d] : (p[o.d] = 1); patch(o.id, { paid: p }); },
  eInc(o) { edit('inc', o.id, T('Revenu', 'Income'), [['title', T('Titre', 'Title'), 'text', 1], ['who', T('Personne (facultatif)', 'Person (optional)')], ['amt', T('Montant (€)', 'Amount (€)'), 'amt'], F.date(), ['rep', T('Répétition', 'Repeat'), 'select', REP().slice(0, 4)], ['to', T('Jusqu’au (facultatif)', 'Until (optional)'), 'date']], { title: T('Paie', 'Paycheck'), date: ui.money === 'month' && ui.ym !== today().slice(0, 7) ? ui.ym + '-01' : today() }, (r) => (r.title && r.date ? r : null)); },
  eRule(o) { edit('rule', o.id, T('Règle', 'Rule'), [F.title(), ['note', T('Pourquoi, comment', 'Why, how'), 'area']], {}, need); },
  newPage() { flush(); const id = make('page', { title: '', html: '', at: today() }, true); if (id) { ui.page = id; render(true); $('#ptitle').focus(); } },
  page(o) { flush(); redo = []; ui.page = o.id; render(true); }, tool(o) { flush(); ui.tool = o.v; render(true); }, inkc(o) { ui.ink = o.c; render(true); },
  delPage(o) { flush(); const old = S[o.id], ink = S['ink-' + o.id]; if (!can()) return; delete S[o.id]; save(o.id); if (ink) { delete S['ink-' + o.id]; save('ink-' + o.id); } render(true); toast(T('Page supprimée', 'Page deleted'), () => { put(o.id, old, true); if (ink) put('ink-' + o.id, ink, true); ui.page = o.id; render(true); }); },
  cmd(o) {
    if (!can()) return; const e = $('#ed'); if (document.activeElement !== e) e.focus();
    if (o.c === 'check') { document.execCommand('insertUnorderedList'); const n = getSelection().anchorNode, u = n && (n.nodeType === 1 ? n : n.parentElement).closest('ul'); if (u && e.contains(u)) u.classList.add('chk'); }
    else { document.execCommand('styleWithCSS', false, o.c === 'hiliteColor'); document.execCommand(o.c, false, o.v || null); } edited();
  },
  undo() { if (ui.tool === 'type') { $('#ed').focus(); document.execCommand('undo'); return edited(); } const s = strokes(); if (s.length) { redo.push(s[s.length - 1]); put(inkId(), { t: 'ink', s: s.slice(0, -1) }, true); paint(); } },
  redo() { if (ui.tool === 'type') { $('#ed').focus(); document.execCommand('redo'); return edited(); } if (redo.length) { put(inkId(), { t: 'ink', s: [...strokes(), redo.pop()] }, true); paint(); } },
  settings() { form(T('Réglages', 'Settings'), [['water', T('Verres d’eau par jour', 'Glasses of water a day'), 'int'], ['goal', T('Séances de sport par semaine', 'Workouts a week'), 'int']], cfg(), (r) => setCfg({ water: Math.min(20, Math.max(1, r.water)), goal: Math.max(1, r.goal) }), null, [T('Tout effacer…', 'Erase all…'), () => form(T('Tout effacer ?', 'Erase everything?'), [['x', T('Écris EFFACER pour confirmer', 'Type ERASE to confirm')]], {}, (r) => { if (!/^(effacer|erase)$/i.test(r.x)) return toast(T('Rien n’a été effacé', 'Nothing was erased')); const ids = Object.keys(S); S = {}; ids.forEach(save); if (!col) ls.set('data', '{}'); ui.tab = 'today'; render(true); })]); },
  fix1(o) {
    if (!can()) return; if ($('#dlg').open) $('#dlg').close(); const x = agenda(o.d).find((y) => y.id === o.id), f = x && freeSlot(o.d, x); if (!f) return toast(T('Aucun créneau libre ce jour-là.', 'No free slot that day.'));
    const a = S[o.id], b = S['day-' + o.d]; setAt(o.id, o.d, f); render(); toast(`${nameOf(x)} → ${tm(f)}`, () => { put(o.id, a, true); if (b) put('day-' + o.d, b, true); else if (S['day-' + o.d]) { delete S['day-' + o.d]; save('day-' + o.d); } render(); });
  },
  fixAll(o) {
    if (!can()) return; const b = S['day-' + o.d], olds = []; let n = 0; for (const [x] of clashes(o.d)) { const f = freeSlot(o.d, x); if (f) { olds.push([x.id, S[x.id]]); setAt(x.id, o.d, f); n++; } } render();
    toast(T(`${n} élément(s) décalé(s) autour des prières`, `${n} item(s) moved around prayers`), () => { olds.forEach(([i, a]) => put(i, a, true)); if (b) put('day-' + o.d, b, true); else if (S['day-' + o.d]) { delete S['day-' + o.d]; save('day-' + o.d); } render(); });
  },
  pray(o) { const p = { ...day(ui.dt).pray }; p[o.k] = p[o.k] === o.v ? '' : o.v; setDay(ui.dt, { pray: p }); },
  prayT(o) { const p = { ...day(ui.dt).pray }; p[o.k] = isP(p[o.k]) ? '' : 'ok'; setDay(ui.dt, { pray: p }); },
  exempt() { const d = day(ui.dt), e = !d.exempt, ram = hijriN(ui.dt)[0] === 9; setDay(ui.dt, { exempt: e, ...(ram && e && !d.fast ? { fast: 'owed' } : ram && !e && d.fast === 'owed' ? { fast: '' } : {}) }); },
  fast(o) { setDay(ui.dt, { fast: day(ui.dt).fast === o.v ? '' : o.v }); },
  kahf() { setDay(ui.dt, { kahf: !day(ui.dt).kahf }); },
  rugM(o) { ui.dt = inMonth(addMonth(ui.dt.slice(0, 7), +o.n), +ui.dt.slice(8)); render(); },
  prayImp(o, v = { w: 'mine' }) {
    form(T('Importer « Mes prières »', 'Import “Mes prières”'), [['x', T('Dans « Mes prières », ouvre la roue dentée, puis Sauvegarde, et appuie sur « Copier ma sauvegarde ». Colle le texte ici :', 'In “Mes prières”, open the gear, then Sauvegarde, and tap “Copier ma sauvegarde”. Paste the text here:'), 'area'], ['w', T('Si une prière est cochée des deux côtés', 'If a prayer is ticked in both'), 'select', [['mine', T('Garder ce qui est dans le planner', 'Keep what is in the planner')], ['app', T('Prendre « Mes prières »', 'Use “Mes prières”')]]], ['s', T('Ajouter aussi mes sadaqa aux dépenses du budget', 'Also add my sadaqa to budget expenses'), 'check']], v, (r) => {
      const b = readBackup(r.x); if (!b) { A.prayImp({}, r); $('#dlg h2').insertAdjacentHTML('afterend', `<p role="alert" style="color:var(--no)">${T('Ce texte n’est pas une sauvegarde complète de « Mes prières ». Recopie-la en entier.', 'This is not a complete “Mes prières” backup. Copy the whole text again.')}</p>`); return; }
      const k = importBackup(b, r.w === 'mine', r.s), ids = Object.keys(k.old), after = Object.fromEntries(ids.map((i) => [i, JSON.stringify(S[i])])); render();
      if (!ids.length) return toast(T('Rien de nouveau : tout est déjà dans le planner.', 'Nothing new: it is all in the planner already.'));
      toast(T(`${k.days} jour${k.days > 1 ? 's' : ''} importé${k.days > 1 ? 's' : ''}`, `${k.days} day${k.days === 1 ? '' : 's'} imported`) + (k.gifts ? T(` et ${k.gifts} sadaqa`, ` and ${k.gifts} sadaqa`) : ''), () => { for (const i of ids) if (JSON.stringify(S[i]) === after[i]) { if (k.old[i]) S[i] = k.old[i]; else delete S[i]; save(i); } render(); });
    });
  },
  prayCfg() { form(T('Horaires de prière', 'Prayer times'), [['pm', T('Méthode de calcul', 'Calculation method'), 'select', [['12,12', T('France, UOIF (12° / 12°)', 'France, UOIF (12° / 12°)')], ['15,15', 'France 15°'], ['18,17', T('Ligue islamique mondiale (18° / 17°)', 'Muslim World League (18° / 17°)')]]], ['pa', 'Asr', 'select', [['1', T('Standard', 'Standard')], ['2', T('Hanafite', 'Hanafi')]]], ['pmin', T('Minutes réservées à chaque prière', 'Minutes kept for each prayer'), 'int'], ['owed0', T('Jours de Ramadan déjà à rattraper', 'Ramadan days already owed'), 'int']], cfg(), (r) => setCfg({ ...r, pmin: Math.min(90, Math.max(5, r.pmin)) })); },
  blank() { setCfg({ pre: false }); }, starter,
};
const listId = () => (S[ui.list] ? ui.list : (all('list').pop() || {}).id);
function starter() {
  if (!can()) return; const from = today(), mk = (t, l) => l.forEach((x, i) => { make(t, { from, o: Date.now() + i, ...x }, true); });
  const wk = [0, 1, 2, 3, 4], we = [5, 6];
  mk('sched', [['06:30', T('Réveil, lumière, visage, dents', 'Wake, light, face, teeth')], ['06:45', T('Respiration et étirements', 'Breathing and stretching'), T('10 min', '10 min')], ['07:15', T('Soins du matin', 'Morning skincare')], ['07:30', T('Petit-déjeuner', 'Breakfast')], ['09:00', T('Travail', 'Work'), '', wk], ['10:00', T('Ménage', 'Chores'), '', we], ['12:30', T('Déjeuner', 'Lunch')], ['18:00', T('Sport ou marche', 'Workout or walk'), '', [0, 2, 4]], ['19:30', T('Dîner', 'Dinner')], ['20:30', T('Temps libre', 'Free time')], ['22:00', T('Soins du soir et coucher', 'Night skincare and bed')]].map(([time, title, note = '', days = []]) => ({ time, title, note, days })));
  mk('track', [{ title: T('Méditation', 'Meditation'), count: true }, { title: 'Magnésium' }, { title: T('Vitamine D', 'Vitamin D') }, { title: T('Lire un livre', 'Read a book') }].map((x) => (lang === 'en' && x.title === 'Magnésium' ? { title: 'Magnesium' } : x)));
  mk('habit', T(['Debout à 6 h 30', 'Lumière du jour, 20 min', 'Bouger', 'Téléphone posé à 21 h', 'Au lit à 22 h'], ['Up at 6:30', 'Daylight, 20 min', 'Movement', 'Phone away by 9 pm', 'In bed by 10 pm']).map((title) => ({ title })));
  mk('step', [['am', T('Nettoyant doux', 'Gentle cleanser')], ['am', T('Sérum', 'Serum'), T('Antioxydant', 'Antioxidant')], ['am', T('Crème hydratante', 'Moisturizer')], ['am', T('Crème solaire', 'Sunscreen'), 'SPF 50'], ['pm', T('Démaquillant', 'Makeup remover')], ['pm', T('Nettoyant doux', 'Gentle cleanser')], ['pm', T('Contour des yeux', 'Eye cream')], ['pm', T('Crème de nuit', 'Night cream')], ['ha', T('Huile avant shampoing', 'Pre-wash oil'), T('1 à 2 h avant', '1–2 h before'), [2, 6]], ['ha', T('Shampoing', 'Shampoo'), '', [2, 6]], ['ha', T('Soin sans rinçage', 'Leave-in'), T('Longueurs humides', 'Damp lengths'), [2, 6]]].map(([sec, title, note = '', days = []]) => ({ sec, title, note, days })));
  mk('rule', T([['Une chose à la fois', 'Je finis avant de commencer autre chose.'], ['Jamais deux jours de suite', 'Je peux rater un jour, pas deux.'], ['Le soir, je prépare demain', 'Trois tâches, pas plus.']], [['One thing at a time', 'I finish before starting something else.'], ['Never miss twice', 'One day off is fine, two is not.'], ['Plan tomorrow tonight', 'Three tasks, no more.']]).map(([title, note]) => ({ title, note })));
  setCfg({ pre: false, sc: T({ 0: 'Exfoliation', 2: 'Shampoing', 4: 'Masque', 6: 'Shampoing' }, { 0: 'Exfoliate', 2: 'Wash day', 4: 'Mask', 6: 'Wash day' }) });
}

/* ---------- événements ---------- */
document.addEventListener('click', (e) => {
  const li = e.target.closest('#ed .chk li'); if (li && e.offsetX < 30 && e.target === li) { li.classList.toggle('on'); edited(); return; }
  const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) { e.preventDefault(); const { a, ...o } = b.dataset; A[a](o); }
});
document.addEventListener('mousedown', (e) => { if (e.target.closest('.tools')) e.preventDefault(); });
document.addEventListener('input', (e) => { const t = e.target; if (t.id.startsWith('d-')) ui.draft[t.id] = t.value; if (t.id === 'ed' || t.id === 'ptitle') edited(); });
document.addEventListener('paste', (e) => { if (e.target.closest && e.target.closest('#ed')) { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); } });
document.addEventListener('focusout', (e) => { if (e.target.id === 'ed' || e.target.id === 'ptitle') setTimeout(() => { const a = document.activeElement; if (a && (a.id === 'ed' || a.id === 'ptitle')) return; flush(); if (later) render(); }, 150); });
document.addEventListener('submit', (e) => {
  const k = e.target.dataset.f; if (!k) return; e.preventDefault(); if (!can()) return; const g = (i) => (ui.draft[i] || '').trim(), clr = (...a) => a.forEach((i) => delete ui.draft[i]);
  if (k === 'task') { if (!g('d-task')) return $('#d-task').focus(); const o = { title: g('d-task'), time: g('d-tasktime'), prio: ui.prio, date: ui.dt, done: false }; clr('d-task', 'd-tasktime'); warnAfter(make('task', o), o.date); }
  if (k === 'item') { if (!g('d-item')) return $('#d-item').focus(); const id = listId(), it = { id: uid(), n: g('d-item'), q: g('d-qty'), ok: false }; clr('d-item', 'd-qty'); patch(id, { items: [...S[id].items, it] }); $('#d-item').focus(); }
  if (k === 'exp') { const amt = num(g('d-amt')); if (!(amt > 0)) { toast(T('Indique un montant.', 'Enter an amount.')); return $('#d-amt').focus(); } const o = { amt, title: g('d-what'), date: g('d-expd') || today(), cat: ui.cat || cfg().cats[0].id }; clr('d-amt', 'd-what', 'd-expd'); make('exp', o); toast(T('Dépense ajoutée', 'Expense added') + ' · ' + short(o.date)); }
});
$('#dlg').addEventListener('click', (e) => { if (e.target.id === 'dlg') e.target.close(); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (V[h] && h !== ui.tab) { flush(); ui.tab = h; render(true); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) return flush(); if (ui.day0 !== today()) { if (ui.dt === ui.day0) { ui.dt = today(); ui.ym = today().slice(0, 7); } ui.day0 = today(); render(); } });

let npId = '';
setInterval(() => { if (document.hidden) return; const n = nextPrayer(), e = $('#pcd'); if (npId && n.id !== npId && !$('#dlg').open && ui.tab === 'prayer') render(); else if (e) e.textContent = pLeft(n); npId = n.id; }, 20000);

/* ---------- démarrage ---------- */
function local() { try { S = JSON.parse(ls.get('data')) || {}; } catch { S = {}; } ready = true; setStatus('local'); render(); }
async function connect() {
  if (!window.claude || !claude.use) return local();
  const slow = setTimeout(() => setStatus('slow'), 10000);
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), me = user && await user.id();
  if (!db || !me) { clearTimeout(slow); return local(); }
  col = db.collection('data/users/' + me);
  col.onSnapshot((q) => {
    const n = {}; q.docs.forEach((d) => { n[d.id] = d.data(); });
    for (const id of [...dirty, ...flying]) { if (S[id]) n[id] = S[id]; else delete n[id]; }
    if (live || edT) { const p = [edPage, inkId()]; p.forEach((i) => { if (S[i]) n[i] = S[i]; }); }
    const first = !ready && !q.metadata.fromCache; if (first) { ready = true; clearTimeout(slow); setStatus('sync'); }
    const ids = new Set([...Object.keys(S), ...Object.keys(n)]); let diff = false; for (const i of ids) if (S[i] !== n[i] && JSON.stringify(S[i]) !== JSON.stringify(n[i])) { diff = true; break; }
    S = n; if (diff || first) { render(); if (AI.open && !AI.busy) { const a = document.activeElement; if (!a || a.id !== 'd-chat') drawChat(); } if (ui.tab === 'notebook') paint(); }
  }, () => { clearTimeout(slow); ready = false; setStatus('err'); toast(T('Connexion perdue : recharge la page pour continuer.', 'Connection lost: reload the page to continue.')); });
}
function start(d) { if (d && d.ui) ui = { ...ui, ...d.ui }; const h = location.hash.slice(1); if (V[h]) ui.tab = h; top_(); render(); connect().catch(() => { if (!ready) local(); }); }
const hot = window.claude && claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => { flush(); return { ui }; });
if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
