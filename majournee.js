/* ---------------------------------------------------------------------
   « Ma journée » : la liste des élèves du jour d'un moniteur, dans l'ordre,
   avec un bouton par résultat (présent / absent…) — pensé pour le téléphone.
   --------------------------------------------------------------------- */
function viewMaJournee() {
  const moni = estMoniteur();
  if (moni) UI.journeeMon = Cloud.monId;
  if (!UI.journeeMon || !byId('moniteurs', UI.journeeMon)) UI.journeeMon = (DB.moniteurs[0] || {}).id;
  const m = byId('moniteurs', UI.journeeMon);
  const auj = todayISO();
  const liste = DB.seances.filter((s) => s.date === UI.date && s.moniteurId === UI.journeeMon && s.eleves.length)
    .sort((a, b) => a.debut.localeCompare(b.debut));
  const nbEl = liste.reduce((n, s) => n + s.eleves.length, 0);
  const aNoter = liste.reduce((n, s) => n + (s.annule ? 0 : s.eleves.filter((p) => p.statut === 'prevu').length), 0);
  const maintenant = new Date().toTimeString().slice(0, 5);

  const carte = (s) => {
    const passee = s.date < auj || (s.date === auj && s.fin <= maintenant);
    const enCours = s.date === auj && s.debut <= maintenant && s.fin > maintenant;
    const aMoi = seanceAMoi(s);
    const lignes = s.eleves.map((p, i) => {
      const e = byId('eleves', p.eleveId);
      const a = agenceDe(e);
      const hz = horaireP(s, p);
      const mode = categorie(s.type) === 'lecon' ? modeP(s, p) : '';
      const choix = Object.entries(statutsEleve(s, p)).filter(([k]) => k !== 'prevu');
      const court = { present: '✅ Présent', absent: '❌ Absent', excuse: '🙏 Excusé', valide: '✅ Validé', nonvalide: '❌ Non validé', admis: '✅ Admis', ajourne: '❌ Ajourné', nonexam: '⛔ Non exam.' };
      const alerte = isExam(s.type) && p.statut === 'prevu' && !s.annule ? alerteHeures(p.eleveId, s) : '';
      return `<div class="mj-el ${p.statut}">
        <div class="mj-qui">
          <span class="mj-av" style="--a:${esc(a?.couleur || '#94a3b8')}">${esc((e?.prenom || e?.nom || '?').trim()[0]?.toUpperCase() || '?')}</span>
          <div class="mj-nom"><strong>${esc(eleveNom(e))}</strong>
            <div class="small muted">${esc(a?.nom || '')}${hz.partiel ? ` · ⏱ ${hz.debut}–${hz.fin}` : ''}${mode && mode !== 'lecon' ? ` · ${MODES_ELEVE[mode]}` : ''}${vehiculeP(p) === 'scooter' ? ' · 🛵' : ''}</div>
            ${alerte ? `<div>${alerte}</div>` : ''}
          </div>
          ${e?.tel ? `<a class="btn small mj-tel" href="tel:${esc(e.tel)}" title="Appeler ${esc(e.tel)}">📞</a>` : ''}
          ${aMoi && !isExam(s.type) ? `<button class="btn small" data-action="openSuivi" data-eleve="${p.eleveId}" data-seance="${s.id}" title="Fiche de suivi">📋</button>` : ''}
        </div>
        ${s.annule ? '' : `<div class="mj-btns">${choix.map(([k, l]) => `<button class="mj-st ${k} ${p.statut === k ? 'on' : ''}" ${aMoi ? `data-action="mjStatut" data-id="${s.id}" data-i="${i}" data-st="${k}"` : 'disabled'}>${court[k] || l}</button>`).join('')}</div>`}
      </div>`;
    }).join('');
    return `<div class="mj-carte ${s.type} ${passee ? 'passee' : ''} ${enCours ? 'en-cours' : ''} ${s.annule ? 'annule' : ''}">
      <div class="mj-tete" data-action="mjOuvrir" data-id="${s.id}">
        <span class="mj-heure">${s.debut}<small>${s.fin}</small></span>
        <span class="mj-type">${ICONE_TYPE[baseDe(s.type)] || '🏍️'} ${TYPES[s.type].label}${enCours ? ' <span class="badge ok">en cours</span>' : ''}${s.annule ? ' <span class="badge bad">🚫 annulé</span>' : ''}
          ${s.lieu ? `<div class="small muted">📍 ${esc(s.lieu)}</div>` : ''}</span>
        <span class="mj-nb">${s.eleves.length} 👤</span>
      </div>
      ${lignes}
    </div>`;
  };

  return `
  <div class="toolbar">
    ${segModesPlanning()}
    <div class="ag-datepill"><button class="btn" data-action="navPrev" aria-label="Jour précédent">◀</button>
      <input type="date" value="${UI.date}" data-on-change="navPick" aria-label="Date">
      <button class="btn" data-action="navNext" aria-label="Jour suivant">▶</button></div>
    <button class="btn" data-action="navToday">Aujourd'hui</button>
  </div>
  ${moni || DB.moniteurs.length < 2 ? '' : `<div class="seg mj-monis">${DB.moniteurs.map((x) => `<button class="${x.id === UI.journeeMon ? 'on' : ''}" data-action="mjMoniteur" data-id="${x.id}"><span class="dot" style="background:${esc(x.couleur)}"></span>${esc(moniteurNom(x))}</button>`).join('')}</div>`}
  <div class="mj-jour">
    <h1 class="cap mj-titre">${UI.date === auj ? "Aujourd'hui · " : ''}${esc(fmtDayLong(UI.date))}</h1>
    <p class="mj-resume">${m ? `<span class="dot" style="background:${esc(m.couleur)}"></span>${esc(moniteurNom(m))} · ` : ''}${liste.length} séance${liste.length > 1 ? 's' : ''} · ${nbEl} élève${nbEl > 1 ? 's' : ''}${aNoter && UI.date <= auj ? ` · <b class="mj-anoter">${aNoter} à noter</b>` : ''}</p>
    ${liste.length ? liste.map(carte).join('') : `<div class="card empty">Aucune leçon ce jour-là 🎉</div>`}
    ${motosActives().length ? `<div class="mj-km"><span>🛣️ Fin de journée : notez les km</span>${motosActives().map((m) => `<button class="btn small" data-action="noterKm" data-id="${m.id}"><span class="dot" style="background:${esc(m.couleur || '#94a3b8')}"></span>${esc(nomMoto(m))}</button>`).join('')}</div>` : ''}
  </div>`;
}

