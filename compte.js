/* =====================================================================
   COMPTE DE L'ÉLÈVE — forfait, paiements libres, heures payées
   • L'élève prend un forfait (ex. « Forfait 20h A2 », 950 € pour 20 h, soit
     47,50 € l'heure) et le paie quand il veut, du montant qu'il veut.
   • Ce qu'il a payé lui donne droit à des heures : on lui pose des leçons à
     hauteur de son règlement. L'appli montre les heures payées, les heures
     posées, celles qui ne sont pas encore payées et ce qu'il reste à régler
     sur le forfait. Au-delà des heures du forfait : tarif horaire.
   • Sans forfait : chaque heure est au tarif horaire.
   • Examens (accompagnement / repassage) et lignes ajoutées à la main sur une
     facture s'ajoutent ; les paiements les couvrent en premier.
   ===================================================================== */
'use strict';

const STATUTS_FAITS = ['present', 'absent', 'valide', 'nonvalide']; // heures dues (l'absence non excusée est due)

// Forfait de l'élève + ce qu'on lui a ajouté (un 2e forfait, des heures à l'unité) : e.ajouts = [{ libelle, heures, prix, date }]
const forfaitBase = (e) => (e && e.forfait && (Number(e.forfait.prix) > 0 || Number(e.forfait.heures) > 0) ? e.forfait : null);
const ajoutsDe = (e) => (e && Array.isArray(e.ajouts) ? e.ajouts.filter((a) => Number(a.prix) > 0 || Number(a.heures) > 0) : []);
function forfaitDe(e) {
  const base = forfaitBase(e), ajouts = ajoutsDe(e);
  if (!ajouts.length) return base;
  const parts = (base ? [base] : []).concat(ajouts);
  return {
    libelle: (base ? base.libelle || 'Forfait' : 'Heures achetées') + ajouts.map((a) => ` + ${a.libelle}`).join(''),
    prix: round2(parts.reduce((t, x) => t + (Number(x.prix) || 0), 0)),
    heures: parts.reduce((t, x) => t + (Number(x.heures) || 0), 0),
    prestationId: base ? base.prestationId : '', date: base ? base.date : ajouts[0].date, base, ajouts,
  };
}
const heuresDuForfait = (p) => Number(p.heures) || 0;
// Prix d'une prestation / d'un forfait pour une auto-école (chaque auto-école peut avoir son prix)
const prixPour = (p, agenceId) => {
  const v = p && p.prixAgences && agenceId ? p.prixAgences[agenceId] : null;
  return v != null && v !== '' && !isNaN(Number(v)) ? Number(v) : Number(p && p.prix) || 0;
};
// « 790,00 € » ou « 690,00 € à 790,00 € selon l'auto-école »
function prixAffiche(p) {
  const prix = [...new Set(DB.agences.map((a) => prixPour(p, a.id)))].sort((a, b) => a - b);
  return prix.length > 1 ? `${eur(prix[0])} à ${eur(prix[prix.length - 1])} selon l'auto-école` : eur(prix[0] ?? (Number(p.prix) || 0));
}
const prixHeureForfait = (f) => (f && heuresDuForfait(f) > 0 ? Number(f.prix) / heuresDuForfait(f) : null);

