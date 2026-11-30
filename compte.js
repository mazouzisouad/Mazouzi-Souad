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
  const lecons = [];
  for (const s of seances) {
    const p = s.eleves.find((x) => x.eleveId === eid);
    if (isExam(s.type)) {
      if (!['admis', 'ajourne', 'absent'].includes(p.statut)) continue;
      const l = ligneSeance(s, eid);
      if (l.pu > 0) res.examens += l.pu;
      continue;
    }
    // leçon passée encore « prévue » (présence pas notée) : elle compte comme faite
    const aNoter = p.statut === 'prevu' && s.date < auj && s.id !== ajout?.id;
    if (aNoter) res.aNoter = (res.aNoter || 0) + durP(s, p);
    const fait = STATUTS_FAITS.includes(p.statut) || aNoter;
    // évaluation de départ : hors forfait, prix fixe
    if (modeDe(s, eid) === 'evaluation') { if (fait) { res.evaluations += DB.settings.tarifEvaluation ?? 50; } continue; }
    const prevu = p.statut === 'prevu' && (s.date >= auj || s.id === ajout?.id);
    if (!fait && !prevu) continue;
    const h = durP(s, p);
    if (fait) res.heuresFaites += h; else res.heuresPrevues += h;
    const dans = Math.min(resteForfait, h); resteForfait -= dans;
    const enPlus = h - dans;
    const tarif = DB.settings.tarifHeure[baseDe(s.type)] || 0;
    if (enPlus > 0 && fait) { res.heuresSup += enPlus; res.montantHeuresSup += enPlus * tarif; }
    lecons.push({ h, fait, valeur: dans * (tauxF || tarif) + enPlus * tarif });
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
    res.heuresPossibles = enForfait + (resteArgent > 0 ? resteArgent / (DB.settings.tarifHeure.plateau || 45) : 0);
  }
  // 4) total à régler à terme : le forfait + les heures en plus déjà faites + les frais
  res.total = round2((f ? Number(f.prix) || 0 : res.valeurPosee) + res.montantHeuresSup + res.examens + res.autres);
  if (!f) res.total = round2(lecons.filter((l) => l.fait).reduce((t, l) => t + l.valeur, 0) + res.examens + res.autres);
  res.reste = round2(res.total - res.paye);
  res.resteForfait = f ? round2(Math.max(0, Number(f.prix) - Math.max(0, res.paye - res.examens - res.autres))) : 0;
  return res;
}

// Ce que l'élève doit encore, poste par poste (les paiements couvrent d'abord l'évaluation, puis les examens, les frais, puis les heures)
function postesAEncaisser(eid) {
  const c = compteEleve(eid);
  let paye = c.paye;
  const prendre = (m) => { const couvert = Math.min(paye, m); paye -= couvert; return round2(m - couvert); };
  const evaluation = prendre(c.evaluations);
  const examens = prendre(round2(c.examens - c.evaluations));
  const autres = prendre(c.autres);
  const faites = round2(Math.max(0, c.nonPayeFait - c.fraisNonPayes));
  const prevues = c.nonPayePrevu;
  const postes = [
    { k: 'evaluation', lib: '🧭 Évaluation de départ', m: evaluation },
    { k: 'examens', lib: "🎓 Frais d'examen", m: examens },
    { k: 'autres', lib: '🧾 Frais (dossier, code…)', m: autres },
    { k: 'faites', lib: '🏍️ Heures déjà faites, non payées', m: faites },
    { k: 'prevues', lib: '📅 Heures déjà posées, à venir', m: prevues },
  ];
  if (c.forfait) {
    const reste = round2(Math.max(0, c.reste - postes.reduce((t, p) => t + p.m, 0)));
    postes.push({ k: 'forfait', lib: `📦 Reste du forfait (heures pas encore posées)`, m: reste });
  }
  return postes.filter((p) => p.m > 0.005);
}

