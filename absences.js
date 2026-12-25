/* =====================================================================
   ABSENCES DES MONITEURS — congés, maladie, formation, rendez-vous…
   Une absence couvre un ou plusieurs jours, en journée entière ou sur des heures.
   Elle apparaît grisée dans le planning et empêche d'y placer une leçon.
   Les absences sont rangées dans la fiche du moniteur (m.absences).
   ===================================================================== */
'use strict';

const MOTIFS_ABSENCE = { reunion: '👥 Réunion', bureau: '🗂️ Bureau', repos: '😴 Repos', conge: '🌴 Congé', maladie: '🤒 Maladie', formation: '📚 Formation', rdv: '📅 Rendez-vous', autre: '⛔ Absent' };
// Réunion, travail au bureau : le moniteur n'est pas libre pour des leçons, mais ces heures sont payées
const MOTIFS_PAYES = ['reunion', 'bureau'];
const estPaye = (a) => MOTIFS_PAYES.includes(a?.motif);
const heuresBloc = (a) => (a.journee ? 7 : Math.max(0, toMin(a.fin) - toMin(a.debut)) / 60);
// Heures payées hors leçons d'un moniteur entre deux dates : [{ date, a, h, passe }]
function blocsPayes(monId, du, au) {
  const auj = todayISO(), now = new Date().toTimeString().slice(0, 5), res = [];
  for (const a of absencesDe(byId('moniteurs', monId))) {
    if (!estPaye(a)) continue;
    for (let d = a.du > du ? a.du : du; d <= finAbsence(a) && d <= au; d = addDays(d, 1)) {
      res.push({ date: d, a, h: heuresBloc(a), passe: d < auj || (d === auj && !a.journee && a.fin <= now) });
      if (res.length > 400) break;
    }
  }
  return res;
}
const absencesDe = (m) => (m && Array.isArray(m.absences) ? m.absences : []);
const libelleAbsence = (a) => MOTIFS_ABSENCE[a.motif] || MOTIFS_ABSENCE.autre;
const finAbsence = (a) => a.au || a.du;

// Repos chaque semaine (ex. « il ne travaille pas le mercredi ») : m.repos = { 3: 'journee' | 'matin' | 'apresmidi' }
// (1 = lundi … 7 = dimanche ; matin = jusqu'à 13h, après-midi = à partir de 13h)
const REPOS = { journee: 'toute la journée', matin: 'le matin', apresmidi: "l'après-midi" };
const JOURS_SEMAINE = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const jourSemaine = (date) => ((parseISO(date).getDay() + 6) % 7) + 1;
function reposLe(m, date) {
  const j = jourSemaine(date), v = m && m.repos && m.repos[j];
  if (!v) return null;
  const a = { id: 'repos-' + j, motif: 'repos', note: `chaque ${JOURS_SEMAINE[j - 1]}`, du: date, au: date, journee: v === 'journee', debut: v === 'apresmidi' ? '13:00' : '00:00', fin: v === 'matin' ? '13:00' : '23:59' };
  return { a, debut: v === 'apresmidi' ? 13 * 60 : 0, fin: v === 'matin' ? 13 * 60 : 24 * 60 };
}
// Absences d'un moniteur un jour donné, en minutes depuis minuit
function absencesLe(monId, date) {
  const m = byId('moniteurs', monId);
  const res = absencesDe(m)
    .filter((a) => a.du <= date && date <= finAbsence(a))
    .map((a) => ({ a, debut: a.journee ? 0 : toMin(a.debut), fin: a.journee ? 24 * 60 : toMin(a.fin) }));
  const r = reposLe(m, date);
  return r ? res.concat(r) : res;
}
// Absence qui chevauche un créneau (minutes), ou null
function absenceSur(monId, date, debut, fin) {
  return absencesLe(monId, date).find((x) => x.debut < fin && debut < x.fin) || null;
}
function periodeAbsence(a) {
  const jours = a.du === finAbsence(a) ? `le ${fmtDate(a.du)}` : `du ${fmtDate(a.du)} au ${fmtDate(finAbsence(a))}`;
  return a.journee ? jours : `${jours}, de ${a.debut} à ${a.fin}`;
}
function messageAbsence(monId, x) {
  const motif = libelleAbsence(x.a).replace(/^\S+\s/, '').toLowerCase();
  return `${moniteurNom(byId('moniteurs', monId))} ${estPaye(x.a) ? 'est pris' : 'est absent'} (${motif}${x.a.journee ? '' : ` de ${x.a.debut} à ${x.a.fin}`}) : choisissez un autre moniteur ou un autre horaire.`;
}
// Nombre de jours d'un mois (AAAA-MM) où le moniteur a une absence
function joursAbsence(m, mois) {
  const jours = new Set();
  for (const a of absencesDe(m)) {
    if (estPaye(a)) continue;
    for (let d = a.du; d <= finAbsence(a); d = addDays(d, 1)) { if (d.startsWith(mois)) jours.add(d); if (jours.size > 400) break; }
  }
  return jours.size;
}

