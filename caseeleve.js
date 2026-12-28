/* =====================================================================
   PETITE FICHE D'UN ÉLÈVE DANS UNE LEÇON (comme AGX)
   Un clic sur la case d'un élève dans le planning ouvre un petit encadré :
   ce qu'il fait (leçon, examen blanc, prépa, évaluation), sa présence ou son
   résultat (validé / non validé…), moto ou maxi scooter, et des raccourcis
   (suivi, fiche, ouvrir la leçon, retirer). Tout s'enregistre tout de suite.
   ===================================================================== */
'use strict';

const POP = { sid: null, eid: null, x: 0, y: 0 };

function fermerPopEleve() {
  POP.sid = null; POP.eid = null;
  document.getElementById('pop-eleve')?.remove();
}

// Change le « mode » d'un élève dans une leçon (mêmes règles que dans la fenêtre de la leçon)
function appliquerModeEleve(s, p, m) {
  const avant = p.mode;
  if (m === 'lecon') delete p.mode; else p.mode = m;
  if (m === 'evaluation' && avant !== 'evaluation' && p.dur == null && toMin(s.fin) - toMin(s.debut) > 60) { p.dec = 0; p.dur = 60; p.horaireAuto = true; }
  if (m !== 'evaluation' && avant === 'evaluation' && p.horaireAuto) { delete p.dec; delete p.dur; delete p.horaireAuto; }
  if (!statutsEleve(s, p)[p.statut]) p.statut = 'prevu';
}