/* ---------- Affichage dans la fiche (onglet Compte) ---------- */
function blocCompte(eid) {
  const c = compteEleve(eid);
  const f = c.forfait;
  const tarifs = DB.settings.tarifHeure;
  const etat = c.nonPayeFait > 0 ? 'en-retard' : c.montantNonPaye > 0 ? 'du' : 'ok';
  // barre : heures payées / posées
  const ref = Math.max(c.inclus || 0, c.heuresPosees, c.heuresPayees + c.heuresPossibles, 1);
  const pct = (h) => Math.max(0, Math.min(100, (h / ref) * 100));
  const ligne = (lib, m, cls = '') => `<div class="cpt-l ${cls}"><span>${lib}</span><strong>${eur(m)}</strong></div>`;
  return `
  <div class="cpt ${etat}">
    <div class="cpt-tete">
      ${f ? `<div><div class="cpt-titre">📦 ${esc(f.libelle || 'Forfait')} · ${eur(f.prix)}</div>
            <div class="small muted">${f.heures ? `${fmtH(heuresDuForfait(f))} de conduite incluses · soit ${eur(c.tauxForfait)} l'heure · ` : ''}paiement libre, en plusieurs fois</div></div>`
          : `<div><div class="cpt-titre">⚠️ Aucun forfait choisi</div><div class="small muted">Les heures sont comptées au tarif horaire (${eur(tarifs.plateau)} plateau, ${eur(tarifs.circulation)} circulation).</div></div>`}
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">
        <button class="btn ${f ? '' : 'primary'}" data-action="choisirForfait" data-id="${eid}">${forfaitBase(byId('eleves', eid)) ? '✏️ Modifier le forfait' : '📦 Choisir un forfait'}</button>
        <button class="btn" data-action="ajouterHeures" data-id="${eid}" title="Un forfait en plus, ou des heures à l'unité">➕ Ajouter des heures</button>
      </div>
    </div>

    <div class="cpt-heures">
      <div class="cpt-barre" title="Heures payées / posées">
        <span class="payee" style="width:${pct(Math.min(c.heuresPayees, c.heuresPosees))}%"></span>
        <span class="nonpayee" style="width:${pct(c.heuresNonPayees)}%"></span>
        <span class="credit" style="width:${pct(c.heuresPossibles)}%"></span>
      </div>
      <div class="cpt-legende small">
        <span><i class="payee"></i>Payées et posées : <strong>${fmtH(Math.min(c.heuresPayees, c.heuresPosees))}</strong></span>
        ${c.heuresNonPayees > 0.01 ? `<span><i class="nonpayee"></i>Posées non payées : <strong>${fmtH(c.heuresNonPayees)}</strong></span>` : ''}
        ${c.heuresPossibles > 0.01 ? `<span><i class="credit"></i>Payées, encore à poser : <strong>${fmtH(c.heuresPossibles)}</strong></span>` : ''}
        ${f && c.inclus ? `<span class="muted">Forfait : ${fmtH(c.heuresPosees)} posées sur ${fmtH(c.inclus)} (${fmtH(c.heuresFaites)} faites)</span>` : `<span class="muted">${fmtH(c.heuresFaites)} faites · ${fmtH(c.heuresPrevues)} à venir</span>`}
      </div>
    </div>

    ${c.montantNonPaye > 0.005
      ? `<div class="alert ${c.nonPayeFait > 0 ? 'bad' : 'warn'}" style="margin:10px 0 0">⚠️ ${c.heuresNonPayees > 0.01 ? `<strong>${fmtH(c.heuresNonPayees)}</strong> posée${c.heuresNonPayees > 1 ? 's' : ''} pas encore payée${c.heuresNonPayees > 1 ? 's' : ''}${c.fraisNonPayes ? ' + ' : ''}` : ''}${c.fraisNonPayes ? `${c.evaluations ? 'évaluation / ' : ''}frais non payés` : ''} : <strong>${eur(c.montantNonPaye)}</strong> à encaisser${c.nonPayeFait > 0 ? ` (dont ${eur(c.nonPayeFait)} pour ce qui est déjà fait)` : ' avant ces leçons'}.</div>`
      : c.heuresPosees > 0 || c.paye > 0 ? `<div class="alert ok-msg" style="margin:10px 0 0">✅ Toutes les heures posées sont payées${c.heuresPossibles > 0.01 ? ` · il peut encore poser <strong>${fmtH(c.heuresPossibles)}</strong> avec ce qu'il a réglé` : ''}.</div>` : ''}

    <div class="cpt-recap">
      ${f ? (f.ajouts ? (f.base ? ligne('📦 ' + esc(f.base.libelle || 'Forfait'), Number(f.base.prix) || 0) : '') + f.ajouts.map((a) => `<div class="cpt-l"><span>➕ ${esc(a.libelle)}${a.date ? ` <span class="muted small">· ${fmtDate(a.date)}</span>` : ''} <button class="btn small ghost" data-action="retirerAjout" data-id="${eid}" data-a="${esc(a.id)}" title="Retirer">🗑️</button></span><strong>${eur(Number(a.prix) || 0)}</strong></div>`).join('')
        : ligne(esc(f.libelle || 'Forfait'), Number(f.prix) || 0)) : ligne(`Leçons faites (${fmtH(c.heuresFaites)})`, round2(c.total - c.examens - c.autres))}
      ${f && c.montantHeuresSup ? ligne(`Heures en plus du forfait (${fmtH(c.heuresSup)})`, c.montantHeuresSup) : ''}
      ${c.evaluations ? ligne('Évaluation de départ', c.evaluations) : ''}
      ${c.examens - c.evaluations > 0.005 ? ligne('Examens (accompagnement / repassage)', round2(c.examens - c.evaluations)) : ''}
      ${c.autres ? ligne('Autres (ajoutés sur les factures)', c.autres) : ''}
      ${ligne('Déjà payé', c.paye, 'paye')}
      ${f ? ligne('Reste à payer sur le forfait', c.resteForfait, c.resteForfait > 0.005 ? 'reste' : 'solde') : ''}
      ${ligne(c.reste >= 0 ? 'Reste à payer au total' : 'Trop-perçu (à reporter ou rembourser)', Math.abs(c.reste), c.reste > 0.005 ? 'total reste' : 'solde')}
    </div>
    <div class="row" style="margin-top:12px">
      <button class="btn primary" data-action="encaisserCompte" data-id="${eid}" data-montant="${c.montantNonPaye > 0.005 ? c.montantNonPaye : ''}">💶 Encaisser un règlement${c.montantNonPaye > 0.005 ? ` (${eur(c.montantNonPaye)} dû à ce jour)` : ''}</button>
    </div>
  </div>`;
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
        <div class="field full aj-forfait" hidden><span>Forfait</span><select id="aj-forfait">${forfaits.map((p) => `<option value="${p.id}" data-lib="${esc(p.libelle)}" data-prix="${prixPour(p, e.agenceId)}" data-h="${heuresLib(p)}">${esc(p.libelle)} — ${eur(prixPour(p, e.agenceId))}</option>`).join('') || '<option value="">Aucun forfait dans Paramètres</option>'}</select></div>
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
            ${forfaits.map((p) => `<option value="${p.id}" data-lib="${esc(p.libelle)}" data-prix="${prixPour(p, e.agenceId)}" data-h="${heuresLib(p) || ''}" ${f.prestationId === p.id ? 'selected' : ''}>${esc(p.libelle)} — ${eur(prixPour(p, e.agenceId))}${heuresLib(p) && !/\d\s*h\b/i.test(p.libelle) ? ` · ${fmtH(heuresLib(p))}` : ''}</option>`).join('')}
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

const COMPTE_ACTIONS = {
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
    save(); closeModal(); render(); toast('📦 Forfait enregistré');
  },
  retirerForfait(d) {
    if (!confirm("Retirer le forfait de cet élève ? Les heures seront comptées au tarif horaire.")) return;
    delete byId('eleves', d.id).forfait; save(); closeModal(); render();
  },
  encaisserCompte(d) { openPaiement({ eleveId: d.id, mode: 'CB', montant: Number(d.montant) > 0 ? round2(d.montant) : '' }, true); },
};