// Bandes grisées dans une colonne du planning
function blocsAbsence(c, hMin, hMax) {
  return absencesLe(c.mon, c.date).map(({ a, debut, fin }) => {
    const d = Math.max(debut, hMin), f = Math.min(fin, hMax);
    if (f <= d) return '';
    const action = estMoniteur() ? '' : `data-action="editAbsence" data-mon="${c.mon}" data-id="${a.id}"`;
    return `<div class="ag-absence ${a.motif || 'autre'}" style="top:${((d - hMin) / 30) * ROW_H}px;height:${((f - d) / 30) * ROW_H}px" ${action} title="${esc(libelleAbsence(a) + (a.note ? ' · ' + a.note : ''))}">
      <span>${esc(libelleAbsence(a))}${a.note ? `<small> · ${esc(a.note)}</small>` : ''}</span></div>`;
  }).join('');
}

// Leçons du moniteur pendant une absence
function leconsPendant(monId, abs) {
  return DB.seances.filter((s) => {
    if (s.moniteurId !== monId || s.date < abs.du || s.date > finAbsence(abs)) return false;
    if (abs.journee) return true;
    return toMin(s.debut) < toMin(abs.fin) && toMin(abs.debut) < toMin(s.fin);
  }).sort((x, y) => (x.date + x.debut).localeCompare(y.date + y.debut));
}

