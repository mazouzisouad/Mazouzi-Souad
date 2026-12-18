// Trame du livret d'apprentissage moto (Sécurité routière) : 4 compétences.
// À chaque leçon, le moniteur note où en est l'élève sur chaque point : abordé → traité → assimilé.
// L'état de l'élève = ce qui a été noté à ses dernières leçons (fiche de suivi).
const TRAME = [
  { c: 'C1', titre: 'Maîtriser la moto hors circulation', base: 'plateau', items: [
    ['c1a', 'Équipement, vérifications, commandes'], ['c1b', 'Déplacer la moto sans moteur'], ['c1c', 'Position, démarrer, s\'arrêter'],
    ['c1d', 'Allure lente : regard, équilibre'], ['c1e', 'Slalom et huit'], ['c1f', 'Passer les vitesses'],
    ['c1g', 'Freinage'], ['c1h', 'Évitement'], ['c1i', 'Inclinaison, virage'] ] },
  { c: 'C2', titre: 'Circuler dans des conditions normales', base: 'circulation', items: [
    ['c2a', 'Signalisation et indices'], ['c2b', 'Position sur la chaussée'], ['c2c', 'Adapter l\'allure'],
    ['c2d', 'Tourner à droite, à gauche'], ['c2e', 'Intersections et priorités'], ['c2f', 'Ronds-points'], ['c2g', 'S\'arrêter, stationner'] ] },
  { c: 'C3', titre: 'Conditions difficiles, partager la route', base: 'circulation', items: [
    ['c3a', 'Distances de sécurité'], ['c3b', 'Croiser, dépasser, être dépassé'], ['c3c', 'Virages et déclivités'],
    ['c3d', 'Communiquer avec les autres'], ['c3e', 'Voies rapides'], ['c3f', 'Circulation dense, inter-files'],
    ['c3g', 'Adhérence, visibilité réduites'], ['c3h', 'Tunnels, ponts, passages à niveau'] ] },
  { c: 'C4', titre: 'Conduite autonome, sûre et économique', base: 'circulation', items: [
    ['c4a', 'Itinéraire en autonomie'], ['c4b', 'Trajet long'], ['c4c', 'Risques : alcool, fatigue, vitesse'],
    ['c4d', 'Conduite économique'], ['c4e', 'Accident : protéger, alerter, secourir'] ] },
];
const NIVEAUX_TRAME = ['Pas vu', 'Abordé', 'Traité', 'Assimilé'];
const ITEM_TRAME = Object.fromEntries(TRAME.flatMap((C) => C.items.map(([k, t]) => [k, { t, c: C.c, base: C.base }])));
const itemsTrame = (base) => TRAME.filter((C) => C.base === base).flatMap((C) => C.items.map(([k]) => k));

// Suivi de l'élève dans l'ordre des leçons (sans une fiche donnée, pour la modifier)
const suiviOrdonne = (eid, sauf) => (DB.suivi || []).filter((x) => x.eleveId === eid && x.id !== sauf)
  .sort((a, b) => (a.date + (a.creeLe || '')).localeCompare(b.date + (b.creeLe || '')));
function trameEtat(eid, sauf) {
  const etat = {};
  for (const x of suiviOrdonne(eid, sauf)) Object.assign(etat, x.trame || {});
  return etat;
}
// Épreuve sur laquelle l'élève travaille : plateau tant qu'il ne l'a pas (ni n'en est à la circulation)
function baseEnCours(eid) {
  const l = eleveSeances(eid);
  return l.some((s) => s.type === 'exam_plateau' && statutDe(s, eid) === 'admis') || l.some((s) => s.type === 'exam_circulation' && !s.annule) ? 'circulation' : 'plateau';
}
// Vitesse de progression dans le livret : points gagnés par heure de leçon de cette épreuve.
// Mesurée depuis la 1re fois où le livret a été noté (ce qui était déjà acquis avant ne fausse pas le calcul) ;
// avec une seule leçon notée, on prend tout ce qu'il a fait depuis le début.
function vitesseTrame(eid, base, faitesTotal) {
  const ks = new Set(itemsTrame(base));
  const notes = suiviOrdonne(eid).filter((x) => Object.keys(x.trame || {}).some((k) => ks.has(k)));
  const somme = (etat) => [...ks].reduce((t, k) => t + (etat[k] || 0), 0);
  const maintenant = somme(trameEtat(eid));
  if (notes.length >= 2) {
    const depart = notes[0].date, apres1 = {};
    for (const x of suiviOrdonne(eid)) { if (x.date > depart) break; Object.assign(apres1, x.trame || {}); }
    const auj = todayISO();
    let h = 0;
    for (const s of eleveSeances(eid)) {
      if (s.annule || isExam(s.type) || baseDe(s.type) !== base || s.date <= depart || s.date >= auj) continue;
      const p = s.eleves.find((q) => q.eleveId === eid);
      if (p && !['absent', 'excuse', 'prevu'].includes(p.statut)) h += durP(s, p);
    }
    if (h >= 1 && maintenant > somme(apres1)) return (maintenant - somme(apres1)) / h;
  }
  return faitesTotal >= 1 ? maintenant / faitesTotal : 0;
}
// Avancement d'une épreuve : points / maximum (3 par point), et si tout est assimilé
function avancementTrame(eid, base, etat = trameEtat(eid)) {
  const ks = itemsTrame(base);
  const pts = ks.reduce((t, k) => t + (etat[k] || 0), 0);
  return { pts, max: ks.length * 3, pct: Math.round((pts / (ks.length * 3)) * 100), acquis: ks.every((k) => etat[k] === 3), note: ks.some((k) => etat[k] != null) };
}