// ajout : une leçon en cours de création / modification, à compter à la place de sa version enregistrée
function compteEleve(eid, ajout) {
  const e = byId('eleves', eid);
  const f = forfaitDe(e);
  const auj = todayISO();
  const tauxF = prixHeureForfait(f);
  const res = {
    forfait: f, inclus: f ? heuresDuForfait(f) : 0, tauxForfait: tauxF,
    heuresFaites: 0, heuresPrevues: 0, heuresPosees: 0, heuresSup: 0, montantHeuresSup: 0,
    valeurPosee: 0, examens: 0, evaluations: 0, autres: 0, paye: 0,
    heuresPayees: 0, heuresNonPayees: 0, montantNonPaye: 0, nonPayeFait: 0, nonPayePrevu: 0,
    heuresPossibles: 0, total: 0, reste: 0, resteForfait: 0,
  };
  let seances = eleveSeances(eid);
  if (ajout) {
    seances = seances.filter((s) => s.id !== ajout.id);
    if (ajout.eleves.some((p) => p.eleveId === eid)) seances = [...seances, ajout].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
  }
  // 1) leçons posées (faites + à venir), dans l'ordre : d'abord les heures du forfait, puis au tarif horaire
  let resteForfait = res.inclus;
  res.heuresOffertes = heuresOffertesDe(eid);
  let resteOffert = res.heuresOffertes;
  const lecons = [];
  for (const s of seances) {
    const p = s.eleves.find((x) => x.eleveId === eid);
    if (isExam(s.type)) {
      // repassage (après un échec, non examinable, absent) : facturé dès qu'il est remis sur une date
      const repassagePose = p.statut === 'prevu' && !s.annule && numeroPassage(eid, s) > 1 && !repassageDejaAjoute(e, s);
      if (!repassagePose && !['admis', 'ajourne', 'nonexam', 'absent'].includes(p.statut)) continue;
      // repassage déjà compté à la main (Encaisser › Repassage, ou « il nous doit ») : pas deux fois
      if (numeroPassage(eid, s) > 1 && repassageDejaAjoute(e, s)) continue;
      const l = ligneSeance(s, eid);
      if (l.pu > 0) res.examens += l.pu;
      continue;
    }
    // leçon passée encore « prévue » (présence pas notée) : elle compte comme faite
    const aNoter = p.statut === 'prevu' && s.date < auj && s.id !== ajout?.id;
    if (aNoter) res.aNoter = (res.aNoter || 0) + durP(s, p);
    const fait = STATUTS_FAITS.includes(p.statut) || aNoter;
    // évaluation de départ : hors forfait, prix fixe
    if (modeDe(s, eid) === 'evaluation') { if (fait) { res.evaluations += prixEvaluation(eid); } continue; }
    if (modeDe(s, eid) === 'offerte') continue; // leçon offerte : ni payée, ni prise sur le forfait
    const prevu = p.statut === 'prevu' && (s.date >= auj || s.id === ajout?.id);
    if (!fait && !prevu) continue;
    const h = durP(s, p);
    if (fait) res.heuresFaites += h; else res.heuresPrevues += h;
    const dans = Math.min(resteForfait, h); resteForfait -= dans;
    const offert = Math.min(resteOffert, h - dans); resteOffert -= offert; // heures offertes (parrainage)
    const enPlus = h - dans - offert;
    const tarif = DB.settings.tarifHeure[baseDe(s.type)] || 0;
    // heures au-delà du forfait : comptées dès qu'elles sont posées (le total et « à encaisser » restent d'accord)
    if (enPlus > 0) { res.heuresSup += enPlus; res.montantHeuresSup += enPlus * tarif; }
    lecons.push({ h, fait, prepa: modeDe(s, eid) === 'prepa', valeur: dans * (tauxF || tarif) + enPlus * tarif });
  }
  res.heuresPosees = res.heuresFaites + res.heuresPrevues;
  res.valeurPosee = round2(lecons.reduce((t, l) => t + l.valeur, 0));
  res.montantHeuresSup = round2(res.montantHeuresSup);
  // 2) lignes ajoutées à la main sur les factures (frais de dossier, code…), sauf le forfait lui-même
  const libForfait = f ? norm(f.libelle) : null;
  for (const fa of DB.factures.filter((x) => x.eleveId === eid)) {
    for (const l of fa.lignes || []) {
      if (l.seanceId || (libForfait && norm(l.libelle) === libForfait)) continue;
      res.autres += round2(Number(l.qte || 0) * Number(l.pu || 0));
    }
  }
  // frais ajoutés à la main en encaissant (repassage, prépa examen, dossier…)
  for (const x of (e && e.fraisManuels) || []) res.autres += round2(Number(x.montant) || 0);
  res.examens = round2(res.examens + res.evaluations); res.evaluations = round2(res.evaluations); res.autres = round2(res.autres);
  // 3) paiements : d'abord les frais (examens, autres), puis les heures dans l'ordre
  res.paye = round2(DB.paiements.filter((x) => x.eleveId === eid).reduce((t, x) => t + Number(x.montant || 0), 0));
  let dispo = Math.max(0, res.paye - res.examens - res.autres);
  for (const l of lecons) {
    const couvert = Math.min(dispo, l.valeur); dispo -= couvert;
    const part = l.valeur > 0 ? couvert / l.valeur : 1;
    res.heuresPayees += l.h * part;
    const manque = l.valeur - couvert;
    if (manque > 0.005) {
      res.heuresNonPayees += l.h * (1 - part); res.montantNonPaye += manque;
      if (l.fait) res.nonPayeFait += manque; else res.nonPayePrevu += manque;
      // heures de prépa examen posées, pas encore payées (ligne à part dans Encaisser)
      if (l.prepa) { res.prepaNonPaye = round2((res.prepaNonPaye || 0) + manque); res.prepaHeures = (res.prepaHeures || 0) + l.h * (1 - part); if (l.fait) res.prepaFait = round2((res.prepaFait || 0) + manque); }
    }
  }
  // frais déjà faits (évaluation, examens, autres) pas encore couverts par les paiements
  const fraisNonPayes = Math.max(0, res.examens + res.autres - res.paye);
  res.fraisNonPayes = round2(fraisNonPayes);
  res.montantNonPaye += fraisNonPayes; res.nonPayeFait += fraisNonPayes;
  res.montantNonPaye = round2(res.montantNonPaye); res.nonPayeFait = round2(res.nonPayeFait); res.nonPayePrevu = round2(res.nonPayePrevu);
  // ce qu'il a payé en plus permet de poser encore des heures
  if (dispo > 0.005) {
    const hForfaitDispo = Math.max(0, resteForfait);
    const enForfait = tauxF ? Math.min(hForfaitDispo, dispo / tauxF) : 0;
    const resteArgent = dispo - enForfait * (tauxF || 0);
    // heures en plus : au tarif circulation si le plateau est déjà obtenu
    const plateauOk = seances.some((s) => s.type === 'exam_plateau' && s.eleves.some((q) => q.eleveId === eid && q.statut === 'admis'));
    const tarifSuite = (plateauOk ? DB.settings.tarifHeure.circulation : DB.settings.tarifHeure.plateau) || 45;
    res.heuresPossibles = enForfait + (resteArgent > 0 ? resteArgent / tarifSuite : 0);
  }
  // 4) total à régler à terme : le forfait + les heures en plus déjà faites + les frais
  res.total = round2((f ? Number(f.prix) || 0 : res.valeurPosee) + res.montantHeuresSup + res.examens + res.autres);
  if (!f) res.total = round2(lecons.filter((l) => l.fait).reduce((t, l) => t + l.valeur, 0) + res.examens + res.autres);
  res.reste = round2(res.total - res.paye);
  res.resteForfait = f ? round2(Math.max(0, Number(f.prix) - Math.max(0, res.paye - res.examens - res.autres))) : 0;
  return res;
}