function openAbsences(monId, editId) {
  const m = byId('moniteurs', monId); if (!m) return;
  const a = editId ? absencesDe(m).find((x) => x.id === editId) : null;
  const v = a || { du: UI.date || todayISO(), au: '', journee: true, debut: '08:00', fin: '12:00', motif: 'conge', note: '' };
  const depuis = addDays(todayISO(), -60);
  const liste = absencesDe(m).filter((x) => finAbsence(x) >= depuis).sort((x, y) => x.du.localeCompare(y.du));
  openModal({
    title: `🌴 Absences — ${esc(moniteurNom(m))}`,
    body: `
      ${liste.length ? `<div class="abs-liste">${liste.map((x) => `<div class="chip-row ${x.id === editId ? 'on' : ''}">
          <span class="name">${esc(libelleAbsence(x))} <span class="muted small">${esc(periodeAbsence(x))}${x.note ? ' · ' + esc(x.note) : ''}</span></span>
          ${x.id === editId ? '<span class="badge info">en cours de modification</span>' : `<button class="btn small" data-action="editAbsence" data-mon="${monId}" data-id="${x.id}">Modifier</button>`}</div>`).join('')}</div>`
        : '<p class="muted small">Aucune absence prévue pour ce moniteur.</p>'}
      <h3 style="margin:14px 0 6px">${a ? "Modifier l'absence" : 'Ajouter une absence'}</h3>
      <form id="abs-form" class="form-grid" onsubmit="return false">
        <label class="field"><span>Motif</span><select name="motif">${Object.entries(MOTIFS_ABSENCE).map(([k, l]) => `<option value="${k}" ${v.motif === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>Précision (facultatif)</span><input name="note" value="${esc(v.note || '')}" placeholder="ex : vacances, dentiste…"></label>
        <label class="field"><span>Du</span><input type="date" name="du" value="${v.du}" required data-on-change="absDu"></label>
        <label class="field"><span>Au (inclus)</span><input type="date" name="au" value="${finAbsence(v)}"></label>
        <label class="field full abs-jour"><input type="checkbox" name="journee" ${v.journee ? 'checked' : ''} data-on-change="absJournee"> Toute la journée</label>
        <label class="field abs-h" ${v.journee ? 'hidden' : ''}><span>De</span><input type="time" step="900" name="debut" value="${v.debut || '08:00'}"></label>
        <label class="field abs-h" ${v.journee ? 'hidden' : ''}><span>À</span><input type="time" step="900" name="fin" value="${v.fin || '12:00'}"></label>
      </form>`,
    foot: `${a ? `<div class="left"><button class="btn danger" data-action="supprAbsence" data-mon="${monId}" data-id="${a.id}">Supprimer</button></div>` : ''}
      <button class="btn" data-action="closeModal">Fermer</button>
      <button class="btn primary" data-action="saveAbsence" data-mon="${monId}" data-id="${a ? a.id : ''}">Enregistrer</button>`,
  });
}

// Enregistre une absence ; renvoie false si c'est refusé (données incomplètes, ou l'utilisateur annule)
function enregistrerAbsence(m, f, journee, id) {
  if (!f.du) { toast('Indiquez le premier jour de l\'absence.', true); return false; }
  const au = f.au && f.au >= f.du ? f.au : f.du;
  if (!journee && !(f.debut && f.fin && f.debut < f.fin)) { toast("L'heure de fin doit être après l'heure de début.", true); return false; }
  const abs = { id: id || uid(), motif: f.motif || 'autre', note: f.note || '', du: f.du, au, journee };
  if (!journee) { abs.debut = f.debut; abs.fin = f.fin; }
  const lecons = leconsPendant(m.id, abs);
  if (lecons.length && !confirm(`Attention : ${lecons.length} leçon${lecons.length > 1 ? 's' : ''} de ${moniteurNom(m)} ${lecons.length > 1 ? 'sont prévues' : 'est prévue'} pendant cette absence :\n${lecons.slice(0, 6).map((s) => `- ${fmtDate(s.date)} ${s.debut}-${s.fin} (${TYPES[s.type].short})`).join('\n')}${lecons.length > 6 ? '\n…' : ''}\n\nEnregistrer quand même ? Pensez à les déplacer ou à changer de moniteur.`)) return false;
  m.absences = absencesDe(m).filter((x) => x.id !== abs.id).concat(abs);
  save();
  toast(estPaye(abs) ? `${libelleAbsence(abs)} enregistrée : ${moniteurNom(m)}, ${periodeAbsence(abs)} · heures payées` : `🌴 Absence enregistrée : ${moniteurNom(m)}, ${periodeAbsence(abs)}`);
  return abs;
}

/* ---------- Colonne de gauche du planning : poser une absence (comme AGX) ---------- */
const ABS_RAPIDE = { ouvert: false, mon: '', motif: 'conge', journee: true };
function panneauAbsence() {
  if (estMoniteur() || !DB.moniteurs.length) return '';
  const r = ABS_RAPIDE;
  const mon = byId('moniteurs', r.mon) ? r.mon : (UI.moniteurSemaine && byId('moniteurs', UI.moniteurSemaine) ? UI.moniteurSemaine : DB.moniteurs[0].id);
  if (!r.ouvert) return `<button type="button" class="btn small pa-abs-btn" data-action="absRapideOuvrir">🌴 Absence d'un moniteur</button>`;
  return `<div class="pa-abs" id="pa-abs">
    <div class="row" style="justify-content:space-between"><strong>🌴 Absence d'un moniteur</strong><button type="button" class="btn small ghost" data-action="absRapideFermer" aria-label="Fermer">✕</button></div>
    <div class="pa-abs-mons">${DB.moniteurs.map((m) => `<button type="button" class="${m.id === mon ? 'on' : ''}" style="--c:${esc(m.couleur || '#94a3b8')}" data-action="absRapideMon" data-id="${m.id}">${esc(moniteurNom(m))}</button>`).join('')}</div>
    <div class="pe-seg">${Object.entries(MOTIFS_ABSENCE).map(([k, l]) => `<button type="button" class="${k === r.motif ? 'on' : ''}" data-action="absRapideMotif" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="pa-abs-dates"><label>Du<input type="date" id="pa-abs-du" value="${UI.date}"></label><label>Au<input type="date" id="pa-abs-au" value="${UI.date}"></label></div>
    <label class="row small" style="gap:6px"><input type="checkbox" id="pa-abs-jour" style="width:auto" ${r.journee ? 'checked' : ''} data-on-change="absRapideJour"> Toute la journée</label>
    ${r.journee ? '' : `<div class="pa-abs-dates"><label>De<input type="time" step="900" id="pa-abs-de" value="08:00"></label><label>À<input type="time" step="900" id="pa-abs-a" value="12:00"></label></div>`}
    <input id="pa-abs-note" placeholder="Précision (facultatif)">
    <button type="button" class="btn primary" data-action="absRapidePoser" data-mon="${mon}">Mettre sur le planning</button>
    <div class="pa-conseil" style="margin:0">👆 Ou directement sur le planning : <b>clic</b> sur une case = toute la journée, <b>glisser</b> = seulement ces heures (dans la colonne du moniteur).</div>
  </div>`;
}

// Bloc « Absence d'un moniteur » ouvert : sélection directe sur le planning (clic = journée, glisser = des heures)
function absenceDepuisPlanning(monId, date, a, b) {
  const m = byId('moniteurs', monId); if (!m) return;
  const note = ($('#pa-abs-note')?.value || '').trim();
  const f = { motif: ABS_RAPIDE.motif, note, du: date, au: date, debut: a != null ? fromMin(a) : '', fin: b != null ? fromMin(b) : '' };
  if (enregistrerAbsence(m, f, a == null)) { ABS_RAPIDE.mon = m.id; render(); }
}

/* ---------- Onglet « Moniteurs » : congés et absences de chacun ---------- */
function heuresMoniteur(monId, du, au) {
  // comme dans le Récap : leçon annulée ou où tous les élèves sont excusés = pas comptée ; en même temps : compté une fois
  return heuresReelles(DB.seances.filter((s) => s.moniteurId === monId && s.date >= du && s.date <= au && seanceCompte(s)))
    + blocsPayes(monId, du, au).reduce((t, x) => t + x.h, 0); // + réunions / bureau
}
// Plus de 35 h dans la semaine (lundi → dimanche) : petit signe sur sa colonne du planning
const HEURES_MAX_SEMAINE = 35;
function heuresSemaineMoniteur(monId, date) {
  const lundi = mondayOf(date);
  return heuresMoniteur(monId, lundi, addDays(lundi, 6));
}
function viewMoniteurs() {
  const auj = todayISO(), mois = auj.slice(0, 7);
  const lundi = mondayOf(auj);
  return `
  <div class="toolbar"><h1>Moniteurs</h1><div class="spacer"></div><button class="btn primary" data-action="editMoniteur">+ Ajouter un moniteur</button></div>
  ${DB.moniteurs.length ? `<div class="moni-grille">${DB.moniteurs.map((m) => {
    const aVenir = absencesDe(m).filter((x) => finAbsence(x) >= auj).sort((x, y) => x.du.localeCompare(y.du));
    const passees = absencesDe(m).filter((x) => finAbsence(x) < auj && finAbsence(x) >= addDays(auj, -60)).sort((x, y) => y.du.localeCompare(x.du));
    const absentAuj = absencesLe(m.id, auj)[0];
    const ligne = (x) => `<div class="moni-abs ${x.motif || 'autre'}"><span><b>${esc(libelleAbsence(x))}</b> ${esc(periodeAbsence(x))}${x.note ? ` <span class="muted">· ${esc(x.note)}</span>` : ''}</span><button class="btn small ghost" data-action="editAbsence" data-mon="${m.id}" data-id="${x.id}">Modifier</button></div>`;
    const coul = m.couleur || '#94a3b8';
    const hSem = heuresMoniteur(m.id, lundi, addDays(lundi, 6)), hMois = heuresMoniteur(m.id, mois + '-01', mois + '-31');
    const pct = Math.min(100, (hSem / HEURES_MAX_SEMAINE) * 100);
    const repos = JOURS_SEMAINE.map((jr, k) => { const v = (m.repos || {})[k + 1]; return v ? `${jr.toLowerCase()}${v === 'matin' ? ' matin' : v === 'apresmidi' ? ' après-midi' : ''}` : ''; }).filter(Boolean);
    const ouvert = (UI.reposOuvert || {})[m.id];
    return `<div class="card moni-carte2">
      <div class="mc2-tete" style="--c:${esc(coul)}"><span class="mc2-av">${esc((m.prenom || '?').trim()[0].toUpperCase())}</span>
        <div><b>${esc(moniteurNom(m))}</b><div class="mc2-etat">${absentAuj ? `🌴 ${esc(libelleAbsence(absentAuj.a))} aujourd'hui` : '✅ disponible aujourd\'hui'}${m.tel ? ` · <a href="tel:${esc(m.tel)}">📞 ${esc(m.tel)}</a>` : ''}</div></div>
        <button class="mc2-modif" data-action="editMoniteur" data-id="${m.id}" title="Modifier le moniteur">✏️</button></div>
      <div class="mc2-corps">
        <div class="mc2-anneau" style="background:conic-gradient(${esc(coul)} ${pct}%, #e2e8f0 0)" title="Heures cette semaine (alerte à ${HEURES_MAX_SEMAINE} h)"><div><b>${fmtH(hSem)}</b><small>/ ${HEURES_MAX_SEMAINE} h</small></div></div>
        <div class="mc2-infos"><div><b>${fmtH(hMois)}</b> ce mois-ci</div><div><b>${joursAbsence(m, mois)}</b> jour${joursAbsence(m, mois) > 1 ? 's' : ''} d'absence ce mois</div><div class="muted small">Repos : ${repos.length ? esc(repos.join(', ')) : 'aucun'}</div></div>
      </div>
      ${aVenir.length ? `<div class="mc2-abs">${aVenir.map(ligne).join('')}</div>` : ''}
      ${passees.length ? `<details class="mc2-abs"><summary class="small muted">Absences passées (2 derniers mois) : ${passees.length}</summary>${passees.map(ligne).join('')}</details>` : ''}
      ${ouvert ? `<div class="mc2-repos"><div class="repos-jours">${JOURS_SEMAINE.map((jr, k) => { const v = (m.repos || {})[k + 1]; return `<button type="button" class="${v || ''}" data-action="reposCycle" data-mon="${m.id}" data-j="${k + 1}" title="${jr} : ${v ? REPOS[v] : 'travaille'} (appuyez pour changer)"><b>${jr.slice(0, 3)}</b><small>${v === 'journee' ? 'repos' : v === 'matin' ? 'matin' : v === 'apresmidi' ? 'ap.-midi' : '✓'}</small></button>`; }).join('')}</div>
        <div class="small muted">Appuyez sur un jour : repos toute la journée → le matin → l'après-midi → travaille.</div></div>` : ''}
      <div class="mc2-btns"><button class="btn primary small" data-action="absencesMoniteur" data-id="${m.id}">🌴 Congé / absence</button><button class="btn small ${ouvert ? 'on' : ''}" data-action="reposOuvrir" data-id="${m.id}">📅 Jours de repos</button></div>
    </div>`;
  }).join('')}</div>` : '<div class="card empty">Aucun moniteur. <button class="btn primary" data-action="editMoniteur">+ Ajouter un moniteur</button></div>'}`;
}

const ABSENCE_ACTIONS = {
  // fenêtre « Placer sur le planning » : ce créneau n'est pas une leçon (réunion, bureau, absent)
  blocPoser(d) {
    readDraft();
    const m = byId('moniteurs', draft.moniteurId); if (!m) return;
    const f = { motif: d.m, note: '', du: draft.date, au: draft.date, debut: draft.debut, fin: draft.fin };
    if (enregistrerAbsence(m, f, false)) { closeModal(); render(); }
  },
  reposOuvrir(d) { UI.reposOuvert = Object.assign({}, UI.reposOuvert); UI.reposOuvert[d.id] = !UI.reposOuvert[d.id]; render(); },
  reposCycle(d) {
    const m = byId('moniteurs', d.mon); if (!m) return;
    const ordre = [undefined, 'journee', 'matin', 'apresmidi'];
    m.repos = Object.assign({}, m.repos || {});
    const suivant = ordre[(ordre.indexOf(m.repos[d.j]) + 1) % ordre.length];
    if (suivant) m.repos[d.j] = suivant; else delete m.repos[d.j];
    save(); render();
    if (suivant) {
      const r = (date) => reposLe(m, date);
      const genees = DB.seances.filter((s) => s.moniteurId === m.id && s.date >= todayISO() && jourSemaine(s.date) === Number(d.j) && (() => { const x = r(s.date); return x && toMin(s.debut) < x.fin && x.debut < toMin(s.fin); })());
      toast(genees.length ? `⚠️ ${moniteurNom(m)} : ${genees.length} leçon${genees.length > 1 ? 's' : ''} déjà prévue${genees.length > 1 ? 's' : ''} ${JOURS_SEMAINE[d.j - 1]} ${REPOS[suivant]} — pensez à les déplacer.` : `😴 ${moniteurNom(m)} ne travaille pas le ${JOURS_SEMAINE[d.j - 1]} (${REPOS[suivant]})`, genees.length > 0);
    } else toast(`${moniteurNom(m)} travaille le ${JOURS_SEMAINE[d.j - 1]}`);
  },
  absRapideOuvrir() { ABS_RAPIDE.ouvert = true; render(); },
  absRapideFermer() { ABS_RAPIDE.ouvert = false; render(); },
  absRapideMon(d) { ABS_RAPIDE.mon = d.id; const du = $('#pa-abs-du')?.value, au = $('#pa-abs-au')?.value; render(); if (du) { $('#pa-abs-du').value = du; $('#pa-abs-au').value = au; } },
  absRapideMotif(d) { ABS_RAPIDE.motif = d.v; $$('#pa-abs .pe-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === d.v)); },
  absRapideJour(d, el) { ABS_RAPIDE.journee = el.checked; const du = $('#pa-abs-du').value, au = $('#pa-abs-au').value; render(); $('#pa-abs-du').value = du; $('#pa-abs-au').value = au; },
  absRapidePoser(d) {
    const m = byId('moniteurs', d.mon); if (!m) return;
    const f = { motif: ABS_RAPIDE.motif, note: $('#pa-abs-note').value.trim(), du: $('#pa-abs-du').value, au: $('#pa-abs-au').value, debut: $('#pa-abs-de')?.value, fin: $('#pa-abs-a')?.value };
    const abs = enregistrerAbsence(m, f, ABS_RAPIDE.journee);
    if (!abs) return;
    ABS_RAPIDE.mon = m.id; ABS_RAPIDE.ouvert = false;
    UI.date = abs.du; render(); // on montre l'absence sur le planning
  },
  absencesMoniteur(d) { openAbsences(d.id); },
  editAbsence(d) { if (estMoniteur()) return; if (String(d.id).startsWith('repos-')) return go('moniteurs'); openAbsences(d.mon, d.id); },
  absDu(d, el) { const au = $('#abs-form [name=au]'); if (!au.value || au.value < el.value) au.value = el.value; },
  absJournee(d, el) { $$('#abs-form .abs-h').forEach((x) => { x.hidden = el.checked; }); },
  saveAbsence(d) {
    const m = byId('moniteurs', d.mon); if (!m) return;
    const f = formData($('#abs-form'));
    if (!enregistrerAbsence(m, f, $('#abs-form [name=journee]').checked, d.id)) return;
    closeModal(); render();
  },
  supprAbsence(d) {
    const m = byId('moniteurs', d.mon); if (!m) return;
    if (!confirm('Supprimer cette absence ?')) return;
    m.absences = absencesDe(m).filter((x) => x.id !== d.id);
    save(); openAbsences(m.id); render(); toast('Absence supprimée');
  },
};