// Points de la trame dans la fiche de suivi (un appui = niveau suivant)
function trameChoix(base, etatBase, choix = {}) {
  return TRAME.filter((C) => C.base === base).map((C) => `<div class="tr-comp"><div class="tr-ct"><b>${C.c}</b> ${esc(C.titre)}</div>
    <div class="tr-chips">${C.items.map(([k, t]) => { const b = etatBase[k] || 0, n = choix[k] ?? b;
      return `<button type="button" class="tr-chip n${n} ${n !== b ? 'chg' : ''}" data-action="trCycle" data-k="${k}" data-n="${n}" data-b="${b}" title="${NIVEAUX_TRAME[n]} · appuyez pour changer"><i></i>${esc(t)}</button>`; }).join('')}</div></div>`).join('');
}
const choixTrameDe = (box) => Object.fromEntries($$('.tr-chip', box).map((b) => [b.dataset.k, Number(b.dataset.n)]));
const changementsTrame = (box) => Object.fromEntries($$('.tr-chip', box).filter((b) => b.dataset.n !== b.dataset.b).map((b) => [b.dataset.k, Number(b.dataset.n)]));

// Historique : ce qui a bougé à cette leçon
function trameHistorique(x) {
  const l = Object.entries(x.trame || {}).filter(([k]) => ITEM_TRAME[k]);
  return l.length ? `<div class="suivi-tags">${l.map(([k, n]) => `<span class="badge tr-b n${n}">${esc(ITEM_TRAME[k].t)} → ${NIVEAUX_TRAME[n]}</span>`).join('')}</div>` : '';
}

// Fiche élève, onglet Suivi : où il en est dans le livret
function trameEleve(eid) {
  const etat = trameEtat(eid);
  return `<div class="card tr-fiche"><div class="tr-fiche-t">📘 Livret d'apprentissage <span class="muted small">· d'après le suivi des leçons</span></div>
    ${TRAME.map((C) => { const ks = C.items.map(([k]) => k); const pts = ks.reduce((t, k) => t + (etat[k] || 0), 0), pct = Math.round((pts / (ks.length * 3)) * 100);
      return `<details class="tr-ligne"><summary><b>${C.c}</b><span>${esc(C.titre)}</span><span class="tr-barre"><i style="width:${pct}%"></i></span><b class="tr-pct">${pct} %</b></summary>
        <div class="tr-chips lu">${C.items.map(([k, t]) => `<span class="tr-chip n${etat[k] || 0}" title="${NIVEAUX_TRAME[etat[k] || 0]}"><i></i>${esc(t)}</span>`).join('')}</div></details>`; }).join('')}
    <div class="tr-leg">${NIVEAUX_TRAME.map((l, n) => `<span class="tr-chip n${n}"><i></i>${l}</span>`).join('')}</div></div>`;
}

const TRAME_ACTIONS = {
  trCycle(d, el) { const n = (Number(el.dataset.n) + 1) % 4; el.dataset.n = n; el.className = `tr-chip n${n} ${n !== Number(el.dataset.b) ? 'chg' : ''}`; el.title = NIVEAUX_TRAME[n] + ' · appuyez pour changer'; },
};