// Jour · Semaine · Ma journée
function segModesPlanning() {
  return `<div class="seg">
    <button class="${UI.mode === 'jour' ? 'on' : ''}" data-action="setMode" data-m="jour">Jour</button>
    <button class="${UI.mode === 'semaine' ? 'on' : ''}" data-action="setMode" data-m="semaine">Semaine</button>
    <button class="${UI.mode === 'journee' ? 'on' : ''}" data-action="setMode" data-m="journee" title="La liste des élèves du jour, avec présent / absent">📋 ${estMoniteur() ? 'Ma journée' : 'Liste du jour'}</button>
  </div>`;
}

const JOURNEE_ACTIONS = {
  mjStatut(d) {
    const s = byId('seances', d.id);
    if (!s || !seanceAMoi(s) || s.annule) return;
    const p = s.eleves[+d.i];
    if (!p) return;
    p.statut = p.statut === d.st ? 'prevu' : d.st; // re-toucher le même bouton : on revient à « prévu »
    save(); render();
    if (p.statut !== 'prevu') toast(`${eleveNom(byId('eleves', p.eleveId))} : ${statutsEleve(s, p)[p.statut]}`);
    if (p.statut === 'admis' && s.type === 'exam_circulation' && byId('eleves', p.eleveId)?.statut !== 'obtenu') { apresAdmisCirculation([p.eleveId]); render(); }
  },
  mjMoniteur(d) { UI.journeeMon = d.id; render(); },
  mjOuvrir(d) { const s = byId('seances', d.id); if (s) (estMoniteur() ? openSeanceMoniteur(s) : openSeance(s)); },
};