// Ce que l'élève doit encore, poste par poste (les paiements couvrent d'abord l'évaluation, puis les examens, les frais, puis les heures)
// Ce qu'il doit encore sur les frais ajoutés à la main (« il nous doit un repassage »).
// Les paiements couvrent les frais les plus anciens d'abord : ce qui reste dû, ce sont les plus récents.
function fraisDus(eid, resteAutres) {
  const e = byId('eleves', eid);
  const liste = ((e && e.fraisManuels) || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let r = resteAutres; const out = [];
  for (let i = liste.length - 1; i >= 0 && r > 0.005; i--) {
    const m = Math.min(r, Number(liste[i].montant) || 0); r = round2(r - m);
    if (m > 0.005) out.unshift({ x: liste[i], reste: round2(m) });
  }
  return { dus: out, autre: round2(r) };
}
// Panneau de gauche du planning (élève sélectionné) : heures du forfait posées / reste à poser, comme AGX.
// Orange à 2 h ou moins, rouge quand tout est posé ou dépassé.
function cadreForfait(eid) {
  if (estMoniteur()) return '';
  const c = compteEleve(eid);
  const cadeau = c.heuresOffertes ? ` · 🎁 ${fmtH(c.heuresOffertes)} offerte${c.heuresOffertes > 1 ? 's' : ''}` : '';
  if (!c.forfait || !(c.inclus > 0)) return `<div class="pa-forfait sans" data-action="plFiche" data-id="${eid}"><b>${fmtH(c.heuresPosees)}</b> posées · <span>sans forfait${cadeau}</span></div>`;
  const reste = c.inclus + (c.heuresOffertes || 0) - c.heuresPosees;
  const cls = reste <= 0.01 ? 'fini' : reste <= 2.01 ? 'bientot' : '';
  return `<div class="pa-forfait ${cls}" data-action="plFiche" data-id="${eid}" title="${esc(c.forfait.libelle || 'Forfait')} : ${fmtH(c.inclus)} · ${fmtH(c.heuresFaites)} faites + ${fmtH(c.heuresPrevues)} prévues">
    <div class="paf-l"><span>Forfait</span><b>${fmtH(c.inclus)}${c.heuresOffertes ? ` <small title="Heures offertes">+${fmtH(c.heuresOffertes)}🎁</small>` : ''}</b></div>
    <div class="paf-l"><span>Posées</span><b>${fmtH(c.heuresPosees)}</b></div>
    <div class="paf-l paf-r"><span>${reste > 0.01 ? 'À poser' : c.heuresSup > 0.01 ? 'En plus' : 'Reste'}</span><b>${reste > 0.01 ? fmtH(reste) : c.heuresSup > 0.01 ? '+' + fmtH(c.heuresSup) : '0h'}</b></div>
    ${cls ? `<div class="paf-alerte">${cls === 'fini' ? (c.heuresSup > 0.01 ? '⚠️ Forfait dépassé : proposez des heures' : '⚠️ Forfait terminé : proposez des heures') : `⚠️ Plus que ${fmtH(reste)} dans son forfait`}</div>` : ''}
  </div>`;
}
function postesAEncaisser(eid) {
  const c = compteEleve(eid);
  let paye = c.paye;
  const prendre = (m) => { const couvert = Math.min(paye, m); paye -= couvert; return round2(m - couvert); };
  const evaluation = prendre(c.evaluations);
  const examens = prendre(round2(c.examens - c.evaluations));
  const autres = prendre(c.autres);
  const prepaFait = c.prepaFait || 0, prepa = c.prepaNonPaye || 0;
  const faites = round2(Math.max(0, c.nonPayeFait - c.fraisNonPayes - prepaFait));
  const prevues = round2(Math.max(0, c.nonPayePrevu - (prepa - prepaFait)));
  const postes = [
    { k: 'evaluation', lib: '🧭 Évaluation de départ', m: evaluation },
    { k: 'examens', lib: "🎓 Frais d'examen", m: examens },
    ...fraisDus(eid, autres).dus.map((d) => ({ k: 'fm_' + d.x.id, lib: `💸 ${d.x.libelle}${d.x.du ? ` (dû depuis le ${fmtDate(d.x.date)})` : ''}`, m: d.reste })),
    { k: 'autres', lib: '🧾 Frais (dossier, code…)', m: fraisDus(eid, autres).autre },
    { k: 'prepa', lib: `🎯 Heures de prépa examen posées (${fmtH(c.prepaHeures || 0)})`, m: prepa },
    { k: 'faites', lib: '🏍️ Heures déjà faites, non payées', m: faites },
    { k: 'prevues', lib: '📅 Heures déjà posées, à venir', m: prevues },
  ];
  if (c.forfait) {
    const reste = round2(Math.max(0, c.reste - postes.reduce((t, p) => t + p.m, 0)));
    postes.push({ k: 'forfait', lib: `📦 Reste du forfait (heures pas encore posées)`, m: reste });
  }
  return postes.filter((p) => p.m > 0.005);
}

/* ---------- Affichage dans la fiche (onglet Compte) : simple et visuel ---------- */
// Une seule barre : payé / fait pas payé / posé à venir / reste du forfait pas encore posé
function barreCompte(c) {
  const fait = Math.max(0, c.nonPayeFait), prevu = Math.max(0, c.nonPayePrevu);
  const forfaitLibre = c.forfait ? Math.max(0, round2(c.reste - c.montantNonPaye)) : 0;
  const tout = Math.max(0.01, c.paye + fait + prevu + forfaitLibre);
  const w = (v) => `${(v / tout) * 100}%`;
  const titre = c.montantNonPaye > 0.005
    ? `<b class="cb-du">⚠️ ${eur(c.montantNonPaye)} à encaisser</b>${fait > 0.005 ? `<span class="muted">dont ${eur(fait)} déjà fait</span>` : '<span class="muted">pour les leçons à venir</span>'}`
    : c.reste < -0.005 ? `<b class="cb-ok">✅ À jour</b><span class="muted">trop-perçu ${eur(-c.reste)}</span>`
    : `<b class="cb-ok">✅ À jour</b><span class="muted">${c.heuresPossibles > 0.01 ? `encore ${fmtH(c.heuresPossibles)} payées à poser` : 'tout ce qui est posé est payé'}</span>`;
  const leg = (cls, lib, m) => (m > 0.005 ? `<span><i class="${cls}"></i>${lib} <b>${eur(m)}</b></span>` : '');
  return `<div class="cb">
    <div class="cb-tete">${titre}</div>
    <div class="cb-barre">${c.paye > 0.005 ? `<i class="paye" style="width:${w(c.paye)}"></i>` : ''}${fait > 0.005 ? `<i class="fait" style="width:${w(fait)}"></i>` : ''}${prevu > 0.005 ? `<i class="prevu" style="width:${w(prevu)}"></i>` : ''}${forfaitLibre > 0.005 ? `<i class="libre" style="width:${w(forfaitLibre)}"></i>` : ''}</div>
    <div class="cb-leg">${leg('paye', 'Payé', c.paye)}${leg('fait', 'Fait, pas payé', fait)}${leg('prevu', 'Posé, à venir', prevu)}${leg('libre', 'Reste du forfait, pas encore posé', forfaitLibre)}${c.paye < 0.005 && fait < 0.005 && prevu < 0.005 && forfaitLibre < 0.005 ? '<span class="muted">Rien de posé ni de payé pour l\'instant</span>' : ''}</div>
  </div>`;
}
function blocCompte(eid) {
  const c = compteEleve(eid);
  const f = c.forfait;
  const e = byId('eleves', eid);
  const etat = c.nonPayeFait > 0 ? 'en-retard' : c.montantNonPaye > 0 ? 'du' : 'ok';
  const statut = c.montantNonPaye > 0.005
    ? `<div class="cl-statut ${etat}"><span>⚠️</span><div><b>${eur(c.montantNonPaye)} à encaisser</b><small>${c.nonPayeFait > 0 ? `dont ${eur(c.nonPayeFait)} déjà fait` : 'pour les leçons à venir'}</small></div></div>`
    : `<div class="cl-statut ok"><span>✅</span><div><b>À jour</b><small>${c.heuresPossibles > 0.01 ? `encore ${fmtH(c.heuresPossibles)} payées à poser` : 'tout ce qui est posé est payé'}</small></div></div>`;
  // jauge d'heures : un petit carré par heure
  const inclus = Math.round(c.inclus || 0);
  const posees = c.heuresPosees, payeesPosees = Math.min(c.heuresPayees, posees);
  const n = Math.max(inclus, Math.ceil(posees), Math.ceil(payeesPosees + c.heuresPossibles), 1);
  const cases = Array.from({ length: Math.min(n, 60) }, (_, k) => {
    const cls = k < Math.round(payeesPosees) ? 'payee' : k < Math.round(posees) ? 'nonpayee' : k < Math.round(payeesPosees + c.heuresPossibles) ? 'credit' : k < inclus ? 'libre' : 'hors';
    return `${inclus && k === inclus ? '<span class="cl-sep" title="Fin du forfait"></span>' : ''}<i class="${cls}"></i>`;
  }).join('');
  const chip = (ico, lib, m, extra = '') => `<span class="cl-chip"><span>${ico}</span>${lib}<b>${eur(m)}</b>${extra}</span>`;
  const base = f && f.ajouts ? f.base : f;
  return `
  <div class="cl ${etat}">
    ${barreCompte(c)}

    <div class="cl-heures">
      <div class="cl-h-tete"><b>${fmtH(posees)}</b> posées${inclus ? (c.heuresSup > 0.01 ? ` · forfait <b>${fmtH(c.inclus)}</b> + <b>${fmtH(c.heuresSup)}</b> à l'unité` : ` sur <b>${fmtH(c.inclus)}</b>`) : ''} <span class="muted">· ${fmtH(c.heuresFaites)} faites</span></div>
      <div class="cl-cases">${cases}</div>
      <div class="cl-legende"><span><i class="payee"></i>payées</span>${c.heuresNonPayees > 0.01 ? `<span><i class="nonpayee"></i>pas payées (${fmtH(c.heuresNonPayees)})</span>` : ''}${c.heuresPossibles > 0.01 ? `<span><i class="credit"></i>payées, à poser (${fmtH(c.heuresPossibles)})</span>` : ''}${cases.includes('"libre"') ? '<span><i class="libre"></i>restant au forfait</span>' : ''}${cases.includes('"hors"') ? '<span><i class="hors"></i>au-delà du forfait</span>' : ''}</div>
    </div>

    ${!forfaitBase(e) ? `<button type="button" class="cl-sans-forfait" data-action="choisirForfait" data-id="${eid}">📦 <b>Aucun forfait</b> : ses heures sont comptées à l'heure. <u>Choisir son forfait</u> (ex. Forfait A2 20h)</button>` : ''}
    <div class="cl-chips">
      ${base ? chip('📦', esc(base.libelle || 'Forfait') + (base.promo ? ` <span class="cl-promo" title="Au lieu de ${eur(base.promo.avant)}">🏷️ ${esc(base.promo.nom)}</span>` : ''), Number(base.prix) || 0) : chip('🏍️', `Leçons à l'heure (${fmtH(c.heuresFaites)})`, round2(c.total - c.examens - c.autres))}
      ${f && f.ajouts ? f.ajouts.map((a) => chip('➕', esc(a.libelle), Number(a.prix) || 0, `<button class="cl-x" data-action="retirerAjout" data-id="${eid}" data-a="${esc(a.id)}" title="Retirer">✕</button>`)).join('') : ''}
      ${f && c.montantHeuresSup ? chip('⏱', `${fmtH(c.heuresSup)} à l'unité`, c.montantHeuresSup) : ''}
      ${c.evaluations ? chip('🧭', 'Évaluation', c.evaluations) : ''}
      ${c.examens - c.evaluations > 0.005 ? chip('🎓', 'Examens', round2(c.examens - c.evaluations)) : ''}
      ${c.autres ? chip('🧾', 'Frais', c.autres) : ''}
    </div>
    ${(() => {
      const fd = fraisDus(eid, postesAEncaisser(eid).filter((p) => p.k === 'autres' || p.k.startsWith('fm_')).reduce((t, p) => t + p.m, 0)).dus;
      return fd.length ? `<div class="cl-dus"><b>💸 Il nous doit :</b> ${fd.map((d) => `<span class="cl-du">${esc(d.x.libelle)} <b>${eur(d.reste)}</b>${d.x.du ? ` <span class="muted small">depuis le ${fmtDate(d.x.date)}</span>` : ''}${d.x.du && Math.abs(d.reste - d.x.montant) < 0.01 ? `<button class="cl-x" data-action="retirerFraisDu" data-id="${eid}" data-f="${esc(d.x.id)}" title="Retirer">✕</button>` : ''}</span>`).join('')}</div>` : '';
    })()}

    <div class="cl-actions">
      <button class="btn primary" data-action="encaisserCompte" data-id="${eid}" data-montant="${c.montantNonPaye > 0.005 ? c.montantNonPaye : ''}">💶 Encaisser</button>
      <button class="btn" data-action="ajouterHeures" data-id="${eid}">➕ Ajouter des heures</button>
      <button class="btn ${forfaitBase(e) ? '' : 'cl-forfait-manque'}" data-action="choisirForfait" data-id="${eid}">${forfaitBase(e) ? '✏️ Forfait' : '📦 Choisir son forfait'}</button>
    </div>
    ${blocEcheancier(eid)}
  </div>`;
}

// Paiements de l'élève : de petites cartes, le plus récent en haut
function paiementsCartes(list) {
  return `<div class="cl-paiements">${list.map((p) => `<button class="cl-pay" data-action="editPaiement" data-id="${p.id}">
    <span class="cl-pay-d">${fmtDate(p.date)}</span><span class="cl-pay-m">${p.mode ? modeAvecIcone(p.mode) : ''}</span>
    <span class="cl-pay-pour">${esc(p.pour || p.reference || '')}</span><b>${eur(p.montant)}</b></button>`).join('')}</div>`;
}

// Avertissement dans la fenêtre d'une leçon : élèves dont les heures posées dépassent ce qu'ils ont payé
function alertesPaiementSeance(draft) {
  if (isExam(draft.type) || !draft.date) return [];
  const out = [];
  for (const p of draft.eleves) {
    if (p.statut === 'excuse') continue;
    const c = compteEleve(p.eleveId, draft);
    if (c.montantNonPaye > 0.005) out.push(`${eleveNom(byId('eleves', p.eleveId))} : ${fmtH(c.heuresNonPayees)} posée${c.heuresNonPayees > 1 ? 's' : ''} non payée${c.heuresNonPayees > 1 ? 's' : ''} avec cette leçon (${eur(c.montantNonPaye)} à encaisser)${c.forfait ? '' : ' · aucun forfait'}.`);
  }
  return out;
}

/* ---------- Ajouter un forfait en plus, ou des heures à l'unité ---------- */
function openAjoutHeures(eid) {
  const e = byId('eleves', eid);
  const heuresLib = (p) => heuresDuForfait(p) || Number((String(p.libelle).match(/(\d+(?:[.,]\d+)?)\s*h\b/i) || [])[1]?.replace(',', '.') || 0);
  const forfaits = DB.prestations.filter((p) => heuresLib(p) > 0);
  const tarif = DB.settings.tarifHeure.plateau || 45;
  openModal({
    title: `➕ Ajouter des heures — ${esc(eleveNom(e))}`,
    body: `
      <div class="seg" style="margin-bottom:10px"><button type="button" class="on" data-action="ajoutGenre" data-g="unite">⏱ Heures à l'unité</button><button type="button" data-action="ajoutGenre" data-g="forfait">📦 Un forfait en plus</button></div>
      <form id="ajout-form" class="form-grid" onsubmit="return false">
        <div class="field full aj-forfait" hidden><span>Forfait</span><select id="aj-forfait">${forfaits.map((p) => `<option value="${p.id}" data-lib="${esc(p.libelle)}" data-prix="${prixAvecPromo(p, e.agenceId).prix}" data-h="${heuresLib(p)}">${esc(p.libelle)} — ${esc(libPrixPromo(p, e.agenceId))}</option>`).join('') || '<option value="">Aucun forfait dans Paramètres</option>'}</select></div>
        <label class="field aj-unite"><span>Nombre d'heures</span><input id="aj-h" type="number" step="0.5" min="0.5" value="2"></label>
        <label class="field aj-unite"><span>Prix de l'heure (€)</span><input id="aj-pu" type="number" step="0.01" min="0" value="${tarif}"></label>
        <label class="field"><span>Total (€)</span><input id="aj-prix" type="number" step="0.01" min="0" value="${round2(2 * tarif)}"></label>
        <label class="field"><span>Le</span><input id="aj-date" type="date" value="${todayISO()}"></label>
      </form>
      <p class="muted small" style="margin-bottom:0">Ces heures s'ajoutent à son forfait : elles comptent dans ce qu'il doit, et il peut les poser dès qu'il les a réglées.</p>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" data-action="enregistrerAjout" data-id="${eid}">Ajouter</button>`,
    onMount: (m) => {
      const calc = () => { if (AJOUT_GENRE.g === 'unite') $('#aj-prix').value = round2((Number($('#aj-h').value) || 0) * (Number($('#aj-pu').value) || 0)); };
      $('#aj-h', m).addEventListener('input', calc); $('#aj-pu', m).addEventListener('input', calc);
      $('#aj-forfait', m).addEventListener('change', () => { const o = $('#aj-forfait').selectedOptions[0]; if (o && o.value) $('#aj-prix').value = o.dataset.prix; });
    },
  });
  AJOUT_GENRE.g = 'unite';
}
const AJOUT_GENRE = { g: 'unite' };

