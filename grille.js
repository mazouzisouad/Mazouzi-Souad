/* ---------------------------------------------------------------------
   GRILLE DE L'EXAMEN BLANC
   Le moniteur coche, point par point, ce qui est validé ou non, et les
   fautes éliminatoires. Le résultat (Validé / Non validé) se met tout seul.
   --------------------------------------------------------------------- */
const GRILLES_BLANC = {
  plateau: {
    titre: 'Examen blanc plateau (hors circulation)',
    parties: [
      ['Avant de rouler', [
        ['equip', 'Équipement complet et bien attaché (casque, gants, blouson, pantalon, bottes)'],
        ['verif', 'Vérifications de la moto (question / fiche)'],
        ['deplac', 'Déplacer la moto sans moteur, béquille'],
      ]],
      ['Parcours lent (maniabilité)', [
        ['l_pied', 'Sans poser le pied'],
        ['l_plot', 'Sans toucher ni renverser de plot'],
        ['l_temps', 'Dans le temps'],
        ['l_regard', 'Regard et position sur la moto'],
      ]],
      ['Parcours rapide', [
        ['r_allure', 'Allure demandée atteinte'],
        ['r_frein', 'Freinage d\'urgence : arrêt dans la zone'],
        ['r_evit', 'Évitement : bon côté, sans toucher'],
        ['r_controle', 'Contrôle de la moto (trajectoire, équilibre)'],
      ]],
      ['Questions', [
        ['oral', 'Interrogation orale (fiche)'],
        ['secours', 'Premiers secours'],
      ]],
    ],
    fautes: [
      ['chute', 'Chute ou perte de contrôle'],
      ['pied', 'Pied posé au parcours lent'],
      ['plot', 'Plot renversé / sortie du parcours'],
      ['vitesse', 'Allure ou temps non respectés'],
      ['equipement', 'Équipement manquant'],
    ],
  },
  circulation: {
    titre: 'Examen blanc circulation',
    parties: [
      ['Connaître et maîtriser sa moto', [
        ['equip', 'Équipement et installation sur la moto'],
        ['demarrer', 'Démarrer, s\'arrêter, rapports'],
        ['trajectoire', 'Trajectoire et équilibre'],
        ['freinage', 'Freinage'],
      ]],
      ['Appréhender la route', [
        ['info', 'Prise d\'information (rétros, contrôles, regard)'],
        ['allure', 'Adapter l\'allure'],
        ['position', 'Position sur la chaussée'],
        ['intersect', 'Intersections et priorités'],
        ['direction', 'Changements de direction'],
        ['signal', 'Respect de la signalisation'],
      ]],
      ['Partager la route', [
        ['depass', 'Dépassements et croisements'],
        ['distances', 'Distances de sécurité'],
        ['insertion', 'Insertion / voie rapide'],
        ['courtoisie', 'Communication et courtoisie'],
      ]],
      ['Autonomie', [
        ['itineraire', 'Suivre un itinéraire seul'],
        ['eco', 'Conduite économique et souple'],
      ]],
    ],
    fautes: [
      ['stop', 'Stop ou feu rouge non respecté'],
      ['priorite', 'Refus de priorité'],
      ['ligne', 'Ligne continue franchie'],
      ['vitesse', 'Vitesse dangereuse'],
      ['danger', 'Danger / le moniteur a dû intervenir'],
    ],
  },
};

const estExamenBlanc = (s, p) => isBlanc(s.type) || (categorie(s.type) === 'lecon' && p && p.mode === 'blanc');

// Résultat d'une grille : 'valide', 'nonvalide' ou '' (pas finie)
function resultatGrille(g, base) {
  const G = GRILLES_BLANC[base]; if (!g || !G) return '';
  if ((g.fautes || []).length) return 'nonvalide';
  const cles = G.parties.flatMap(([, l]) => l.map(([k]) => k));
  const v = cles.map((k) => (g.items || {})[k]);
  if (v.includes('ko')) return 'nonvalide';
  return v.every((x) => x === 'ok') ? 'valide' : '';
}
function resumeGrille(g, base) {
  const G = GRILLES_BLANC[base]; if (!g || !G) return '';
  const cles = G.parties.flatMap(([, l]) => l.map(([k]) => k));
  const ok = cles.filter((k) => (g.items || {})[k] === 'ok').length;
  const r = resultatGrille(g, base);
  return `<span class="badge ${r === 'valide' ? 'ok' : r === 'nonvalide' ? 'bad' : ''}" title="Grille de l'examen blanc">📝 ${ok}/${cles.length}${(g.fautes || []).length ? ` · ⛔ ${g.fautes.length} éliminatoire${g.fautes.length > 1 ? 's' : ''}` : ''}</span>`;
}