function contenuPopEleve(s, p) {
  const e = byId('eleves', p.eleveId), a = agenceDe(e);
  const direction = !estMoniteur();
  const lecon = categorie(s.type) === 'lecon';
  const m = modeP(s, p), hz = horaireP(s, p);
  const seg = (action, valeurs, actuel) => `<div class="pe-seg">${Object.entries(valeurs).map(([k, l]) => `<button type="button" class="${k === actuel ? 'on' : ''} ${k}" data-action="${action}" data-v="${k}">${l}</button>`).join('')}</div>`;
  return `
    <div class="pe-tete" style="--a:${esc(a?.couleur || '#94a3b8')}">
      <span class="pe-av">${esc((e?.prenom || e?.nom || '?').trim()[0]?.toUpperCase() || '?')}</span>
      <div class="pe-nom"><strong>${esc(eleveNom(e))}</strong>${agenceBadge(a)}</div>
      <button type="button" class="pe-x" data-action="popFermer" aria-label="Fermer">✕</button>
    </div>
    ${postitHtml(e, direction)}
    ${relaisHtml(s, p.eleveId, { postit: false })}
    <div class="pe-quand">${ICONE_TYPE[baseDe(s.type)] || '🏍️'} ${esc(TYPES[s.type].label)} · ${esc(fmtDayHead(s.date))} · <b>${heureCourte(hz.debut)}–${heureCourte(hz.fin)}</b>${DB.moniteurs.length > 1 ? ` · ${esc(moniteurNom(byId('moniteurs', s.moniteurId)))}` : ''}</div>
    ${lecon && direction ? `<div class="pe-lbl">Ce qu'il fait</div>${seg('popMode', { lecon: '🏍️ Leçon', blanc: '📝 Examen blanc', prepa: '🎯 Prépa', evaluation: '🧭 Éval', offerte: '🎁 Offerte' }, m)}` : ''}
    <div class="pe-lbl">${m === 'blanc' ? 'Examen blanc' : isExam(s.type) ? 'Résultat' : 'Présence'}</div>
    ${seanceAMoi(s) ? seg('popStatut', statutsEleve(s, p), p.statut) : `<div class="small"><b>${esc(statutsEleve(s, p)[p.statut] || p.statut)}</b> <span class="muted">· leçon d'un autre moniteur</span></div>`}
    ${direction ? `<div class="pe-lbl">Véhicule</div>${seg('popVehicule', VEHICULES, vehiculeP(p))}` : ''}
    <div class="pe-actions">
      ${estExamenBlanc(s, p) ? `<button type="button" class="btn small primary" data-action="popGrille" data-id="${s.id}" data-eleve="${p.eleveId}">📝 Grille</button>` : ''}
      <button type="button" class="btn small" data-action="popSuivi">📋 Suivi</button>
      ${direction ? '<button type="button" class="btn small" data-action="popFiche">👤 Fiche</button>' : ''}
      <button type="button" class="btn small" data-action="popLecon">✏️ La leçon</button>
      ${direction ? '<button type="button" class="btn small ghost pe-suppr" data-action="popRetirer" title="Retirer de la leçon">🗑️</button>' : ''}
    </div>`;
}

function afficherPopEleve() {
  const s = byId('seances', POP.sid); const p = s && s.eleves.find((q) => q.eleveId === POP.eid);
  if (!p) return fermerPopEleve();
  let el = document.getElementById('pop-eleve');
  if (!el) { el = document.createElement('div'); el.id = 'pop-eleve'; el.className = 'pop-eleve'; document.body.appendChild(el); }
  el.innerHTML = contenuPopEleve(s, p);
  // placé à côté du clic, sans sortir de l'écran
  const w = Math.min(320, window.innerWidth - 16);
  el.style.width = w + 'px';
  const h = el.offsetHeight;
  let x = POP.x + 12, y = POP.y - 20;
  if (x + w > window.innerWidth - 8) x = Math.max(8, POP.x - w - 12);
  if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
  el.style.left = x + 'px'; el.style.top = Math.max(8, y) + 'px';
}

function ouvrirPopEleve(sid, eid, x, y) {
  Object.assign(POP, { sid, eid, x, y });
  afficherPopEleve();
}

// Modifie l'élève dans la leçon ; refusé si ça crée un conflit (maxi scooter déjà pris…)
function modifierPopEleve(fn) {
  const s = byId('seances', POP.sid); if (!s) return fermerPopEleve();
  const essai = JSON.parse(JSON.stringify(s));
  const p = essai.eleves.find((q) => q.eleveId === POP.eid); if (!p) return fermerPopEleve();
  fn(essai, p);
  const { errors } = seanceConflicts(essai);
  if (errors.length) return toast(errors[0], true);
  s.eleves = essai.eleves;
  save(); render(); afficherPopEleve();
}

const CASE_ELEVE_ACTIONS = {
  caseEleve(d, el, e) {
    if (GLISSE.ignorerClic) return;
    const s = byId('seances', d.id); if (!s) return;
    const x = e ? e.clientX : 0, y = e ? e.clientY : 0;
    const ouvrir = () => ouvrirPopEleve(s.id, d.eid, x, y);
    // élève choisi à gauche : un double-clic l'ajoute dans cette leçon (comme avant)
    if (avecDoubleClic(e, ouvrir, () => { fermerPopEleve(); placerDirect({ lecon: s }); })) return;
    ouvrir();
  },
  popFermer() { fermerPopEleve(); },
  popMode(d) { modifierPopEleve((s, p) => appliquerModeEleve(s, p, d.v)); },
  popStatut(d) {
    if (!seanceAMoi(byId('seances', POP.sid))) return;
    modifierPopEleve((s, p) => { p.statut = d.v; });
    const sx = byId('seances', POP.sid);
    if (d.v === 'admis' && sx && sx.type === 'exam_circulation' && byId('eleves', POP.eid)?.statut !== 'obtenu') { const id = POP.eid; fermerPopEleve(); apresAdmisCirculation([id]); render(); }
    if (d.v === 'admis' && sx && sx.type === 'exam_plateau') { const id = POP.eid; fermerPopEleve(); apresAdmisPlateau([id]); }
    if (d.v === 'excuse') toast('Une place s\'est libérée : « ✏️ La leçon » vous propose des élèves pour la remplacer 💡');
  },
  popVehicule(d) { modifierPopEleve((s, p) => { p.vehicule = d.v === 'scooter' ? 'scooter' : 'moto'; }); },
  popSuivi() { const { sid, eid } = POP; fermerPopEleve(); openSuivi(eid, sid, null); },
  popFiche() { const { eid } = POP; fermerPopEleve(); go('eleves', { eleveOuvert: eid, ongletFiche: 'lecons', retourPlanning: true }); },
  popLecon() { const s = byId('seances', POP.sid); fermerPopEleve(); if (s) (estMoniteur() ? openSeanceMoniteur(s) : openSeance(s)); },
  popRetirer() {
    const s = byId('seances', POP.sid); if (!s) return fermerPopEleve();
    const p = s.eleves.find((q) => q.eleveId === POP.eid); const e = byId('eleves', POP.eid);
    if (p && p.factureId && !confirm('Cette leçon est déjà facturée pour cet élève. La retirer quand même ?')) return;
    if (!confirm(`Retirer ${eleveNom(e)} de cette leçon ?`)) return;
    const avant = [{ id: s.id, eleves: s.eleves.map((q) => ({ ...q })) }];
    s.eleves = s.eleves.filter((q) => q.eleveId !== POP.eid);
    const supprimee = !s.eleves.length ? s : null;
    if (supprimee) DB.seances = DB.seances.filter((x) => x !== s);
    GLISSE.annuler = { eleve: true, avant, supprimee };
    fermerPopEleve(); save(); render();
    toastAnnuler(`🗑️ ${eleveNom(e)} retiré de la leçon`);
  },
};

// on ferme la petite fiche en cliquant ailleurs, avec Échap, ou en changeant de page
document.addEventListener('pointerdown', (e) => {
  if (!POP.sid) return;
  if (e.target.closest('#pop-eleve') || e.target.closest('[data-action="caseEleve"]')) return;
  fermerPopEleve();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && POP.sid) fermerPopEleve(); });
window.addEventListener('resize', () => { if (POP.sid) fermerPopEleve(); });