/* ---------- Choisir / modifier le forfait ---------- */
function openForfait(eid) {
  const e = byId('eleves', eid);
  const f = e.forfait || {};
  // forfaits et formations (ex. passerelle A2 → A) : tout ce qui a des heures, ou dont le nom le dit
  const heuresLib = (p) => heuresDuForfait(p) || Number((String(p.libelle).match(/(\d+(?:[.,]\d+)?)\s*h\b/i) || [])[1]?.replace(',', '.') || 0);
  const forfaits = DB.prestations.filter((p) => heuresLib(p) > 0 || /forfait|formation|passerelle|pack/i.test(p.libelle));
  openModal({
    title: `📦 Forfait de ${esc(e.prenom)} ${esc(e.nom.toUpperCase())}`,
    body: `
      <form id="forfait-form" class="form-grid" onsubmit="return false">
        <label class="field full"><span>Forfait choisi</span>
          <select id="ff-choix" data-on-change="forfaitChoix">
            <option value="">— Personnalisé —</option>
            ${forfaits.map((p) => `<option value="${p.id}" data-lib="${esc(p.libelle)}" data-prix="${prixAvecPromo(p, e.agenceId).prix}" data-h="${heuresLib(p) || ''}" ${f.prestationId === p.id ? 'selected' : ''}>${esc(p.libelle)} — ${esc(libPrixPromo(p, e.agenceId))}${heuresLib(p) && !/\d\s*h\b/i.test(p.libelle) ? ` · ${fmtH(heuresLib(p))}` : ''}</option>`).join('')}
          </select></label>
        <label class="field full"><span>Libellé</span><input name="libelle" id="ff-lib" value="${esc(f.libelle || '')}" required placeholder="ex : Forfait 20h A2"></label>
        <label class="field"><span>Prix total (€)</span><input name="prix" id="ff-prix" type="number" step="0.01" min="0" value="${esc(f.prix ?? '')}" required></label>
        <label class="field"><span>Heures de conduite incluses</span><input name="heures" id="ff-h" type="number" step="0.5" min="0" value="${esc(f.heures ?? '')}" placeholder="ex : 20"></label>
        <label class="field"><span>Pris le</span><input name="date" type="date" value="${esc(f.date || todayISO())}"></label>
      </form>
      <p class="muted small">L'élève règle quand il veut, du montant qu'il veut. Chaque règlement lui donne droit à des heures (prix du forfait ÷ heures incluses) : posez-lui des leçons à hauteur de ce qu'il a payé. Au-delà des heures du forfait, les heures sont au tarif horaire.</p>`,
    foot: `${e.forfait ? '<div class="left"><button class="btn danger" data-action="retirerForfait" data-id="' + eid + '">Retirer le forfait</button></div>' : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" data-action="enregistrerForfait" data-id="${eid}">Enregistrer</button>`,
  });
}