const GRILLE = { sid: null, eid: null, g: null, retour: null };
function openGrille(sid, eid, retour) {
  const s = byId('seances', sid); if (!s) return;
  const p = s.eleves.find((q) => q.eleveId === eid); if (!p) return;
  const base = baseDe(s.type);
  GRILLE.sid = sid; GRILLE.eid = eid; GRILLE.retour = retour || null;
  GRILLE.g = JSON.parse(JSON.stringify(p.grille || { items: {}, fautes: [], note: '' }));
  dessinerGrille(s, base);
}
function dessinerGrille(s, base) {
  const G = GRILLES_BLANC[base], g = GRILLE.g, e = byId('eleves', GRILLE.eid);
  const peut = !estMoniteur() || seanceAMoi(s);
  const r = resultatGrille(g, base);
  openModal({
    title: `📝 ${esc(G.titre)} — ${esc(eleveNom(e))}`,
    wide: true,
    body: `<div class="grille-info small muted">${esc(fmtDayLong(s.date))} · ${s.debut} · ${esc(moniteurNom(byId('moniteurs', s.moniteurId)))}</div>
      ${G.parties.map(([titre, items]) => `<div class="grille-partie"><div class="grille-titre">${esc(titre)}</div>
        ${items.map(([k, lib]) => { const v = (g.items || {})[k] || ''; return `<div class="grille-ligne ${v}"><span>${esc(lib)}</span>
          <span class="grille-btns"><button type="button" class="${v === 'ok' ? 'on ok' : ''}" data-action="grilleItem" data-k="${k}" data-v="ok" ${peut ? '' : 'disabled'}>✅ Validé</button><button type="button" class="${v === 'ko' ? 'on ko' : ''}" data-action="grilleItem" data-k="${k}" data-v="ko" ${peut ? '' : 'disabled'}>❌ À revoir</button></span></div>`; }).join('')}</div>`).join('')}
      <div class="grille-partie grille-fautes"><div class="grille-titre">⛔ Fautes éliminatoires</div>
        ${G.fautes.map(([k, lib]) => `<label class="grille-faute"><input type="checkbox" data-on-change="grilleFaute" data-k="${k}" ${(g.fautes || []).includes(k) ? 'checked' : ''} ${peut ? '' : 'disabled'}> ${esc(lib)}</label>`).join('')}</div>
      <label class="field full"><span>Remarque du moniteur</span><textarea id="grille-note" rows="2" ${peut ? '' : 'disabled'} placeholder="ex : bien au lent, freinage à travailler">${esc(g.note || '')}</textarea></label>
      <div class="grille-res ${r}">${r === 'valide' ? '✅ Examen blanc validé' : r === 'nonvalide' ? '❌ Examen blanc non validé' : '⏳ Cochez chaque point pour avoir le résultat'}</div>`,
    foot: `<button class="btn" data-action="grilleFermer">${peut ? 'Annuler' : 'Fermer'}</button>${peut ? '<button class="btn primary" data-action="grilleEnregistrer">Enregistrer</button>' : ''}`,
  });
}
function retourGrille() {
  const s = byId('seances', GRILLE.sid);
  if (GRILLE.retour === 'draft' && draft) openSeance(draft);
  else if (GRILLE.retour === 'moniteur' && s) openSeanceMoniteur(s);
  else closeModal();
}

const GRILLE_ACTIONS = {
  popGrille(d) { if (typeof fermerPopEleve === 'function') fermerPopEleve(); openGrille(d.id, d.eleve, estMoniteur() ? 'moniteur' : null); },
  grilleOuvrir(d) {
    if (estMoniteur()) { openGrille(d.id, d.eleve, 'moniteur'); return; }
    if (typeof readDraft === 'function' && draft && draft.id === d.id) readDraft();
    openGrille(d.id, d.eleve, draft && draft.id === d.id ? 'draft' : null);
  },
  grilleItem(d) {
    const g = GRILLE.g; g.items = g.items || {};
    g.items[d.k] = g.items[d.k] === d.v ? '' : d.v; // 2e appui : on enlève
    g.note = $('#grille-note')?.value || g.note;
    dessinerGrille(byId('seances', GRILLE.sid), baseDe(byId('seances', GRILLE.sid).type));
  },
  grilleFaute(d, el) {
    const g = GRILLE.g; g.fautes = (g.fautes || []).filter((k) => k !== d.k);
    if (el.checked) g.fautes.push(d.k);
    g.note = $('#grille-note')?.value || g.note;
    dessinerGrille(byId('seances', GRILLE.sid), baseDe(byId('seances', GRILLE.sid).type));
  },
  grilleFermer() { retourGrille(); },
  grilleEnregistrer() {
    const s = byId('seances', GRILLE.sid); if (!s) return closeModal();
    const base = baseDe(s.type), g = GRILLE.g;
    g.note = ($('#grille-note')?.value || '').trim();
    g.le = new Date().toISOString(); g.par = moniteurNom(byId('moniteurs', s.moniteurId));
    const r = resultatGrille(g, base);
    const appliquer = (seance) => { const p = seance && seance.eleves.find((q) => q.eleveId === GRILLE.eid); if (!p) return; p.grille = JSON.parse(JSON.stringify(g)); if (r) p.statut = r; };
    appliquer(s);
    if (draft && draft.id === s.id) appliquer(draft);
    save(); render();
    toast(r === 'valide' ? '✅ Examen blanc validé' : r === 'nonvalide' ? '❌ Examen blanc non validé' : '📝 Grille enregistrée');
    retourGrille();
  },
};