// « Il nous doit… » : un frais à payer plus tard (repassage…), à cocher au moment d'encaisser
// Prestation « Préparation examen plateau / circulation » (Paramètres → Prestations)
const prestationPrepa = (base) => DB.prestations.find((x) => /pr[ée]pa/i.test(x.libelle) && (base === 'plateau' ? /plateau/i : /circ/i).test(x.libelle));
// « Repassage examen … » déjà ajouté à la main (Encaisser ou « Il nous doit ») depuis le dernier passage raté : pas deux fois
function repassageDejaAjoute(e, s) {
  const base = baseDe(s.type);
  const dernier = DB.seances.filter((x) => x.type === s.type && x.id !== s.id && (x.date + x.debut) < (s.date + s.debut) && x.eleves.some((q) => q.eleveId === e?.id && ['ajourne', 'nonexam', 'absent'].includes(q.statut)))
    .map((x) => x.date).sort().pop() || '';
  return ((e && e.fraisManuels) || []).some((x) => new RegExp('repassage examen ' + base, 'i').test(x.libelle || '') && (x.date || '') >= dernier);
}
function choixFraisDu() {
  const fr = DB.settings.fraisRepassage || {}; const tx = DB.settings.tarifExamen || {};
  return [
    { lib: 'Repassage examen plateau', m: fr.exam_plateau || 0, ico: '🔁' },
    { lib: 'Repassage examen circulation', m: fr.exam_circulation || 0, ico: '🔁' },
    { lib: 'Examen plateau', m: tx.exam_plateau || 0, ico: '🎓' },
    { lib: 'Examen circulation', m: tx.exam_circulation || 0, ico: '🎓' },
    { lib: 'Évaluation de départ', m: DB.settings.tarifEvaluation ?? 50, ico: '🧭' },
  ];
}
function ajouterFraisDu(eid, libelle, montant, date) {
  const e = byId('eleves', eid); if (!e || !(montant > 0)) return false;
  e.fraisManuels = (e.fraisManuels || []).concat({ id: uid(), libelle, montant: round2(montant), date: date || todayISO(), du: true });
  return true;
}
function openFraisDu(eid) {
  const e = byId('eleves', eid);
  openModal({
    title: `💸 ${esc(eleveNom(e))} nous doit…`,
    body: `<div class="fd-choix">${choixFraisDu().map((x, i) => `<button type="button" class="tag-btn ${i === 0 ? 'on' : ''}" data-action="fraisDuChoix" data-lib="${esc(x.lib)}" data-m="${x.m}">${x.ico} ${esc(x.lib)}</button>`).join('')}<button type="button" class="tag-btn" data-action="fraisDuChoix" data-lib="" data-m="">✏️ Autre</button></div>
      <form id="fd-form" class="form-grid" onsubmit="return false">
        <label class="field full"><span>Quoi</span><input name="lib" value="${esc(choixFraisDu()[0].lib)}" required></label>
        <label class="field"><span>Montant (€)</span><input name="m" type="number" step="0.01" min="0.01" value="${choixFraisDu()[0].m || ''}" required></label>
        <label class="field"><span>Date</span><input name="date" type="date" value="${todayISO()}"></label>
      </form>
      <p class="muted small">Ce n'est pas encaissé : ça s'ajoute à ce qu'il doit. Quand il paiera, cochez-le dans 💶 Encaisser.</p>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" data-action="enregistrerFraisDu" data-id="${eid}">Ajouter</button>`,
  });
}
const COMPTE_ACTIONS = {
  fraisDu(d) { openFraisDu(d.id); },
  fraisDuChoix(d, el) {
    $$('.fd-choix .tag-btn').forEach((b) => b.classList.toggle('on', b === el));
    const f = $('#fd-form'); f.elements.lib.value = d.lib || ''; f.elements.m.value = d.m || '';
    (d.lib ? f.elements.m : f.elements.lib).focus();
  },
  enregistrerFraisDu(d) {
    const f = $('#fd-form'); if (!f.reportValidity()) return;
    if (!ajouterFraisDu(d.id, f.elements.lib.value.trim(), Number(f.elements.m.value), f.elements.date.value)) return toast('Montant ?', true);
    save(); closeModal(); render(); toast('💸 Ajouté à ce qu\'il doit');
  },
  retirerFraisDu(d) {
    const e = byId('eleves', d.id); if (!e) return;
    const x = (e.fraisManuels || []).find((y) => y.id === d.f); if (!x) return;
    if (!confirm(`Retirer « ${x.libelle} » (${eur(x.montant)}) de ce qu'il doit ?`)) return;
    e.fraisManuels = e.fraisManuels.filter((y) => y.id !== d.f); save(); render();
  },
  ajouterHeures(d) { openAjoutHeures(d.id); },
  ajoutGenre(d) {
    AJOUT_GENRE.g = d.g;
    $$('.modal .seg button').forEach((b) => b.classList.toggle('on', b.dataset.g === d.g));
    $$('#ajout-form .aj-unite').forEach((x) => { x.hidden = d.g !== 'unite'; });
    $$('#ajout-form .aj-forfait').forEach((x) => { x.hidden = d.g !== 'forfait'; });
    if (d.g === 'forfait') { const o = $('#aj-forfait').selectedOptions[0]; if (o && o.value) $('#aj-prix').value = o.dataset.prix; }
    else $('#aj-prix').value = round2((Number($('#aj-h').value) || 0) * (Number($('#aj-pu').value) || 0));
  },
  enregistrerAjout(d) {
    const e = byId('eleves', d.id); if (!e) return;
    let a;
    if (AJOUT_GENRE.g === 'forfait') {
      const o = $('#aj-forfait').selectedOptions[0];
      if (!o || !o.value) return toast('Ajoutez d\'abord ce forfait dans Paramètres → Prestations.', true);
      a = { id: uid(), prestationId: o.value, libelle: o.dataset.lib, heures: Number(o.dataset.h) || 0, prix: round2($('#aj-prix').value), date: $('#aj-date').value || todayISO() };
      const xp = byId('prestations', o.value) ? prixAvecPromo(byId('prestations', o.value), e.agenceId, a.date) : null;
      if (xp && xp.promo && Math.abs(xp.prix - a.prix) < 0.01) a.promo = promoInfo(xp);
    } else {
      const h = Number($('#aj-h').value) || 0;
      if (h <= 0) return toast("Indiquez le nombre d'heures.", true);
      a = { id: uid(), libelle: `${fmtH(h)} à l'unité`, heures: h, prix: round2($('#aj-prix').value), date: $('#aj-date').value || todayISO() };
    }
    e.ajouts = (e.ajouts || []).concat(a);
    save(); closeModal(); render(); toast(`➕ ${a.libelle} ajouté${a.libelle.endsWith('unité') ? 'es' : ''} (${eur(a.prix)})`);
  },
  retirerAjout(d) {
    const e = byId('eleves', d.id); if (!e) return;
    const a = (e.ajouts || []).find((x) => x.id === d.a); if (!a) return;
    if (!confirm(`Retirer « ${a.libelle} » (${eur(a.prix)}) ?`)) return;
    e.ajouts = e.ajouts.filter((x) => x.id !== d.a); save(); render();
  },
  choisirForfait(d) { openForfait(d.id); },
  forfaitChoix(d, el) {
    const o = el.selectedOptions[0]; if (!o || !o.value) return;
    $('#ff-lib').value = o.dataset.lib; $('#ff-prix').value = o.dataset.prix; $('#ff-h').value = o.dataset.h || '';
  },
  enregistrerForfait(d) {
    const form = $('#forfait-form'); if (!form.reportValidity()) return;
    const v = formData(form);
    const e = byId('eleves', d.id);
    e.forfait = { prestationId: $('#ff-choix').value || '', libelle: v.libelle.trim(), prix: round2(v.prix), heures: Number(v.heures) || 0, date: v.date || todayISO() };
    // promo : retenue si le prix choisi est bien celui de la promo
    const pf = e.forfait.prestationId && byId('prestations', e.forfait.prestationId);
    const xp = pf ? prixAvecPromo(pf, e.agenceId, e.forfait.date) : null;
    if (xp && xp.promo && Math.abs(xp.prix - e.forfait.prix) < 0.01) e.forfait.promo = promoInfo(xp);
    save(); closeModal(); render(); toast('📦 Forfait enregistré');
  },
  retirerForfait(d) {
    if (!confirm("Retirer le forfait de cet élève ? Les heures seront comptées au tarif horaire.")) return;
    delete byId('eleves', d.id).forfait; save(); closeModal(); render();
  },
  encaisserCompte(d) { openPaiement({ eleveId: d.id, mode: 'CB', montant: Number(d.montant) > 0 ? round2(d.montant) : '' }, true); },
};
