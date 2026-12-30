/* =====================================================================
   Go Moto — planning moto multi-agences
   Planning en grille (comme AGX) : cliquer sur un créneau pour placer
   une leçon plateau (max 5) ou circulation (max 3), fiches élèves
   rattachées à une agence, factures, paiements, carte de RDV en PDF.
   Données enregistrées localement dans le navigateur (localStorage).
   ===================================================================== */
'use strict';

const STORAGE_KEY = 'motoplanning_v1';
const APP_VERSION = '2026-12-30 · places comptées en même temps';

const TYPES = {
  plateau: { label: 'Plateau', short: 'Plateau' },
  circulation: { label: 'Circulation', short: 'Circu' },
  blanc_plateau: { label: 'Examen blanc plateau', short: '📝 Blanc plateau', blanc: true },
  blanc_circulation: { label: 'Examen blanc circulation', short: '📝 Blanc circu', blanc: true },
  exam_plateau: { label: 'Examen plateau', short: '🎓 Exam plateau', exam: true },
  exam_circulation: { label: 'Examen circulation', short: '🎓 Exam circu', exam: true },
};
const isExam = (type) => !!TYPES[type]?.exam;
const isBlanc = (type) => !!TYPES[type]?.blanc;
const baseDe = (type) => (String(type || '').includes('plateau') ? 'plateau' : 'circulation');
const categorie = (type) => (isExam(type) ? 'exam' : isBlanc(type) ? 'blanc' : 'lecon');
// Capacité d'une séance : pour un examen, le nombre de places réservées sur RdvPermis s'il est renseigné ;
// un examen blanc suit la même limite que la leçon (plateau 5, circulation 3)
// Examen : pas de limite d'élèves (une seule moto mobilisée) ; « places » = places réservées sur RdvPermis, pour info
const EXAM_ILLIMITE = 999;
const capDe = (s) => (isExam(s.type) ? EXAM_ILLIMITE : (DB.settings.capacite[s.type] ?? DB.settings.capacite[baseDe(s.type)]));
// Places à afficher sur le planning : pour un examen, seulement les places réservées sur RdvPermis (sinon ses élèves)
const placesAffichees = (s) => (isExam(s.type) ? (Number(s.places) > 0 ? Math.max(Number(s.places), s.eleves.length) : s.eleves.length) : capDe(s));
const dureeDe = (type) => DB.settings.dureeDefaut[type] || DB.settings.dureeDefaut[baseDe(type)] || 120;
const STATUTS_PRESENCE = { prevu: 'Prévu', present: 'Présent', absent: 'Absent (dû)', excuse: 'Excusé' };
const STATUTS_EXAMEN = { prevu: 'Prévu', admis: 'Admis ✅', ajourne: 'Ajourné ❌', nonexam: 'Non examinable ⛔', absent: 'Absent' };
const STATUTS_BLANC = { prevu: 'Prévu', valide: 'Validé ✅', nonvalide: 'Non validé ❌', absent: 'Absent (dû)', excuse: 'Excusé' };
const statutsPour = (type) => (isExam(type) ? STATUTS_EXAMEN : isBlanc(type) ? STATUTS_BLANC : STATUTS_PRESENCE);
const statutLabel = (type, st) => statutsPour(type)[st] || st;
// Dans une leçon plateau / circulation, chaque élève peut être en leçon normale,
// en 📝 examen blanc ou en 🎯 préparation à l'examen (« mode » de l'élève).
// Véhicule de l'élève pendant la leçon / l'examen : moto (par défaut) ou maxi scooter (en nombre limité)
const VEHICULES = { moto: '🏍️ Moto', scooter: '🛵 Maxi scooter' };
const vehiculeP = (p) => (p && p.vehicule === 'scooter' ? 'scooter' : 'moto');
const vehiculeDe = (s, eid) => vehiculeP(s && s.eleves.find((q) => q.eleveId === eid));
const nbScooters = () => Math.max(0, parseInt(DB.settings.nbScooters ?? 1, 10) || 0);
// le véhicule qu'il a pris la dernière fois (pour ne pas le rechoisir à chaque leçon)
function vehiculeHabituel(eid) {
  const el = byId('eleves', eid);
  if (el && VEHICULES[el.vehicule]) return el.vehicule; // choisi sur la fiche de l'élève
  let der = null;
  for (const x of DB.seances) for (const q of x.eleves) if (q.eleveId === eid && q.vehicule && (!der || x.date + x.debut > der.k)) der = { k: x.date + x.debut, v: q.vehicule };
  return der ? der.v : 'moto';
}
const MODES_ELEVE = { lecon: 'Leçon', blanc: '📝 Examen blanc', prepa: '🎯 Prépa', evaluation: '🧭 Évaluation', offerte: '🎁 Offerte' };
function modeDe(s, eleveId) {
  if (categorie(s.type) !== 'lecon') return isBlanc(s.type) ? 'blanc' : 'exam';
  const p = s.eleves.find((x) => x.eleveId === eleveId);
  return (p && p.mode) || 'lecon'; // sans choix : leçon normale
}
const modeP = (s, p) => (categorie(s.type) !== 'lecon' ? (isBlanc(s.type) ? 'blanc' : 'exam') : p.mode || 'lecon');
const statutsEleve = (s, p) => (categorie(s.type) === 'lecon' && p && p.mode === 'blanc' ? STATUTS_BLANC : statutsPour(s.type));
const statutLabelEleve = (s, p) => statutsEleve(s, p)[p.statut] || p.statut;
const STATUTS_ELEVE = { en_cours: 'En formation', inactif: 'Inactif', obtenu: 'Permis obtenu', abandon: 'Abandon' };
const FORMATIONS = ['A2', 'A', 'Passerelle A2 → A', 'Formation 125 cm³', 'Autre'];
const MODES_PAIEMENT = ['CB', 'Espèces', 'Chèque', 'Virement', 'CPF', 'Autre'];
const ICONE_MODE = { CB: '💳', 'Espèces': '💶', 'Chèque': '✍️', Virement: '🏦', CPF: '🎓' };
const modeAvecIcone = (m) => `${ICONE_MODE[m] || '…'} ${esc(m || '')}`;
const COULEURS_AGENCE = ['#f97316', '#16a34a', '#db2777', '#0891b2', '#ca8a04', '#7c3aed'];
const DUREES = [60, 90, 120, 150, 180, 240];

// Grille du planning
let ROW_H = 24; // hauteur (px) d'un créneau de 30 min (un peu plus en vue semaine à plusieurs moniteurs)

/* ---------------------------------------------------------------------
   Utilitaires
   --------------------------------------------------------------------- */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const eur = (n) => round2(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const eurPdf = (n) => round2(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, ' ') + ' EUR';
const pad = (n) => String(n).padStart(2, '0');

function toISODate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function todayISO() { return toISODate(new Date()); }
function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISODate(d); }
function mondayOf(iso) { const d = parseISO(iso); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return toISODate(d); }
function fmtDate(iso) { return iso ? parseISO(iso).toLocaleDateString('fr-FR') : ''; }
function fmtDayHead(iso) { return parseISO(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); }
function fmtDayLong(iso) { return parseISO(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
function toMin(hhmm) { const [h, m] = (hhmm || '0:0').split(':').map(Number); return h * 60 + m; }
function fromMin(m) { return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; }
function durH(s) { return Math.max(0, (toMin(s.fin) - toMin(s.debut)) / 60); }
// Temps réel passé par un moniteur : les leçons qui se chevauchent ne comptent qu'une fois (jour par jour)
function heuresReelles(seances) {
  const parJour = new Map();
  for (const s of seances) { if (!parJour.has(s.date)) parJour.set(s.date, []); parJour.get(s.date).push([toMin(s.debut), toMin(s.fin)]); }
  let min = 0;
  for (const l of parJour.values()) {
    l.sort((a, b) => a[0] - b[0]);
    let [a, b] = l[0];
    for (const [x, y] of l.slice(1)) { if (x <= b) b = Math.max(b, y); else { min += b - a; [a, b] = [x, y]; } }
    min += Math.max(0, b - a);
  }
  return min / 60;
}
function fmtH(h) { const t = Math.round((Number(h) || 0) * 60); const hh = Math.floor(t / 60), mm = t - hh * 60; return mm ? `${hh}h${pad(mm)}` : `${hh}h`; } // arrondi à la minute (jamais « 1h60 »)
function overlaps(a, b) { return a.date === b.date && toMin(a.debut) < toMin(b.fin) && toMin(b.debut) < toMin(a.fin); }
/* Horaire propre à un élève dans une leçon (ex. évaluation d'1h pendant un plateau de 2h).
   p.dec = minutes après le début de la leçon, p.dur = durée en minutes (absent = toute la leçon). */
function horaireP(s, p) {
  const d0 = toMin(s.debut), d1 = toMin(s.fin);
  if (!p || p.dur == null || categorie(s.type) !== 'lecon') return { debut: s.debut, fin: s.fin, partiel: false };
  const a = Math.max(d0, Math.min(d1, d0 + (Number(p.dec) || 0)));
  const b = Math.min(d1, a + (Number(p.dur) || 0));
  if (b - a <= 0 || (a === d0 && b === d1)) return { debut: s.debut, fin: s.fin, partiel: false };
  return { debut: fromMin(a), fin: fromMin(b), partiel: true };
}
const durP = (s, p) => { const h = horaireP(s, p); return Math.max(0, (toMin(h.fin) - toMin(h.debut)) / 60); };
const horaireDe = (s, eleveId) => horaireP(s, s.eleves.find((x) => x.eleveId === eleveId));
const heureCourte = (t) => { const [h, m] = String(t).split(':'); return `${+h}h${m && m !== '00' ? m : ''}`; }; // 9h, 9h30

function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (bad ? ' bad' : '');
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 3000);
}

/* ---------------------------------------------------------------------
   Données
   --------------------------------------------------------------------- */
function defaultState() {
  return {
    version: 2,
    settings: {
      capacite: { circulation: 3, plateau: 5, exam_plateau: 8, exam_circulation: 3 },
      tarifHeure: { plateau: 45, circulation: 50 },
      tarifExamen: { exam_plateau: 0, exam_circulation: 0 }, // 1er accompagnement (0 = offert)
      tarifEvaluation: 50, // évaluation de départ (hors forfait)
      nbScooters: 1, // maxi scooters de l'auto-école : pas plus d'élèves dessus en même temps
      numerotationParAgence: true, // une suite de numéros de facture par auto-école (sociétés différentes)
      fraisRepassage: { exam_plateau: 100, exam_circulation: 150 },
      heuresPrepa: { min: 4, max: 6 },
      heuresMinExamen: { plateau: 10, circulation: 12 }, // en dessous : l'élève placé à l'examen passe en rouge
      rappel: JSON.parse(JSON.stringify(RAPPEL_DEFAUT)),
      sauvegarde: { actif: true, email: '', derniere: '' }, // sauvegarde automatique chaque semaine
      dureeDefaut: { plateau: 120, circulation: 120, blanc_plateau: 60, blanc_circulation: 60, exam_plateau: 180, exam_circulation: 180 },
      heureMin: '07:00',
      heureMax: '20:00',
      conditionsRdv: "Toute leçon non décommandée au moins 48 heures à l'avance sera due, sauf motif légitime justifié.",
      mentionsFacture: 'Paiement à réception. En cas de retard de paiement, indemnité forfaitaire pour frais de recouvrement : 40 €.',
    },
    entreprise: { nom: 'Mon auto-école', adresse: '', cp: '', ville: '', tel: '', email: '', siret: '', agrement: '', prefixe: 'F', compteur: 0, tva: 20 },
    agences: [{ id: uid(), nom: 'Agence 1', adresse: '', cp: '', ville: '', tel: '', couleur: COULEURS_AGENCE[0] }],
    moniteurs: [
      { id: uid(), prenom: 'Moniteur', nom: '1', tel: '', couleur: '#f97316' },
      { id: uid(), prenom: 'Moniteur', nom: '2', tel: '', couleur: '#0ea5e9' },
    ],
    prestations: [
      { id: uid(), libelle: "Frais d'inscription / dossier", prix: 80 },
      { id: uid(), libelle: 'Frais de repassage examen plateau', prix: 100 },
      { id: uid(), libelle: 'Frais de repassage examen circulation', prix: 150 },
      { id: uid(), libelle: 'Préparation examen plateau', prix: 50 },
      { id: uid(), libelle: 'Préparation examen circulation', prix: 50 },
      { id: uid(), libelle: 'Forfait 20h A2', prix: 950 },
      { id: uid(), libelle: 'Formation passerelle A2 → A (7h)', prix: 350 },
    ],
    modeles: modelesParDefaut(),
    contrats: [],
    suivi: [],
    motos: [],
    pleins: [],
    eleves: [],
    seances: [],
    factures: [],
    paiements: [],
  };
}

let DB = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return defaultState();
}
function migrate(db) {
  const def = defaultState();
  // v1 -> v2 : les « auto-écoles » deviennent des agences d'une même entreprise
  if (db.ecoles && !db.agences) {
    const e0 = db.ecoles[0] || {};
    db.entreprise = { nom: e0.nom || def.entreprise.nom, adresse: e0.adresse || '', cp: e0.cp || '', ville: e0.ville || '', tel: e0.tel || '', email: e0.email || '', siret: e0.siret || '', agrement: e0.agrement || '', prefixe: e0.prefixe || 'F', compteur: db.ecoles.reduce((m, e) => Math.max(m, Number(e.compteur) || 0), 0), tva: e0.tva ?? 20 };
    db.agences = db.ecoles.map((e, i) => ({ id: e.id, nom: e.nom, adresse: e.adresse || '', cp: e.cp || '', ville: e.ville || '', tel: e.tel || '', couleur: COULEURS_AGENCE[i % COULEURS_AGENCE.length] }));
    for (const el of db.eleves || []) { el.agenceId = el.ecoleId; delete el.ecoleId; }
    for (const f of db.factures || []) { f.agenceId = f.ecoleId; delete f.ecoleId; }
    delete db.ecoles;
  }
  db.version = 2;
  // anciens réglages : 1er accompagnement payant (90 / 120 €) → désormais offert, repassages payants
  if (db.settings && !db.settings.fraisRepassage && db.settings.tarifExamen
      && db.settings.tarifExamen.exam_plateau === 90 && db.settings.tarifExamen.exam_circulation === 120) {
    db.settings.tarifExamen = { exam_plateau: 0, exam_circulation: 0 };
  }
  db.settings = Object.assign({}, def.settings, db.settings || {});
  if (db.settings && !('debutComptes' in db.settings)) db.settings.debutComptes = '2026-12-01'; // les paiements sont suivis dans Go Moto depuis décembre
  for (const k of ['capacite', 'tarifHeure', 'tarifExamen', 'fraisRepassage', 'heuresPrepa', 'heuresMinExamen', 'dureeDefaut', 'rappel']) db.settings[k] = Object.assign({}, def.settings[k], db.settings[k] || {});
  db.settings.rappel.documents = Object.assign({}, def.settings.rappel.documents, db.settings.rappel.documents || {});
  // ni le livret d'apprentissage ni la convocation ne sont à apporter à l'examen
  for (const k of Object.keys(db.settings.rappel.documents)) db.settings.rappel.documents[k] = String(db.settings.rappel.documents[k] || '').split('\n').filter((l) => !/^\s*(livret d.apprentissage|convocation( à l.examen)?)\s*$/i.test(l)).join('\n');
  db.entreprise = Object.assign({}, def.entreprise, db.entreprise || {});
  // Préparation examen plateau / circulation : créées une seule fois (prix à mettre dans Paramètres → Prestations)
  if (!db.settings.prepaCreees && Array.isArray(db.prestations)) {
    for (const [lib, re] of [['Préparation examen plateau', /plateau/i], ['Préparation examen circulation', /circ/i]]) {
      if (!db.prestations.some((x) => /pr[ée]pa/i.test(x.libelle) && re.test(x.libelle))) db.prestations.push({ id: uid(), libelle: lib, prix: 50 });
    }
    db.settings.prepaCreees = true;
  }
  // Remise des prépas enlevées par erreur (version du 22/12) : retrouvées grâce aux encaissements où elles étaient cochées
  if (db.settings.prepaPasFrais && !db.settings.prepaRemises) {
    const avant = 1797944417000; // encaissements faits avant ce changement (ensuite, la prépa cochée ne créait plus de ligne)
    const re = /(Prépa examen|Préparation examen plateau|Préparation examen circulation) \(([\d\s\u202f\u00a0.,]+)\s*€\)/g;
    for (const pa of db.paiements || []) {
      const t = parseInt(String(pa.id || '').slice(0, 8), 36);
      if (!pa.pour || !(t > 0 && t < avant)) continue;
      const el = (db.eleves || []).find((x) => x.id === pa.eleveId); if (!el) continue;
      for (const m of String(pa.pour).matchAll(re)) {
        const montant = Number(m[2].replace(/[\s\u202f\u00a0.]/g, '').replace(',', '.')) || 0;
        if (!(montant > 0)) continue;
        el.fraisManuels = el.fraisManuels || [];
        if (el.fraisManuels.some((x) => x.libelle === m[1] && Number(x.montant) === montant && x.date === (pa.date || x.date) && x.paiementId === pa.id)) continue;
        el.fraisManuels.push({ id: uid(), libelle: m[1], montant, date: pa.date || todayISO(), paiementId: pa.id });
        window.PREPA_A_ENREGISTRER = true;
      }
    }
    db.settings.prepaRemises = true;
  }
  // même prix qu'une heure de conduite : 50 € (une seule fois, pour celles créées à 0 €)
  if (!db.settings.prepaPrix50 && Array.isArray(db.prestations)) {
    for (const x of db.prestations) if (/^pr[ée]paration examen (plateau|circulation)$/i.test(x.libelle) && !(Number(x.prix) > 0)) x.prix = 50;
    db.settings.prepaPrix50 = true;
  }
  for (const k of ['agences', 'moniteurs', 'prestations', 'eleves', 'seances', 'factures', 'paiements', 'contrats', 'suivi', 'motos', 'pleins']) db[k] = db[k] || [];
  // Forfaits : heures incluses lues dans le libellé (« Forfait 20h A2 » → 20 h), une seule fois
  if (db.settings && !db.settings.forfaitHeures1) {
    for (const p of db.prestations || []) {
      const m = /forfait/i.test(p.libelle || '') && String(p.libelle).match(/(\d+(?:[.,]\d+)?)\s*h\b/i);
      if (m && !p.heures) p.heures = Number(m[1].replace(',', '.'));
    }
    db.settings.forfaitHeures1 = true;
  }
  // Couleurs demandées pour les auto-écoles (appliquées une seule fois ; modifiables ensuite dans Paramètres)
  if (db.settings && !db.settings.couleursAuto1 && Array.isArray(db.agences)) {
    for (const a of db.agences) {
      const n = String(a.nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (/tremblay/.test(n)) a.couleursPdf = 'bleuRose';
      else if (/famil/.test(n)) a.couleursPdf = 'vertGris';
      else if (/smile/.test(n)) a.couleursPdf = 'jaune';
    }
    db.settings.couleursAuto1 = true;
  }
  // French Permis (Argenteuil) : documents en vert, tant qu'aucune couleur n'a été choisie
  for (const a of db.agences || []) if (!a.couleursPdf && /french|argenteuil/i.test(String(a.nom || ''))) a.couleursPdf = 'vert';
  // Style moderne par défaut pour tout le monde (une fois ; « classique » reste possible ensuite)
  if (db.settings && !db.settings.designAuto1) { db.settings.designPdf = 'moderne'; db.settings.designAuto1 = true; }
  if (!Array.isArray(db.modeles)) db.modeles = modelesParDefaut();
  else majModelesFournis(db.modeles);
  if (!db.agences.length) db.agences = def.agences;
  for (const e of db.eleves) if (!STATUTS_ELEVE[e.statut]) e.statut = 'en_cours';
  return db;
}
function save() {
  oublierIndexSeances();
  if (Cloud.deconnexion) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(DB)); }
  catch (e) { toast("Impossible d'enregistrer : " + e.message, true); }
  if (Cloud.actif) Cloud.push(DB).catch((e) => toast('Synchronisation impossible : ' + e.message, true));
}

const byId = (list, id) => DB[list].find((x) => x.id === id);
const triNom = (a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr');
function prefixeAuto(a) {
  const mots = String(a?.nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z]+/).filter((w) => w.length > 1 && !['MY', 'AUTO', 'ECOLE', 'PERMIS', 'DE', 'LA', 'LE', 'DU'].includes(w));
  return (mots[mots.length - 1] || 'F').slice(0, 3);
}
const prefixeFactureDe = (a) => (a && a.prefixeFacture) || prefixeAuto(a);
const eleveNom = (e) => (e ? `${e.prenom} ${e.nom}`.trim() : '—');
const eleveCourt = (e) => (e ? `${e.prenom} ${(e.nom || '').charAt(0).toUpperCase()}.` : '—');
const moniteurNom = (m) => (m ? `${m.prenom} ${m.nom}`.trim() : '—');
const agenceDe = (e) => (e ? byId('agences', e.agenceId) : null);
// Identité d'une auto-école (agence) : ses propres informations ; les infos communes ne servent
// qu'à compléter un champ resté vide (jamais le nom).
const CHAMPS_ECOLE = ['adresse', 'cp', 'ville', 'tel', 'email', 'siret', 'agrement', 'dateAgrement', 'exploitant', 'assureur', 'police', 'garantie', 'mediateur'];
function ecoleDe(a) {
  const ent = DB.entreprise;
  const ec = { nom: a?.nom || ent.nom };
  for (const k of CHAMPS_ECOLE) ec[k] = (a && a[k]) || ent[k] || '';
  ec.logo = (a && a.logo) || ent.logo || '';
  return ec;
}
const agenceBadge = (a) => (a ? `<span class="badge agence" style="--c:${esc(a.couleur)}">${a.logo ? `<img class="badge-logo" src="${a.logo}" alt="">` : ''}${esc(a.nom)}</span>` : '');
// Logo réduit (max 480 px) : PNG pour garder la transparence, JPEG si trop lourd
async function logoReduit(file) {
  let img = await chargerImageReduite(file, 480);
  if (img.length > 160000) img = await chargerImageReduite(new File([file], 'logo.jpg', { type: 'image/jpeg' }), 400);
  return img;
}

function factureTotaux(f) {
  const ttc = round2(f.lignes.reduce((s, l) => s + (Number(l.qte) || 0) * (Number(l.pu) || 0), 0));
  const taux = Number(f.tva) || 0;
  const ht = round2(ttc / (1 + taux / 100));
  return { ttc, ht, tva: round2(ttc - ht), taux };
}
function facturePaye(f) { return round2(DB.paiements.filter((p) => p.factureId === f.id).reduce((s, p) => s + Number(p.montant || 0), 0)); }
function factureStatut(f) {
  const { ttc } = factureTotaux(f);
  const p = facturePaye(f);
  if (p >= ttc - 0.005) return { key: 'ok', label: 'Payée' };
  if (p > 0) return { key: 'warn', label: 'Partielle' };
  return { key: 'bad', label: 'Impayée' };
}
function eleveFinances(eid) {
  const facture = round2(DB.factures.filter((f) => f.eleveId === eid).reduce((s, f) => s + factureTotaux(f).ttc, 0));
  const paye = round2(DB.paiements.filter((p) => p.eleveId === eid).reduce((s, p) => s + Number(p.montant || 0), 0));
  return { facture, paye, solde: round2(facture - paye) };
}
let INDEX_SEANCES = null;
const oublierIndexSeances = () => { INDEX_SEANCES = null; };
function eleveSeances(eid) {
  if (!INDEX_SEANCES || INDEX_SEANCES.db !== DB || INDEX_SEANCES.n !== DB.seances.length) {
    const m = new Map();
    const triees = [...DB.seances].sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
    for (const s of triees) for (const p of s.eleves) { if (!m.has(p.eleveId)) m.set(p.eleveId, []); const l = m.get(p.eleveId); if (l[l.length - 1] !== s) l.push(s); }
    INDEX_SEANCES = { db: DB, n: DB.seances.length, m };
    setTimeout(oublierIndexSeances, 0); // valable le temps d'un affichage : toute modification est vue ensuite
  }
  return (INDEX_SEANCES.m.get(eid) || []).slice();
}
function eleveHeures(eid) {
  const res = { plateau: 0, circulation: 0, aVenir: 0, aNoter: 0, evaluation: 0 };
  const now = todayISO();
  for (const s of eleveSeances(eid)) {
    const p = s.eleves.find((x) => x.eleveId === eid);
    const h = durP(s, p);
    // l'évaluation de départ n'est pas comprise dans le forfait : comptée à part
    if (!isExam(s.type) && modeDe(s, eid) === 'evaluation') { if (!['absent', 'excuse'].includes(p.statut)) res.evaluation += h; continue; }
    if (['present', 'valide', 'nonvalide'].includes(p.statut) && !isExam(s.type)) res[baseDe(s.type)] += h;
    else if (p.statut === 'prevu' && s.date >= now) res.aVenir += h;
    else if (p.statut === 'prevu' && !isExam(s.type)) { res[baseDe(s.type)] += h; res.aNoter += h; }
  }
  return res;
}
// Résumé des examens d'un élève (admis / prochain / ajourné)
function eleveExamens(eid) {
  const out = {};
  for (const t of ['exam_plateau', 'exam_circulation']) {
    const list = eleveSeances(eid).filter((s) => s.type === t);
    const st = (s) => s.eleves.find((p) => p.eleveId === eid).statut;
    const admis = list.find((s) => st(s) === 'admis');
    const prevu = list.find((s) => !s.annule && s.date >= todayISO() && st(s) === 'prevu');
    const nbAjourne = list.filter((s) => ['ajourne', 'nonexam', 'absent'].includes(st(s))).length;
    if (admis) out[t] = { cls: 'ok', txt: `Admis le ${fmtDate(admis.date)}` };
    else if (prevu) out[t] = { cls: 'warn', txt: `Le ${fmtDate(prevu.date)} à ${prevu.debut}` };
    else if (list.length && list[list.length - 1].annule && st(list[list.length - 1]) === 'prevu') {
      const an = list[list.length - 1];
      out[t] = { cls: 'warn', txt: `🚫 Examen du ${fmtDate(an.date)} annulé par la préfecture · à replacer${nbAjourne ? ` (${nbAjourne} échec${nbAjourne > 1 ? 's' : ''} avant)` : ''}` };
    } else if (nbAjourne) out[t] = { cls: 'bad', txt: `Repassage à programmer (${nbAjourne} échec${nbAjourne > 1 ? 's' : ''})` };
    else {
      const man = (byId('eleves', eid)?.listesExamen || []).filter((x) => 'exam_' + x.base === t).pop();
      out[t] = man ? { cls: man.liste === 'repassage' ? 'bad' : 'pret', manuel: true, txt: `${man.liste === 'repassage' ? '🔁 En attente de repassage' : '✅ Prêt pour l\'examen'}${man.rate ? ` (raté le ${fmtDate(man.rate)})` : ''} <button class="btn small ghost" data-action="retirerListeExamen" data-eleve="${eid}" data-x="${esc(man.id)}" title="Retirer">✕</button>` }
        : { cls: '', txt: '—' };
    }
  }
  return out;
}
// Élèves qui ont raté (ajourné ou absent) un examen et doivent le repasser.
// Pour chaque élève et chaque épreuve, on regarde le dernier examen avec un résultat.
// Dernier passage d'un élève à une épreuve (examen annulé par la préfecture compris).
// Annulé ou « non examinable » au 1er passage : il retourne dans « Prêts pour l'examen » ;
// s'il avait déjà échoué avant : « En attente de repassage ».
function dernierPassage(eid, base) {
  const t = 'exam_' + base;
  const ev = eleveSeances(eid).filter((s) => s.type === t && (s.annule || statutDe(s, eid) !== 'prevu'));
  if (!ev.length) return null;
  const d = ev[ev.length - 1];
  const raison = d.annule && statutDe(d, eid) === 'prevu' ? 'annule' : statutDe(d, eid);
  const echecsAvant = ev.slice(0, -1).filter((s) => !s.annule && ['ajourne', 'absent', 'nonexam'].includes(statutDe(s, eid))).length;
  const programme = eleveSeances(eid).find((s) => s.type === t && !s.annule && statutDe(s, eid) === 'prevu' && debutDe(s) > debutDe(d)) || null;
  return { dernier: d, raison, echecsAvant, programme, aReplacer: raison === 'annule' || raison === 'nonexam' };
}
function repassages() {
  const out = [];
  for (const e of DB.eleves) {
    if (e.statut === 'abandon') continue;
    for (const t of ['exam_plateau', 'exam_circulation']) {
      const list = eleveSeances(e.id).filter((s) => s.type === t);
      const st = (s) => s.eleves.find((p) => p.eleveId === e.id).statut;
      const x = dernierPassage(e.id, baseDe(t));
      if (!x || !['ajourne', 'nonexam', 'absent', 'annule'].includes(x.raison)) continue;
      if (x.aReplacer && !x.echecsAvant) continue; // 1er passage annulé / non examinable : « Prêts pour l'examen »
      const passes = list.filter((s) => !s.annule && st(s) !== 'prevu');
      const nbEchecs = passes.filter((s) => ['ajourne', 'nonexam', 'absent'].includes(st(s))).length;
      out.push({ eleve: e, type: t, dernier: x.dernier, resultat: x.raison, numPassage: passes.length + 1, nbEchecs, programme: x.programme });
    }
  }
  for (const r of ajoutsListe('repassage')) {
    if (out.some((x) => x.eleve.id === r.eleve.id && x.type === r.type)) continue;
    out.push({ eleve: r.eleve, type: r.type, dernier: null, manuel: r.manuel, resultat: '', numPassage: null, nbEchecs: 0, programme: r.programme });
  }
  const dateCle = (r) => (r.dernier ? r.dernier.date : r.manuel.le || '');
  return out.sort((a, b) => (!!a.programme - !!b.programme) || dateCle(a).localeCompare(dateCle(b)));
}
const ordinal = (n) => (n === 1 ? '1er' : `${n}e`);

/* ---------- Examen blanc → prêts pour l'examen → préparation ---------- */
const statutDe = (s, eleveId) => s.eleves.find((p) => p.eleveId === eleveId)?.statut;
const finDe = (s) => s.date + ' ' + s.fin;
const debutDe = (s) => s.date + ' ' + s.debut;

// Dernier examen blanc validé pour une épreuve, avant un moment donné
function blancValide(eleveId, base, avant = '9999') {
  const l = eleveSeances(eleveId).filter((s) => (s.type === 'blanc_' + base || (s.type === base && modeDe(s, eleveId) === 'blanc')) && statutDe(s, eleveId) === 'valide' && finDe(s) <= avant);
  return l[l.length - 1] || null;
}
// Heures de préparation planifiées entre l'examen blanc validé et l'examen
// Leçons « 🎯 prépa examen » de l'élève pour cette épreuve, entre son examen blanc validé et l'examen
function preparation(eleveId, exam) {
  const base = baseDe(exam.type);
  const blanc = blancValide(eleveId, base, debutDe(exam));
  // repassage : on recompte seulement depuis le dernier passage (raté, non examinable, absent)
  const dernier = eleveSeances(eleveId).filter((x) => x.type === exam.type && x.id !== exam.id && debutDe(x) < debutDe(exam)
    && ['ajourne', 'nonexam', 'absent', 'admis'].includes(statutDe(x, eleveId))).map(finDe).sort().pop() || '';
  const depuis = [blanc ? finDe(blanc) : '', dernier].sort().pop();
  const res = { faites: 0, prevues: 0, total: 0, toutes: 0 };
  for (const s of eleveSeances(eleveId)) {
    if (s.type !== base || debutDe(s) < depuis || debutDe(s) >= debutDe(exam)) continue;
    const st = statutDe(s, eleveId);
    if (!['present', 'prevu'].includes(st)) continue;
    const mode = modeDe(s, eleveId);
    if (mode === 'blanc' || mode === 'evaluation') continue;
    const h = durH(horaireDe(s, eleveId));
    res.toutes += h; // toutes les leçons (normales + prépa)
    if (mode !== 'prepa') continue;
    if (st === 'present') res.faites += h; else res.prevues += h;
  }
  res.total = res.faites + res.prevues;
  return res;
}
function prepBadge(p) {
  const { min, max } = DB.settings.heuresPrepa;
  const h = p.total;
  const cls = h < min ? 'bad' : h > max ? 'warn' : 'ok';
  const txt = h < min ? `il manque ${fmtH(min - h)}` : h > max ? `au-delà de ${max}h` : 'OK';
  const detail = p.prevues ? ` (${fmtH(p.faites)} faite${p.faites > 1 ? 's' : ''} + ${fmtH(p.prevues)} prévue${p.prevues > 1 ? 's' : ''})` : '';
  const autres = p.toutes - p.total;
  return `<span class="badge ${cls}" title="Leçons « 🎯 prépa examen » depuis l'examen blanc (${min} à ${max}h)">🎯 Prépa ${fmtH(h)}${detail} · ${txt}</span>`
    + ` <span class="badge" title="Toutes les leçons (normales + prépa) depuis l'examen blanc">Total ${fmtH(p.toutes)}${autres > 0 ? ` (dont ${fmtH(autres)} normales)` : ''}</span>`;
}
// Heures de leçon (plateau ou circulation) faites + prévues avant un examen, comparées au minimum réglé
function heuresAvantExamen(eleveId, exam) {
  const base = baseDe(exam.type);
  const lim = debutDe(exam);
  const r = { faites: 0, prevues: 0, total: 0, min: Number((DB.settings.heuresMinExamen || {})[base]) || 0, base };
  for (const s of eleveSeances(eleveId)) {
    if (isExam(s.type) || baseDe(s.type) !== base || debutDe(s) >= lim || s.annule) continue;
    const p = s.eleves.find((q) => q.eleveId === eleveId);
    if (!p || ['absent', 'excuse'].includes(p.statut)) continue;
    if (p.statut === 'prevu') r.prevues += durP(s, p); else r.faites += durP(s, p);
  }
  r.total = r.faites + r.prevues;
  r.manque = r.min > 0 && r.total + 1e-6 < r.min;
  return r;
}
function alerteHeures(eleveId, exam) {
  const r = heuresAvantExamen(eleveId, exam);
  if (!r.manque) return '';
  return `<span class="badge bad alerte-heures" title="${fmtH(r.faites)} faite(s)${r.prevues ? ` + ${fmtH(r.prevues)} prévue(s)` : ''} en ${r.base} avant l'examen — minimum ${r.min} h (Paramètres)">⚠️ ${fmtH(r.total)} de ${r.base} / ${r.min} h</span>`;
}
// Prochain examen d'un élève pour une épreuve (pour la fiche et le planning)
function prochainExamen(eleveId, base) {
  return eleveSeances(eleveId).find((s) => s.type === 'exam_' + base && !s.annule && s.date >= todayISO() && statutDe(s, eleveId) === 'prevu') || null;
}
// Élèves ajoutés à la main dans « En attente de repassage » / « Prêts pour l'examen »
// (ex. un repassage d'avant Go Moto, un élève prêt sans examen blanc noté dans l'appli).
// Ils sortent tout seuls de la liste quand l'élève est admis à cette épreuve.
function ajoutsListe(liste) {
  const out = [];
  for (const e of DB.eleves) {
    if (e.statut === 'abandon') continue;
    for (const x of e.listesExamen || []) {
      if (x.liste !== liste) continue;
      const exams = eleveSeances(e.id).filter((s) => s.type === 'exam_' + x.base);
      if (exams.some((s) => statutDe(s, e.id) === 'admis')) continue;
      const programme = exams.find((s) => !s.annule && s.date >= (x.le || '') && statutDe(s, e.id) === 'prevu') || null;
      out.push({ eleve: e, base: x.base, type: 'exam_' + x.base, manuel: x, programme });
    }
  }
  return out;
}
// Élèves qui ont validé leur examen blanc : à inscrire, ou déjà inscrits (avec leur préparation)
function pretsPourExamen() {
  const out = [];
  for (const e of DB.eleves.filter((x) => x.statut === 'en_cours')) {
    for (const base of ['plateau', 'circulation']) {
      const exams = eleveSeances(e.id).filter((s) => s.type === 'exam_' + base);
      if (exams.some((s) => statutDe(s, e.id) === 'admis')) continue;
      const blanc = blancValide(e.id, base);
      const x = dernierPassage(e.id, base);
      const replacer = x && x.aReplacer && !x.echecsAvant ? x : null; // 1er passage annulé / non examinable
      if (!blanc && !replacer) continue;
      // un échec à l'examen après ce blanc : il faut refaire un examen blanc (sauf annulé / non examinable au 1er passage)
      if (!replacer && x && x.aReplacer) continue; // déjà échoué avant, puis annulé / non examinable : « En attente de repassage »
      if (blanc && !replacer && exams.some((s) => !s.annule && debutDe(s) > finDe(blanc) && ['ajourne', 'nonexam', 'absent'].includes(statutDe(s, e.id)))) continue;
      const exam = replacer ? replacer.programme : exams.find((s) => !s.annule && debutDe(s) > finDe(blanc) && statutDe(s, e.id) === 'prevu') || null;
      out.push({ eleve: e, base, blanc, replacer, exam, prepa: exam ? preparation(e.id, exam) : null });
    }
  }
  for (const r of ajoutsListe('prets')) {
    if (out.some((x) => x.eleve.id === r.eleve.id && x.base === r.base)) continue;
    out.push({ eleve: r.eleve, base: r.base, blanc: null, manuel: r.manuel, exam: r.programme, prepa: r.programme ? preparation(r.eleve.id, r.programme) : null });
  }
  const dateCle = (r) => (r.replacer ? r.replacer.dernier.date : r.blanc ? r.blanc.date : r.manuel.le || '');
  return out.sort((a, b) => (!!a.exam - !!b.exam) || dateCle(a).localeCompare(dateCle(b)));
}

function viewPrets() {
  const q = UI.rechercheEleve.toLowerCase();
  const list = pretsPourExamen()
    .filter((r) => !r.exam) // déjà placé sur une date : il est dans « Examens à venir », plus ici
    .filter((r) => !UI.filtreAgence || r.eleve.agenceId === UI.filtreAgence)
    .filter((r) => !q || `${r.eleve.nom} ${r.eleve.prenom} ${r.eleve.prenom} ${r.eleve.nom}`.toLowerCase().includes(q));
  const { min, max } = DB.settings.heuresPrepa;
  const ajout = `<div class="row" style="margin-bottom:8px"><button class="btn" data-action="ajoutListeExamen" data-l="prets">+ Ajouter un élève à la main</button></div>`;
  if (!list.length) return ajout + `<div class="card empty">${pretsPourExamen().some((r) => r.exam) ? '✅ Tous les élèves prêts ont une date d\'examen (voir « Examens à venir »).' : 'Aucun élève n\'a encore validé d\'examen blanc.'}<br><span class="small">Placez un « 📝 Examen blanc » dans le planning, puis notez « Validé ✅ » quand l'élève ne fait aucune faute éliminatoire.</span></div>` + sectionBientotPrets();
  return `${ajout}<div class="table-wrap"><table>
    <thead><tr><th>Élève</th><th>Auto-école</th><th>Épreuve</th><th>Examen blanc</th><th>Examen</th><th>Préparation (${min} à ${max}h)</th></tr></thead>
    <tbody>${list.map((r) => {
      const e = r.eleve;
      return `<tr class="clickable" data-action="openFiche" data-id="${e.id}">
        <td><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</td>
        <td>${agenceBadge(agenceDe(e))}</td>
        <td><span class="badge exam_${r.base}">${r.base === 'plateau' ? 'Plateau' : 'Circulation'}</span></td>
        <td>${r.blanc ? `✅ validé le ${fmtDate(r.blanc.date)}` : r.replacer ? '<span class="muted small">—</span>' : manuelTag(r)}${r.replacer ? `<div><span class="badge ${r.replacer.raison === 'annule' ? 'warn' : 'bad'}">${r.replacer.raison === 'annule' ? '🚫 Examen annulé (préfecture)' : '⛔ Non examinable'} le ${fmtDate(r.replacer.dernier.date)}${r.exam ? '' : ' · à replacer'}</span></div>` : ''}</td>
        <td>${r.exam ? `<span class="badge ok">le ${fmtDate(r.exam.date)} à ${r.exam.debut}</span>`
          : `<button class="btn small primary" data-action="placerRepassage" data-eleve="${e.id}" data-type="exam_${r.base}">🎓 Inscrire à l'examen</button>`}</td>
        <td>${r.exam ? prepBadge(r.prepa) : `<span class="muted small">à planifier après l'inscription</span>`}</td>
      </tr>`;
    }).join('')}</tbody></table></div>
    <p class="muted small" style="margin-top:8px">Un élève apparaît ici dès que son examen blanc est noté « Validé ✅ ». La préparation compte les leçons plateau ou circulation (selon l'épreuve) planifiées entre l'examen blanc et l'examen.</p>${sectionBientotPrets()}`;
}

function nonFactures(eid) {
  const out = [];
  for (const s of eleveSeances(eid)) {
    const p = s.eleves.find((x) => x.eleveId === eid);
    if (!p.factureId && p.statut !== 'excuse') out.push({ seance: s, part: p });
  }
  return out;
}
function rdvAVenir(eleveId) {
  const now = todayISO();
  const h = new Date(); const hh = String(h.getHours()).padStart(2, '0') + ':' + String(h.getMinutes()).padStart(2, '0');
  return eleveSeances(eleveId).filter((s) => !s.annule && (s.date > now || (s.date === now && s.fin > hh)) && s.eleves.find((p) => p.eleveId === eleveId).statut === 'prevu');
}
// Carte de RDV comme AGX : on n'envoie que les RDV pas encore envoyés (un RDV déplacé redevient « nouveau »)
const cleRdv = (s) => s.date + ' ' + s.debut;
function rdvNouveaux(eleveId) {
  const e = byId('eleves', eleveId); const deja = (e && e.rdvEnvoyes) || {};
  return rdvAVenir(eleveId).filter((s) => deja[s.id] !== cleRdv(s));
}
function marquerRdvEnvoyes(eleveId, seances) {
  const e = byId('eleves', eleveId); if (!e) return;
  const auj = todayISO(); const deja = {};
  for (const [id, k] of Object.entries(e.rdvEnvoyes || {})) if (k.slice(0, 10) >= auj) deja[id] = k; // on oublie le passé
  for (const x of seances) deja[x.id] = cleRdv(x);
  e.rdvEnvoyes = deja; save();
}

/* ---------------------------------------------------------------------
   Navigation
   --------------------------------------------------------------------- */
const CLE_ELEVE_SEL = 'gomoto_eleve_sel';
function memoEleveSel() { try { if (UI.eleveSel) localStorage.setItem(CLE_ELEVE_SEL, UI.eleveSel); else localStorage.removeItem(CLE_ELEVE_SEL); } catch (e) { /* */ } }
const UI = {
  view: 'planning',
  mode: 'jour', // 'jour' : colonnes = moniteurs ; 'semaine' : colonnes = jours (1 moniteur)
  date: todayISO(),
  eleveSel: (() => { try { return localStorage.getItem(CLE_ELEVE_SEL) || null; } catch (e) { return null; } })(),
  moniteurSemaine: null,
  rechercheEleve: '',
  filtreAgence: '',
  voirAnciens: false,
  eleveOuvert: null,
  ongletFiche: 'lecons',
  ongletEleves: 'tous',
  ongletPaiements: 'factures',
  moisEnc: todayISO().slice(0, 7),
};

function go(view, opts = {}) {
  if (typeof fermerPopEleve === 'function') fermerPopEleve();
  if (!('retourPlanning' in opts)) UI.retourPlanning = false;
  UI.view = view;
  Object.assign(UI, opts);
  $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  render();
  window.scrollTo(0, 0);
}
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]');
  if (!b) return;
  // depuis le planning, avec un élève choisi à gauche : « Paiements » ouvre directement son compte
  if (b.dataset.view === 'paiements' && UI.view === 'planning' && !estMoniteur() && UI.eleveSel && byId('eleves', UI.eleveSel)) {
    return go('eleves', { eleveOuvert: UI.eleveSel, ongletFiche: 'compte', retourPlanning: true });
  }
  if (b.dataset.view === 'parametres') UI.paramSection = null; // l'onglet ramène toujours aux tuiles
  go(b.dataset.view, b.dataset.view === 'eleves' ? { eleveOuvert: null } : {});
});

function majMenu() {
  const n = repassages().filter((r) => !r.programme).length;
  $('#tabs [data-view=eleves]').innerHTML = `👤 Élèves${n ? ` <span class="count" title="En attente de repassage">${n}</span>` : ''}`;
}

function viewConnexion() {
  if (Cloud.user && !Cloud.ready) return `<div class="card empty">${Cloud.error ? `<div class="alert bad">${esc(Cloud.error)}</div><div class="row" style="justify-content:center"><button class="btn primary" data-action="cloudReparer">🔧 Réparer l'appli</button> <button class="btn" data-action="cloudLogout">Se déconnecter</button></div>` : '⏳ Chargement du planning en ligne…'}</div>`;
  if (Cloud.user && Cloud.empty) {
    return `<div class="card" style="max-width:560px;margin:30px auto">
      <h2>Mise en service du planning partagé</h2>
      <p>Le planning en ligne est vide. Voulez-vous y envoyer les données de cet appareil (élèves, planning, factures, paiements, paramètres) ?</p>
      <p class="muted small">À faire une seule fois, depuis l'appareil qui contient les bonnes données.</p>
      <div class="row"><button class="btn primary" data-action="cloudUpload">⬆️ Envoyer mes données en ligne</button>
      <button class="btn" data-action="cloudStartEmpty">Commencer avec un planning vide</button></div>
    </div>`;
  }
  return `<div class="card" style="max-width:380px;margin:40px auto">
    <h2>Connexion</h2>
    <p class="muted small">Planning partagé — connectez-vous avec l'e-mail et le mot de passe fournis par l'auto-école.</p>
    ${Cloud.error ? `<div class="alert bad">${esc(Cloud.error)}</div>` : ''}
    <form id="login-form" class="form-grid" style="grid-template-columns:1fr" onsubmit="return false">
      <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="field"><span>Mot de passe</span><input name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn primary" data-action="cloudLogin">Se connecter</button>
      <button class="btn ghost small" data-action="cloudReset">Mot de passe oublié ?</button>
      <button class="btn ghost small" data-action="cloudReparer" title="Si la connexion reste bloquée">🔧 Connexion bloquée ? Réparer l'appli</button>
    </form>
  </div>`;
}

const estMoniteur = () => Cloud.moniteur;

// Toute la journée (heure de début → heure de fin) visible d'un coup sur grand écran
// Nom d'un élève dans le planning : « Prénom N. », remplacé par le nom complet s'il y a la place
const nomCase = (e) => `<span class="nm" data-long="${esc(e ? `${e.prenom || ''} ${e.nom || ''}`.trim() : '')}">${esc(eleveCourt(e))}</span>`;
function nomsComplets() {
  for (const el of document.querySelectorAll('.agenda .nm[data-long]')) {
    const court = el.textContent, long = el.dataset.long;
    if (!long || long === court) continue;
    const boite = el.parentElement;
    const h = boite.getBoundingClientRect().height;
    el.textContent = long;
    if (boite.scrollWidth > boite.clientWidth + 1 || boite.getBoundingClientRect().height > h + 1) el.textContent = court;
  }
}
// Examen : le bloc garde sa vraie durée ; si tout ne rentre pas, on resserre (lieu et RdvPermis cachés, puis étiquettes, puis plus petit)
function ajusterExamens() {
  for (const b of document.querySelectorAll('.ag-bloc.exam_plateau, .ag-bloc.exam_circulation')) {
    b.classList.remove('ex-s1', 'ex-s2', 'ex-s3');
    for (const c of ['ex-s1', 'ex-s2', 'ex-s3']) {
      if (b.scrollHeight <= b.clientHeight + 1) break;
      b.classList.add(c);
    }
  }
}
function ajusterHauteurPlanning() {
  nomsComplets();
  if (UI.view !== 'planning' || window.innerWidth < 900) return;
  const col = document.querySelector('.ag-col'); if (!col) return;
  const nb = Math.max(1, (toMin(DB.settings.heureMax) - toMin(DB.settings.heureMin)) / 30);
  const haut = col.getBoundingClientRect().top + window.scrollY; // position de la 1re heure dans la page
  const voulu = Math.max(15, Math.min(56, Math.floor((window.innerHeight - haut - 16) / nb)));
  if (UI.rowHEcran === voulu) return;
  UI.rowHEcran = voulu;
  const y = window.scrollY; render(); window.scrollTo(0, y);
}
function render() {
  oublierIndexSeances();
  if (typeof majRecherche === 'function') majRecherche();
  const v = $('#view');
  const bloque = Cloud.enabled && !Cloud.actif;
  $('#tabs').hidden = bloque;
  $('#user-chip').innerHTML = Cloud.user
    ? `<button class="btn small user-btn" data-action="cloudLogout" title="${esc(Cloud.user.email)} — se déconnecter">⏻</button>`
    : '';
  v.classList.toggle('pleine-largeur', !bloque && UI.view === 'planning'); // le planning prend toute la largeur de l'écran
  if (bloque) { v.innerHTML = viewConnexion(); return; }
  // Moniteur : uniquement le planning
  $$('#tabs button').forEach((b) => { b.hidden = estMoniteur() && !['planning', 'motos'].includes(b.dataset.view); });
  if (estMoniteur() && !['planning', 'motos'].includes(UI.view)) UI.view = 'planning';
  majMenu();
  if (UI.view === 'planning') { v.innerHTML = viewPlanning(); requestAnimationFrame(() => { ajusterHauteurPlanning(); ajusterExamens(); }); }
  else if (UI.view === 'eleves') {
    // la fiche ouverte devient l'élève sélectionné à gauche du planning
    if (UI.eleveOuvert && !estMoniteur() && byId('eleves', UI.eleveOuvert) && UI.eleveSel !== UI.eleveOuvert) { UI.eleveSel = UI.eleveOuvert; TRACE.selection = null; memoEleveSel(); }
    v.innerHTML = UI.eleveOuvert ? viewFiche(UI.eleveOuvert) : viewEleves();
  }
  else if (UI.view === 'paiements') v.innerHTML = viewPaiements();
  else if (UI.view === 'motos') v.innerHTML = viewMotos();
  else if (UI.view === 'moniteurs') v.innerHTML = viewMoniteurs();
  else if (UI.view === 'recap') v.innerHTML = viewRecap();
  else if (UI.view === 'parametres') { v.innerHTML = viewParametres(); paramEnTuiles(v); }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el.dataset, el, e); }
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-on-input]');
  if (el && ACTIONS[el.dataset.onInput]) ACTIONS[el.dataset.onInput](el.dataset, el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-on-change]');
  if (el && ACTIONS[el.dataset.onChange]) ACTIONS[el.dataset.onChange](el.dataset, el, e);
});

/* ---------------------------------------------------------------------
   PLANNING (grille horaire, comme AGX)
   --------------------------------------------------------------------- */
// Petits boutons à droite de la date (à la place des bandeaux) + menu « ⋯ » (imports, sauvegarde)
function pastillesPlanning() {
  const out = [];
  const pre = typeof preinscriptions === 'function' ? preinscriptions().length : 0;
  if (pre) out.push(`<button class="btn pastille-pl info" data-action="voirPreinscriptions" title="Pré-inscriptions reçues par QR code">📝 ${pre} pré-inscription${pre > 1 ? 's' : ''}</button>`);
  const demain = addDays(todayISO(), 1);
  const reste = rappelsDu(demain).filter((r) => !r.p.rappel).length;
  if (reste) out.push(`<button class="btn pastille-pl warn" data-action="openRappels" data-date="${demain}" title="Élèves de demain à prévenir">🔔 ${reste}<span class="pl-lib"> à prévenir</span></button>`);
  const ech = echeancesAEncaisser();
  if (ech.length) out.push(`<button class="btn pastille-pl ${ech.some((x) => x.l.etat === 'retard') ? 'bad' : 'warn'}" data-action="voirEcheances" title="Échéances à encaisser">💶 ${ech.length} échéance${ech.length > 1 ? 's' : ''}</button>`);
  const ent = alertesEntretien();
  if (ent.length) out.push(`<button class="btn pastille-pl ${ent.some((x) => x.e.etat === 'depasse') ? 'bad' : 'warn'}" data-action="voirEntretien" title="Entretien moto">🔧 ${ent.length}</button>`);
  const an = seancesANoter().length;
  if (an) out.push(`<button class="btn pastille-pl warn" data-action="voirANoter" title="Leçons passées dont la présence n'est pas notée">⚠️ ${an}<span class="pl-lib"> à noter</span></button>`);
  const sauve = bandeauSauvegarde() !== '';
  out.push(`<button class="btn pastille-pl plus" data-action="menuPlanning" title="Importer, sauvegarde…">⋯${sauve ? '<i class="pt-rouge"></i>' : ''}</button>`);
  return out.join('');
}
function openMenuEleves() {
  const n = nbDoublons(), pre = preinscriptions().length;
  openModal({
    title: 'Plus',
    body: `<div class="menu-pl">
      <button class="btn ${n ? 'warn-btn' : ''}" data-action="openDoublons">🧹 Doublons${n ? ` <span class="count">${n}</span>` : ''}</button>
      <button class="btn" data-action="${pre ? 'voirPreinscriptions' : 'qrInscription'}">📱 QR inscription${pre ? ` <span class="count">${pre}</span>` : ''}</button>
      <button class="btn" data-action="annonce">📢 Message à tous</button>
      <button class="btn" data-action="importEleves">📥 Importer des élèves</button>
    </div>`,
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
  });
}
function openMenuPaiements(debut) {
  openModal({
    title: 'Plus',
    body: `<div class="menu-pl">
      <button class="btn" data-action="newFacture">🧾 Faire une facture</button>
      <button class="btn" data-action="openReprise">🧾 Reprise des paiements</button>
      <button class="btn" data-action="exportComptable">⬇️ Export comptable</button>
      <label class="field"><span>Compté à partir du</span><input type="date" class="debut-comptes" value="${esc(debut || '')}" data-on-change="debutComptes" title="Les élèves qui conduisent depuis cette date sont comptés en entier (même avant) ; les anciens qui ne conduisent plus ne sont pas comptés"></label>
    </div>`,
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
  });
}
// Leçons et examens terminés dont la présence (ou le résultat) n'est pas notée — 90 derniers jours
function seancesANoter() {
  const depuis = addDays(todayISO(), -90);
  return DB.seances.filter((s) => !s.annule && s.date >= depuis && s.eleves.some((q) => q.statut === 'prevu') && finiePlanning(s.date, s.fin))
    .sort((a, b) => (b.date + b.debut).localeCompare(a.date + a.debut));
}
function openANoter() {
  const l = seancesANoter();
  openModal({
    title: `⚠️ Présences à noter (${l.length})`,
    wide: true,
    body: l.length ? `<div class="anoter-liste">${l.map((s) => {
      const lecon = categorie(s.type) === 'lecon' && !isBlanc(s.type);
      const noms = s.eleves.filter((q) => q.statut === 'prevu').map((q) => esc(eleveCourt(byId('eleves', q.eleveId)) || '?')).join(', ');
      return `<div class="anoter-l">
        <span class="anoter-d"><b>${esc(fmtDayHead(s.date))}</b><small>${s.debut} – ${s.fin}</small></span>
        <span class="anoter-q"><span class="badge ${s.type}">${TYPES[s.type].short}</span> <span class="muted small">${esc(moniteurNom(byId('moniteurs', s.moniteurId)))}</span><br><span class="small">${noms}</span></span>
        ${lecon ? `<button class="btn small primary" data-action="anoterTous" data-id="${s.id}">✅ Tous présents</button>` : ''}
        <button class="btn small" data-action="anoterOuvrir" data-id="${s.id}">${lecon ? 'Ouvrir' : 'Noter le résultat'}</button>
      </div>`; }).join('')}</div>`
      : '<div class="card empty">✅ Toutes les présences sont notées.</div>',
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
  });
}
function openMenuPlanning() {
  const sauve = bandeauSauvegarde() !== '';
  openModal({
    title: 'Plus',
    body: `<div class="menu-pl">
      <button class="btn" data-action="importExamens">📥 Importer des examens (RdvPermis)</button>
      <button class="btn" data-action="importAgenda">📥 Importer Google Agenda</button>
      <button class="btn ${sauve ? 'primary' : ''}" data-action="exportData">💾 Télécharger la sauvegarde${sauve ? ' (à faire cette semaine)' : ''}</button>
    </div>`,
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
  });
}
function viewPlanning() {
  const moni = estMoniteur();
  if (moni && !UI.journeeInit) { UI.journeeInit = true; if (window.innerWidth < 700) UI.mode = 'journee'; } // téléphone : « Ma journée » d'abord
  if (UI.mode === 'journee') return viewMaJournee();
  if (moni && !UI.semaineMoniInit) { UI.moniteurSemaine = Cloud.monId; UI.semaineMoniInit = true; } // vue semaine : d'abord la sienne
  if (!UI.moniteurSemaine || (UI.moniteurSemaine !== 'tous' && !byId('moniteurs', UI.moniteurSemaine))) UI.moniteurSemaine = 'tous';
  // moniteur : tous les plannings, le sien en premier
  const moniteursVus = moni ? DB.moniteurs.filter((m) => m.id === Cloud.monId).concat(DB.moniteurs.filter((m) => m.id !== Cloud.monId)) : DB.moniteurs;
  const semaine = UI.mode === 'semaine';
  const lundi = mondayOf(UI.date);

  let cols;
  if (semaine) {
    const vus = UI.moniteurSemaine === 'tous' ? moniteursVus : moniteursVus.filter((m) => m.id === UI.moniteurSemaine);
    cols = [];
    for (let i = 0; i < 6; i++) { // du lundi au samedi (pas de dimanche)
      const d = addDays(lundi, i);
      vus.forEach((m, j) => cols.push(vus.length > 1
        ? { date: d, mon: m.id, titre: moniteurNom(m), couleur: m.couleur, jour: fmtDayHead(d), debutJour: j === 0, nbJour: vus.length, today: d === todayISO() }
        : { date: d, mon: m.id, titre: fmtDayHead(d), today: d === todayISO() }));
    }
  } else {
    cols = moniteursVus.map((m) => ({ date: UI.date, mon: m.id, titre: moniteurNom(m), couleur: m.couleur }));
  }

  const titre = semaine
    ? (() => { const a = parseISO(lundi), z = parseISO(addDays(lundi, 5)); const mois = (d) => d.toLocaleDateString('fr-FR', { month: 'short' });
      return a.getMonth() === z.getMonth() ? `${a.getDate()} – ${z.getDate()} ${mois(z)} ${z.getFullYear()}` : `${a.getDate()} ${mois(a)} – ${z.getDate()} ${mois(z)} ${z.getFullYear()}`; })()
    : fmtDayLong(UI.date);

  return `
  <div class="toolbar pl-toolbar">
    ${segModesPlanning()}
    <div class="ag-datepill"><button class="btn" data-action="navPrev" aria-label="Précédent">◀</button>
      <input type="date" value="${UI.date}" data-on-change="navPick" aria-label="Date">
      <button class="btn" data-action="navNext" aria-label="Suivant">▶</button></div>
    <button class="btn" data-action="navToday">Aujourd'hui</button>
    ${moni ? '' : `<div class="pl-eleve pl-eleve-barre"><input id="pl-eleve" placeholder="👤 Élève…" autocomplete="off" data-on-input="plChercheEleve" aria-label="Voir les leçons d'un élève"><div id="pl-res" class="results pl-res"></div></div>`}
    <h1 class="cap">${esc(titre)}</h1>
    ${semaine && DB.moniteurs.length > 1 ? `<select class="sel-mon-sem" data-on-change="choixMonSemaine" aria-label="Moniteur">
      <option value="tous" ${UI.moniteurSemaine === 'tous' ? 'selected' : ''}>👥 Tous</option>
      ${moniteursVus.map((m) => `<option value="${m.id}" ${UI.moniteurSemaine === m.id ? 'selected' : ''}>${esc(moniteurNom(m))}</option>`).join('')}</select>` : ''}
    <div class="spacer"></div>
    ${semaine && DB.seances.some((x) => x.date === addDays(lundi, 6) && (!moni || x.moniteurId === Cloud.monId)) ? `<button class="btn pastille-pl warn" data-action="voirDimanche" data-d="${addDays(lundi, 6)}" title="Il y a des leçons ce dimanche : voir en vue Jour">📅 dim. ${parseISO(addDays(lundi, 6)).getDate()}</button>` : ''}
    ${moni ? '' : pastillesPlanning()}
  </div>
  ${(() => {
    const grille = cols.length ? agendaGrid(cols) : `<div class="card empty">${moni ? "Votre compte n'est relié à aucun moniteur : contactez la direction." : 'Ajoutez vos moniteurs dans Paramètres.'}</div>`;
    const e = !moni && UI.eleveSel && byId('eleves', UI.eleveSel);
    if (!e) { // on garde l'élève choisi même s'il n'est pas encore chargé (synchro) : il revient tout seul
      if (moni || window.innerWidth < 640) return grille; // téléphone : la colonne seulement quand un élève est choisi
      return `<div class="pl-avec-eleve"><aside class="pl-aside">${miniCalendrier()}${panneauSansEleve()}</aside><div class="pl-main">${grille}</div></div>`;
    }
    return `<div class="pl-avec-eleve"><aside class="pl-aside">${miniCalendrier()}${panneauEleve(e, semaine ? lundi : UI.date, semaine ? 6 : 1)}</aside><div class="pl-main">${grille}</div></div>`;
  })()}
  <p class="muted small" style="margin-top:8px">${DB.agences.length > 1 ? DB.agences.map((a) => `<span class="dot" style="background:${esc(a.couleur)}"></span>${esc(a.nom)}`).join(' &nbsp; ') : ''}</p>`;
}

// Panneau à gauche : l'élève choisi (comme dans AGX) — ses infos, ses leçons, et on clique pour lui en placer
function panneauEleve(e, du, nbJours) {
  const a = agenceDe(e);
  const c = compteEleve(e.id);
  const auj = todayISO();
  const au = addDays(du, nbJours - 1);
  const toutes = DB.seances.filter((x) => x.eleves.some((q) => q.eleveId === e.id)).sort((x, y) => (x.date + x.debut).localeCompare(y.date + y.debut));
  const aVenir = toutes.filter((x) => x.date >= auj).slice(0, 8);
  const ligne = (x) => { const h = horaireDe(x, e.id); const m = modeDe(x, e.id); const ici = x.date >= du && x.date <= au;
    return `<button class="pa-lecon ${ici ? 'ici' : ''}" data-action="plAllerLecon" data-date="${x.date}" data-id="${x.id}">
      <span class="pa-date">${fmtDayHead(x.date)}</span><span>${heureCourte(h.debut)}-${heureCourte(h.fin)} · ${TYPES[x.type].short}${m !== 'lecon' && MODES_ELEVE[m] ? ' · ' + MODES_ELEVE[m] : ''}</span></button>`; };
  return `
    <div class="pa-tete" style="--a:${esc(a?.couleur || '#94a3b8')}">
      <div class="pa-av pa-lien" data-action="plFiche" data-id="${e.id}" title="Ouvrir sa fiche">${esc((e.prenom || e.nom || '?').trim()[0].toUpperCase())}</div>
      <div><strong class="pa-lien" data-action="plFiche" data-id="${e.id}" title="Ouvrir sa fiche">${esc(eleveNom(e))} ›</strong>${agenceBadge(a)}${e.tel ? `<div class="small"><a href="tel:${esc(e.tel)}">📞 ${esc(e.tel)}</a></div>` : ''}</div>
      <button class="btn small ghost pa-x" data-action="plSansEleve" aria-label="Fermer">✕</button>
    </div>
    ${postitHtml(e, true)}
    ${cadreForfait(e.id)}
    <div class="pa-chiffres">
      <div><b>${fmtH(c.heuresFaites)}</b><span>faites</span></div>
      <div><b>${fmtH(c.heuresPrevues)}</b><span>prévues</span></div>
      <div><b class="${c.heuresPossibles > 0.01 ? 'ok' : ''}">${fmtH(c.heuresPossibles || 0)}</b><span>payées à poser</span></div>
    </div>
    ${c.forfait ? `<div class="small muted">📦 ${esc(c.forfait.libelle || 'Forfait')} · ${eur(c.forfait.prix)}</div>` : ''}
    ${c.montantNonPaye > 0.005 ? `<div class="small txt-bad">⚠️ ${eur(c.montantNonPaye)} à encaisser</div>` : c.reste > 0.005 ? `<div class="small txt-bad">Reste à payer : ${eur(c.reste)}</div>` : ''}
    <div class="pa-type">${['plateau', 'circulation'].map((t) => `<button type="button" class="${typePose(e.id) === t ? 'on' : ''} ${t}" data-action="plTypePose" data-t="${t}" data-id="${e.id}">${ICONE_TYPE[t]} ${TYPES[t].label}</button>`).join('')}</div>
    <div class="pa-mode">${Object.entries(MODES_POSE).map(([k, l]) => `<button type="button" class="${modePose(e.id) === k ? 'on' : ''} ${k}" data-action="plModePose" data-m="${k}" data-id="${e.id}">${l}</button>`).join('')}</div>
    <button class="pa-trouver" data-action="trouverCreneau" data-id="${e.id}">✨ Trouve-moi un créneau</button>
    ${(() => { const nv = rdvNouveaux(e.id).length; return nv ? `<button class="pa-carte-nouv" data-action="carteRdv" data-id="${e.id}" title="Ces rendez-vous ne lui ont pas encore été envoyés"><span>📇</span><span><b>${nv} nouveau${nv > 1 ? 'x' : ''} RDV</b> pas encore envoyé${nv > 1 ? 's' : ''}<small>Envoyer sa carte de RDV ›</small></span></button>` : ''; })()}
    <div class="lbl" style="margin:10px 0 4px">Prochaines leçons</div>
    ${aVenir.length ? aVenir.map(ligne).join('') : '<p class="small muted" style="margin:0">Aucune leçon à venir.</p>'}
    <div class="row" style="margin-top:10px;gap:6px"><button class="btn small ${rdvNouveaux(e.id).length ? 'primary' : ''}" data-action="carteRdv" data-id="${e.id}">📇 ${rdvNouveaux(e.id).length ? 'Envoyer sa carte de RDV' : 'Carte de RDV (à jour ✓)'}</button><button class="btn small" data-action="openFiche" data-id="${e.id}">Voir sa fiche</button></div>`;
}

// Colonne de gauche sans élève choisi : recherche + élèves à planifier
// Élève choisi à gauche : double-clic sur un créneau (ou une leçon) = le rendez-vous est posé tout de suite (comme AGX).
// Un simple clic garde son effet habituel (ouvrir la fenêtre), avec un petit délai pour laisser la place au double-clic.
const CLIC = { t: null };
function avecDoubleClic(e, simple, double) {
  if (!e || estMoniteur() || !UI.eleveSel || !byId('eleves', UI.eleveSel)) return false;
  clearTimeout(CLIC.t);
  if (e.detail >= 2) { CLIC.t = null; double(); return true; }
  CLIC.t = setTimeout(() => { CLIC.t = null; simple(); }, 260);
  return true;
}
// Plateau ou circulation pour les rendez-vous de l'élève choisi (boutons à gauche) ; par défaut, comme sa dernière leçon
function typePose(eid) {
  if (UI.typePose && UI.typePose.eid === eid) return UI.typePose.t;
  const der = DB.seances.filter((x) => categorie(x.type) === 'lecon' && x.eleves.some((q) => q.eleveId === eid)).sort((a, b) => (b.date + b.debut).localeCompare(a.date + a.debut))[0];
  return der ? baseDe(der.type) : 'plateau';
}
// Ce que fait l'élève choisi à gauche : leçon, évaluation, examen blanc, prépa examen
const MODES_POSE = { lecon: '🏍️ Leçon', evaluation: '🧭 Évaluation', blanc: '📝 Examen blanc', prepa: '🎯 Prépa examen', examen: '🎓 Examen' };
const modePose = (eid) => (UI.modePose && UI.modePose.eid === eid ? UI.modePose.m : 'lecon');
function placerDirect(o) {
  const e = byId('eleves', UI.eleveSel); if (!e) return;
  const p = { eleveId: e.id, statut: 'prevu', vehicule: vehiculeHabituel(e.id) };
  let essai, l = o.lecon, nouvelle = null;
  if (l && l.annule) return toast('Cet examen a été annulé : choisissez une autre date.', true);
  if (l && isExam(l.type)) { // examen : l'élève choisi prend une place (s'il en reste)
    if (l.eleves.some((q) => q.eleveId === e.id)) return toast(`${eleveNom(e)} est déjà inscrit à cet examen.`, true);
    if (l.eleves.length >= capDe(l)) return toast(`Plus de place à cet examen (${l.eleves.length}/${capDe(l)}). Ajoutez une place dans l'examen si vous en avez réservé une.`, true);
    essai = Object.assign({}, l, { eleves: l.eleves.concat([p]) });
  } else if (l && modePose(e.id) === 'examen') {
    return toast("Pour un examen, sélectionnez un créneau libre (ou double-cliquez sur un examen qui a encore de la place).", true);
  } else if (l) {
    if (categorie(l.type) !== 'lecon') return toast('Double-clic : seulement sur une leçon ou un examen (pour un examen blanc, ouvrez-le).', true);
    if (l.eleves.some((q) => q.eleveId === e.id)) return toast(`${eleveNom(e)} est déjà dans cette leçon.`, true);
    if (baseDe(l.type) !== typePose(e.id)) return toast(`Cette leçon est en ${TYPES[baseDe(l.type)].label.toLowerCase()} et vous avez choisi ${TYPES[typePose(e.id)].label.toLowerCase()} à gauche : changez le choix à gauche ou prenez un autre créneau.`, true);
    if (o.a == null && !placeSurCreneau(l, toMin(l.debut), toMin(l.fin)) && elevesEnMemeTemps(l) >= capDe(l)) return toast(`Cette leçon est complète (${elevesEnMemeTemps(l)}/${capDe(l)} en même temps).`, true);
    let tot = toMin(l.fin) - toMin(l.debut);
    let base = l, eleves = l.eleves;
    // créneau tracé plus long que la leçon (ex. 16h-20h sur une leçon 16h-18h) : la leçon s'allonge,
    // les autres élèves gardent leurs horaires
    if (o.a != null && o.b != null && (o.b > toMin(l.fin) || o.a < toMin(l.debut))) {
      const d0 = toMin(l.debut), nd = Math.min(d0, o.a), nf = Math.max(toMin(l.fin), o.b);
      eleves = l.eleves.map((q) => { const hz = horaireP(l, q); return { ...q, dec: toMin(hz.debut) - nd, dur: toMin(hz.fin) - toMin(hz.debut) }; });
      base = Object.assign({}, l, { debut: fromMin(nd), fin: fromMin(nf) });
      tot = nf - nd;
    }
    if (o.a != null) { const d0 = toMin(base.debut); const dec = Math.max(0, o.a - d0), dur = Math.min(tot - dec, o.b - Math.max(o.a, d0)); if (!(dec === 0 && dur >= tot)) { p.dec = dec; p.dur = dur; } }
    else if (o.dec != null && tot > 60) { p.dec = Math.min(o.dec, tot - 60); p.dur = 60; }
    essai = Object.assign({}, base, { eleves: eleves.concat([p]) });
    if (modePose(e.id) !== 'lecon') appliquerModeEleve(essai, p, modePose(e.id));
  } else {
    // type : celui de sa dernière leçon (sinon plateau), durée habituelle, arrêtée avant la leçon suivante du moniteur
    const exam = modePose(e.id) === 'examen';
    const type = exam ? (typePose(e.id) === 'circulation' ? 'exam_circulation' : 'exam_plateau') : typePose(e.id);
    const debut = toMin(o.t);
    const suivante = DB.seances.filter((x) => x.date === o.date && x.moniteurId === o.mon).map((x) => toMin(x.debut)).filter((t) => t > debut).sort((a, b) => a - b)[0];
    let fin = o.fin != null ? toMin(o.fin) : Math.min(debut + (exam ? (DB.settings.dureeDefaut[type] || 180) : dureeDe(type)), toMin(DB.settings.heureMax));
    if (modePose(e.id) === 'evaluation' && o.fin == null) fin = Math.min(fin, debut + 60); // l'évaluation dure 1h
    if (suivante != null && suivante < fin) fin = suivante;
    if (fin - debut < 30) return toast('Pas assez de temps libre à cet horaire.', true);
    essai = { id: uid(), type, date: o.date, debut: o.t, fin: fromMin(fin), moniteurId: o.mon, lieu: '', eleves: [p] };
    if (exam) essai.places = 1;
    else if (modePose(e.id) !== 'lecon') appliquerModeEleve(essai, p, modePose(e.id));
  }
  const { errors } = seanceConflicts(essai);
  if (errors.length) return toast(errors[0], true);
  if (isExam(essai.type) && !verifierPaiementExamen(e.id, essai.type)) return; // pas assez payé : on confirme d'abord
  const avant = l ? [{ id: l.id, debut: l.debut, fin: l.fin, eleves: l.eleves.map((q) => ({ ...q })) }] : [];
  if (l) { l.eleves = essai.eleves; l.debut = essai.debut; l.fin = essai.fin; } else { nouvelle = essai; DB.seances.push(essai); }
  TRACE.selection = null;
  GLISSE.annuler = { eleve: true, avant, nouvelle: nouvelle && nouvelle.id };
  save(); render();
  const s = l || nouvelle; const h = horaireP(s, p);
  toastAnnuler(`✅ ${eleveNom(e)} : ${fmtDayHead(s.date)} ${h.debut} – ${h.fin} · ${TYPES[s.type].label}${!isExam(s.type) && modePose(e.id) !== 'lecon' ? ' · ' + MODES_POSE[modePose(e.id)] : ''}${nouvelle && isExam(nouvelle.type) ? ' · cliquez sur l’examen pour ajouter le centre' : ''}${(() => { if (!isExam(s.type)) return ''; const r = heuresAvantExamen(e.id, s); return r.manque ? ` · ⚠️ seulement ${fmtH(r.total)} de ${r.base} (minimum ${r.min} h)` : ''; })()}`, e.id);
}

// Créneau sélectionné (élève choisi à gauche) : il reste en surbrillance ; double-clic dessus = rendez-vous posé
// La leçon du moniteur à cette heure, si elle a encore de la place (bande libre à droite des élèves)
function leconAvecPlace(date, mon, t) {
  const l = DB.seances.find((x) => x.date === date && x.moniteurId === mon && toMin(x.debut) <= t && t < toMin(x.fin));
  return l && categorie(l.type) === 'lecon' && placeSurCreneau(l, t, t + 30) ? l : null;
}
function selectionnerCreneau(d) {
  const debut = toMin(d.t);
  const duMon = DB.seances.filter((x) => x.date === d.date && x.moniteurId === d.mon);
  const pris = duMon.find((x) => toMin(x.debut) <= debut && debut < toMin(x.fin));
  const l = leconAvecPlace(d.date, d.mon, debut);
  if (l) {
    if (l.eleves.some((q) => q.eleveId === UI.eleveSel)) return toast('Cet élève est déjà dans cette leçon.', true);
    TRACE.selection = { date: d.date, mon: d.mon, a: debut, b: toMin(l.fin), lecon: l.id };
    return render();
  }
  if (pris) return toast(messageMoniteurPris(pris), true);
  const absent = absenceSur(d.mon, d.date, debut, debut + 30);
  if (absent) return toast(messageAbsence(d.mon, absent), true);
  const suivante = [...duMon.map((x) => toMin(x.debut)), ...absencesLe(d.mon, d.date).map((x) => x.debut)].filter((t) => t > debut).sort((a, b) => a - b)[0];
  let fin = Math.min(debut + (modePose(UI.eleveSel) === 'evaluation' ? 60 : 120), toMin(DB.settings.heureMax));
  if (suivante != null && suivante < fin) fin = suivante;
  if (fin - debut < 30) return toast('Pas assez de temps libre à cet horaire.', true);
  TRACE.selection = { date: d.date, mon: d.mon, a: debut, b: fin, lecon: null };
  render();
}
function blocSelection(c, hMin) {
  const z = TRACE.selection;
  if (!z || z.date !== c.date || z.mon !== c.mon || !UI.eleveSel) return '';
  const e = byId('eleves', UI.eleveSel); if (!e) return '';
  return `<div class="ag-selection" style="top:${((z.a - hMin) / 30) * ROW_H + 1}px;height:${((z.b - z.a) / 30) * ROW_H - 2}px" data-action="selPlacer" title="Double-clic : placer ${esc(eleveNom(e))}">
    <button type="button" class="sel-x" data-action="selAnnuler" aria-label="Annuler la sélection">✕</button>
    <b>${heureCourte(fromMin(z.a))} – ${heureCourte(fromMin(z.b))}</b>
    <span>👆👆 Double-clic : placer <strong>${esc(eleveCourt(e))}</strong>${z.lecon ? (isExam(byId('seances', z.lecon)?.type) ? ' à cet examen' : ' dans la leçon') : ` en ${ICONE_TYPE[typePose(e.id)]} ${TYPES[typePose(e.id)].label.toLowerCase()}`}${modePose(e.id) !== 'lecon' ? ` · ${MODES_POSE[modePose(e.id)]}` : ''}</span>
  </div>`;
}

// Petit calendrier en haut à gauche (comme AGX) : un clic sur un jour y va directement
function miniCalendrier() {
  const mois = UI.calMois || UI.date.slice(0, 7);
  const premier = parseISO(mois + '-01');
  const debut = mondayOf(toISODate(premier));
  const auj = todayISO();
  const lundiSel = mondayOf(UI.date);
  const semaine = UI.mode === 'semaine';
  const avecLecon = new Set(DB.seances.filter((x) => x.date.startsWith(mois)).map((x) => x.date));
  let cases = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(debut, i);
    if (i === 35 && !d.startsWith(mois)) break;
    const choisi = semaine ? mondayOf(d) === lundiSel : d === UI.date;
    cases += `<button type="button" class="mc-j ${d.startsWith(mois) ? '' : 'autre'} ${d === auj ? 'auj' : ''} ${choisi ? 'choisi' : ''} ${avecLecon.has(d) ? 'pris' : ''} ${fermetureLe(d) ? 'ferme' : ''}" data-action="calAller" data-date="${d}">${parseISO(d).getDate()}</button>`;
  }
  const titre = premier.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return `<div class="mini-cal">
    <div class="mc-tete"><button type="button" class="btn small ghost" data-action="calMois" data-n="-1" aria-label="Mois précédent">◀</button><strong>${titre}</strong><button type="button" class="btn small ghost" data-action="calMois" data-n="1" aria-label="Mois suivant">▶</button></div>
    <div class="mc-grille">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j) => `<span class="mc-n">${j}</span>`).join('')}${cases}</div>
  </div>`;
}

function panneauSansEleve() {
  return `
    <button type="button" class="btn small pa-abs-btn" data-action="cartesRdvListe">📇 Cartes de RDV à envoyer</button>
    <div class="pl-eleve pa-recherche"><input placeholder="🔍 Chercher un élève…" autocomplete="off" data-on-input="plChercheEleve" aria-label="Choisir un élève"><div class="results pl-res"></div></div>`;
}

// (ancien bandeau, gardé pour compatibilité)
function bandeauEleveSel(du, nbJours) {
  const e = UI.eleveSel && byId('eleves', UI.eleveSel);
  if (!e) return '';
  const au = addDays(du, nbJours - 1);
  const ses = DB.seances.filter((x) => x.date >= du && x.date <= au && x.eleves.some((q) => q.eleveId === e.id)).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
  const txt = ses.map((x) => { const h = horaireDe(x, e.id); return `${nbJours > 1 ? fmtDayHead(x.date) + ' ' : ''}${heureCourte(h.debut)}-${heureCourte(h.fin)} ${TYPES[x.type].short.toLowerCase()}`; }).join(' · ');
  return `<div class="alert info sel-bandeau"><span>👤 <strong>${esc(eleveNom(e))}</strong> ${agenceBadge(agenceDe(e))}
      ${ses.length ? `· ${ses.length} leçon${ses.length > 1 ? 's' : ''} ${nbJours > 1 ? 'cette semaine' : "aujourd'hui"} : ${esc(txt)}` : `· aucune leçon ${nbJours > 1 ? 'cette semaine' : 'ce jour-là'}`}
      <span class="small muted">— touchez une case vide pour lui placer une leçon</span></span>
    <button class="btn small" data-action="plSansEleve" aria-label="Ne plus suivre cet élève">✕</button></div>`;
}

function agendaGrid(cols) {
  // hauteur d'une demi-heure : au moins de quoi lire les élèves d'une leçon de 2 h, plus si l'écran est haut
  const hautDispo = Math.max(0, window.innerHeight - 230), nbDemi = Math.max(1, (toMin(DB.settings.heureMax) - toMin(DB.settings.heureMin)) / 30);
  ROW_H = Math.max(cols.some((c) => c.jour) ? 40 : 32, Math.min(56, Math.floor(hautDispo / nbDemi)));
  // grand écran : toute la journée tient dans l'écran, sans descendre (comme AGX) — hauteur mesurée après affichage
  if (UI.rowHEcran && window.innerWidth >= 900) ROW_H = UI.rowHEcran;
  const hMin = toMin(DB.settings.heureMin);
  const hMax = toMin(DB.settings.heureMax);
  const nSlots = Math.ceil((hMax - hMin) / 30);
  const H = nSlots * ROW_H;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const times = [];
  for (let t = hMin; t < hMax; t += 60) times.push(`<div class="ag-time" style="height:${ROW_H * 2}px">${pad(Math.floor(t / 60))}h</div>`);
  times.push(`<div class="ag-time fin">${pad(Math.floor(hMax / 60))}h${hMax % 60 ? pad(hMax % 60) : ''}</div>`); // repère de fin (ex. 20h)

  const groupes = cols.some((c) => c.jour);
  // écran assez large (iPad, ordinateur) : chaque élève a sa propre case, côte à côte (comme Google Agenda),
  // en vue jour comme en vue semaine (cases plus étroites, noms coupés sur plusieurs lignes)
  // vue jour sur un écran assez large : une case par élève, côte à côte ;
  // vue semaine : une ligne par élève dans la leçon (comme AGX), plus lisible quand les colonnes sont étroites
  // vue jour (grand écran) : une case par élève, côte à côte ; vue semaine : une ligne par élève
  const coteACote = window.innerWidth >= 700 && !groupes && cols.length <= 3 ? 'large' : '';
  const lignes = window.innerWidth >= 700 && !coteACote;
  const ajoutADroite = false; // la colonne « + » est déjà dans les cases côte à côte
  // vue semaine « tous les moniteurs » : un moniteur sans leçon ce jour-là garde une fine colonne,
  // les autres se partagent la place selon le nombre d'élèves de leurs leçons
  const poids = cols.map((c) => {
    const ss = DB.seances.filter((x) => x.date === c.date && x.moniteurId === c.mon);
    return ss.length ? Math.max(2, ...ss.map((x) => x.eleves.length + (x.eleves.length < capDe(x) ? 1 : 0))) : 0;
  });
  const jourVide = (c) => !cols.some((x, j) => x.date === c.date && poids[j]); // personne ne travaille ce jour-là
  const gabarit = groupes && window.innerWidth >= 700 ? `grid-template-columns:44px ${poids.map((w, i) => (w ? `minmax(${Math.min(30 * w, 90)}px, ${w}fr)` : jourVide(cols[i]) ? '48px' : '26px')).join(' ')};` : '';
  cols.forEach((c, i) => { c.vide = groupes && window.innerWidth >= 700 && !poids[i]; });
  return `
  <div class="agenda-wrap" id="agenda">
    <div class="agenda ${ROW_H < 26 ? 'compact' : ''} ${groupes ? 'groupes' : ''} ${cols.length > 3 ? 'serre' : ''} ${lignes ? 'lignes' : ''} ${UI.eleveSel ? 'avec-sel' : ''}" style="--cols:${cols.length};${gabarit}">
      ${groupes ? `<div class="ag-corner"></div>${cols.filter((c) => c.debutJour).map((c) => `<div class="ag-dayhead ${c.today ? 'today' : ''} ${fermetureLe(c.date) ? 'ferme' : ''}" style="grid-column: span ${c.nbJour}"><strong class="cap">${esc(c.jour)}</strong>${(() => { const f = fermetureLe(c.date); return f ? `<span class="ag-ferme-tete">${f.ferie ? '🎌' : '🔒'} ${esc(f.nom)}</span>` : ''; })()}</div>`).join('')}` : ''}
      <div class="ag-corner"></div>
      ${cols.map((c) => {
        const ss = DB.seances.filter((s) => s.date === c.date && s.moniteurId === c.mon);
        const hs = c.mon ? heuresSemaineMoniteur(c.mon, c.date) : 0;
        const trop = hs > HEURES_MAX_SEMAINE + 0.01 ? `<span class="ag-trop" title="${esc(c.titre)} : ${fmtH(hs)} cette semaine (leçons + réunions), plus de ${HEURES_MAX_SEMAINE} h">⚠️${c.jour ? '' : ` ${fmtH(hs)} cette sem.`}</span>` : '';
        const h = heuresReelles(ss.filter((s) => !s.annule)); // en même temps : compté une fois
        return `<div class="ag-colhead ${c.today ? 'today' : ''} ${c.debutJour ? 'debut-jour' : ''} ${c.jour ? 'mini' : ''} ${c.vide ? 'vide' : ''}" title="${esc(c.titre || '')}">
          ${c.couleur && !c.jour ? `<div class="ag-moni" style="--c:${esc(c.couleur)}" ${estMoniteur() ? '' : `data-action="absencesMoniteur" data-id="${c.mon}" title="Absences de ce moniteur"`}><span class="ag-av">${esc((String(c.titre).trim()[0] || '?').toUpperCase())}</span>
            <div><strong class="cap">${esc(c.titre)}</strong><div class="muted small">${ss.length ? `${ss.length} leçon${ss.length > 1 ? 's' : ''} · ${fmtH(h)}` : 'aucune leçon'}</div>${trop}
            <span class="ag-jauge"><i style="width:${Math.min(100, (h / 8) * 100)}%"></i></span></div></div>`
          : `${c.couleur ? `<span class="ag-av mini" style="--c:${esc(c.couleur)}">${esc((String(c.titre).trim()[0] || '?').toUpperCase())}</span>` : ''}<strong class="cap">${esc(c.titre)}</strong>
          <div class="muted small">${ss.length ? `${ss.length} leçon${ss.length > 1 ? 's' : ''} · ${fmtH(h)}` : '—'}${trop}</div>`}
        </div>`;
      }).join('')}
      <div class="ag-times">${times.join('')}${cols.some((c) => c.date === todayISO()) && nowMin >= hMin && nowMin <= hMax ? `<div class="ag-now-h" style="top:${((nowMin - hMin) / 30) * ROW_H}px">${pad(now.getHours())}:${pad(now.getMinutes())}</div>` : ''}</div>
      ${cols.map((c, ci) => {
        let slots = '';
        for (let i = 0; i < nSlots; i++) {
          const t = fromMin(hMin + i * 30);
          slots += `<div class="ag-slot ${i % 2 ? 'half' : ''}" style="height:${ROW_H}px" data-action="slot" data-date="${c.date}" data-mon="${c.mon}" data-t="${t}"></div>`;
        }
        const blocks = voiesSeances(DB.seances.filter((s) => s.date === c.date && s.moniteurId === c.mon))
          .map(({ s, voie, nb }) => {
            const h = blocSeance(s, hMin, coteACote, ajoutADroite);
            // deux rendez-vous en même temps (ex. leçon + examen) : chacun sa part de la colonne, sans se superposer
            return nb > 1 ? `<div class="ag-voie" style="left:${(voie * 100) / nb}%;width:${100 / nb}%">${h}</div>` : h;
          }).join('');
        const line = c.date === todayISO() && nowMin >= hMin && nowMin <= hMax
          ? `<div class="ag-now ${cols.findIndex((x) => x.date === c.date) === ci ? 'moto' : ''}" style="top:${((nowMin - hMin) / 30) * ROW_H}px"></div>` : '';
        return `<div class="ag-col ${c.debutJour ? 'debut-jour' : ''} ${c.today ? 'today' : ''} ${c.vide ? 'vide' : ''}" style="height:${H}px" data-date="${c.date}" data-mon="${c.mon}">${slots}${blocFermeture(c)}${c.mon ? blocsAbsence(c, hMin, hMax) : ''}${blocks}${blocSelection(c, hMin)}${line}</div>`;
      }).join('')}
    </div>
  </div>`;
}

// Rendez-vous qui se chevauchent dans une même colonne : on les range côte à côte (voies)
function voiesSeances(liste) {
  const tri = [...liste].sort((a, b) => toMin(debutPlanning(a)) - toMin(debutPlanning(b)) || toMin(b.fin) - toMin(a.fin));
  const res = []; let groupe = [], finGroupe = -1, voies = [];
  const clore = () => { const nb = voies.length; groupe.forEach((x) => { x.nb = nb; }); groupe = []; voies = []; };
  for (const s of tri) {
    const d = toMin(debutPlanning(s)), f = toMin(s.fin);
    if (d >= finGroupe) { clore(); finGroupe = -1; }
    let v = voies.findIndex((fin) => fin <= d);
    if (v < 0) { v = voies.length; voies.push(f); } else voies[v] = f;
    const x = { s, voie: v, nb: 1 }; groupe.push(x); res.push(x);
    finGroupe = Math.max(finGroupe, f);
  }
  clore();
  return res;
}
// Plusieurs forfaits pour le même nombre d'heures (un par auto-école) → un seul, avec un prix par auto-école
const motsSansAccent = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
function agenceDansLibelle(libelle) {
  const mots = motsSansAccent(libelle);
  const communs = new Set(['my', 'auto', 'ecole', 'permis', 'moto', 'de', 'la', 'le', 'l', 'd', 'a2', 'a', 'forfait', 'h']);
  return DB.agences.find((a) => motsSansAccent(a.nom).filter((m) => !communs.has(m) && m.length > 2).some((m) => mots.includes(m))) || null;
}
function forfaitsARegrouper() {
  const parHeures = new Map();
  for (const p of DB.prestations) {
    const h = heuresDuForfait(p); if (!h) continue;
    const formation = motsSansAccent(p.libelle).includes('passerelle') ? 'passerelle' : '';
    const k = `${h}|${formation}`;
    if (!parHeures.has(k)) parHeures.set(k, []);
    parHeures.get(k).push(p);
  }
  for (const [k, liste] of parHeures) {
    if (liste.length < 2) continue;
    const heures = Number(k.split('|')[0]);
    // on garde celui qui a déjà des prix par auto-école, sinon celui sans nom d'auto-école
    const cible = liste.find((p) => p.prixAgences && Object.keys(p.prixAgences).length) || liste.find((p) => !agenceDansLibelle(p.libelle)) || liste[0];
    const sansAgence = liste.find((p) => p !== cible && !agenceDansLibelle(p.libelle));
    const base = Number((sansAgence || cible).prix) || 0;
    const prix = Object.assign({}, cible.prixAgences || {});
    for (const p of liste) { if (p === cible) continue; const a = agenceDansLibelle(p.libelle); if (a) prix[a.id] = Number(p.prix) || 0; }
    const a2 = liste.some((p) => motsSansAccent(p.libelle).includes('a2'));
    return { liste, length: liste.length, cible, heures, base, prix, nom: `Forfait ${a2 ? 'A2 ' : ''}${fmtH(heures)}` };
  }
  return null;
}

const ICONE_TYPE = { plateau: '🅿️', circulation: '🛣️' };
function placesRonds(n, cap) {
  const court = `<span class="fill ${n >= cap ? 'full' : 'free'}">${n}/${cap}</span>`;
  if (cap > 8) return court;
  const ronds = Array.from({ length: cap }, (_, i) => `<span class="${i < n ? '' : 'vide'}"></span>`).join('');
  return `<span class="ag-places" title="${n} élève${n > 1 ? 's' : ''} sur ${cap}">${ronds}<em>${n >= cap ? 'complet' : `${cap - n} place${cap - n > 1 ? 's' : ''}`}</em></span>${court}`;
}
// Menu « horaire de l'élève » dans la fenêtre d'une leçon
function choixHoraire(p, i) {
  const d0 = toMin(draft.debut), tot = toMin(draft.fin) - d0;
  const hz = horaireP(draft, p);
  const cle = hz.partiel ? `${toMin(hz.debut) - d0}-${toMin(hz.fin) - toMin(hz.debut)}` : '';
  const hh = (t) => { const [h, m] = String(t).split(':'); return `${+h}h${m && m !== '00' ? m : ''}`; };
  const opts = [['', `⏱ Toute la leçon (${hh(draft.debut)} → ${hh(draft.fin)})`]];
  for (const dur of [60, 90, 120]) {
    if (dur >= tot) continue;
    for (let dec = 0; dec + dur <= tot; dec += 30) opts.push([`${dec}-${dur}`, `⏱ ${hh(fromMin(d0 + dec))} → ${hh(fromMin(d0 + dec + dur))} (${fmtH(dur / 60)})`]);
  }
  return `<select class="horaire-el ${hz.partiel ? 'partiel' : ''}" data-on-change="setHoraireEleve" data-i="${i}" aria-label="Horaire de l'élève">${opts.map(([v, l]) => `<option value="${v}" ${v === cle ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
}
const nrmTxt = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// Leçon terminée ? (pour la griser) ; présence pas notée = elle reste en couleur avec « ⚠️ présence ? »
function finiePlanning(date, fin) {
  const auj = todayISO();
  if (date !== auj) return date < auj;
  const n = new Date(); return toMin(fin) <= n.getHours() * 60 + n.getMinutes();
}
const etiquetteANoter = '<span class="tag-anoter">⚠️ présence ?</span>';
// Leçon d'un élève qui passe l'examen dans 7 jours ou moins : « 🎓 J-2 »
function etiquetteJx(s, eid) {
  if (categorie(s.type) !== 'lecon') return '';
  const ex = DB.seances.filter((x) => isExam(x.type) && !x.annule && x.date >= s.date && x.eleves.some((q) => q.eleveId === eid && q.statut === 'prevu'))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!ex) return '';
  const j = Math.round((parseISO(ex.date) - parseISO(s.date)) / 864e5);
  return j <= 7 ? `<span class="tag-jx" title="${TYPES[ex.type].label} le ${fmtDate(ex.date)} à ${ex.debut}">🎓 ${j === 0 ? 'Jour J' : 'J-' + j}</span>` : '';
}
function blocSeance(s, hMin, coteACote, ajoutADroite) {
  const d0 = debutPlanning(s);
  const top = ((toMin(d0) - hMin) / 30) * ROW_H;
  const height = Math.max(ROW_H, ((toMin(s.fin) - toMin(d0)) / 30) * ROW_H) - 2;
  const cap = capDe(s);
  const n = s.eleves.length;
  if (coteACote && categorie(s.type) === 'lecon' && n) return blocCoteACote(s, top, height, cap, coteACote === 'etroit'); // examens : un seul bloc
  const noms = s.eleves.map((p) => {
    const e = byId('eleves', p.eleveId);
    const a = agenceDe(e);
    const barre = p.statut === 'absent' || p.statut === 'excuse';
    const res = ['admis', 'valide'].includes(p.statut) ? ' ✅' : ['ajourne', 'nonvalide'].includes(p.statut) ? ' ❌' : p.statut === 'nonexam' ? ' ⛔' : '';
    const m = categorie(s.type) === 'lecon' ? modeP(s, p) : '';
    const hz = horaireP(s, p);
    const ICO = { lecon: '⏱', blanc: '📝', prepa: '🎯', evaluation: '🧭', offerte: '🎁' };
    const hx = isExam(s.type) && !s.annule && p.statut === 'prevu' ? heuresAvantExamen(p.eleveId, s) : null;
    const px = isExam(s.type) && !s.annule && p.statut === 'prevu' ? paiementAvantExamen(p.eleveId, s.type) : null;
    const manque = (hx && hx.manque ? `<span class="tag-manque" title="Seulement ${fmtH(hx.total)} de ${hx.base} avant l'examen (minimum ${hx.min} h)">⚠️ ${fmtH(hx.total)}/${hx.min}h</span>` : '')
      + (px && !px.ok ? `<span class="tag-manque paie" title="Pas assez payé avant l'examen : manque ${eur(px.manque)} (${px.pct === 100 ? 'tout' : px.pct + ' %'} à payer)">💶 ${Math.round(px.manque)}€</span>` : '');
    const tag = hz.partiel ? `<span class="tag-el ${m} tag-heure" title="${esc(MODES_ELEVE[m] || '')} de ${hz.debut} à ${hz.fin}">${ICO[m] || '⏱'} ${{ evaluation: 'Éval ', prepa: 'Prépa ', blanc: 'Blanc ', offerte: 'Offerte ' }[m] || ''}${heureCourte(hz.debut)}-${heureCourte(hz.fin)}</span>`
      : m === 'blanc' ? '<span class="tag-el blanc"><span class="long">📝 Examen blanc</span><span class="court">📝 Ex. blanc</span></span>'
      : m === 'prepa' ? '<span class="tag-el prepa"><span class="long">🎯 Prépa examen</span><span class="court">🎯 Prépa ex.</span></span>'
      : m === 'evaluation' ? '<span class="tag-el evaluation"><span class="long">🧭 Évaluation de départ</span><span class="court">🧭 Évaluation</span></span>'
      : m === 'offerte' ? '<span class="tag-el offerte">🎁 Offerte</span>' : '';
    return `<div class="ag-el ${barre ? 'abs' : ''} ${manque ? 'heures-manque' : ''} ${p.eleveId === UI.eleveSel ? 'sel' : ''}" data-action="caseEleve" data-id="${s.id}" data-eid="${p.eleveId}" style="--a:${esc(a?.couleur || '#94a3b8')}"><span class="ini">${esc((e?.prenom || eleveCourt(e) || '?').trim()[0]?.toUpperCase() || '?')}</span>${vehiculeP(p) === 'scooter' ? '<span class="scoot" title="Maxi scooter">🛵</span>' : ''}${nomCase(e)}${res}${tag}${manque}${etiquetteJx(s, p.eleveId)}</div>`;
  }).join('');
  const nbBlancs = categorie(s.type) === 'lecon' ? s.eleves.filter((p) => modeP(s, p) === 'blanc').length : 0;
  const nbPrepa = categorie(s.type) === 'lecon' ? s.eleves.filter((p) => modeP(s, p) === 'prepa').length : 0;
  const nbEval = categorie(s.type) === 'lecon' ? s.eleves.filter((p) => ['evaluation', 'offerte'].includes(modeP(s, p))).length : 0;
  const resume = (nbBlancs ? ` <span class="tag-blancs resume-mode">📝 ${nbBlancs} blanc${nbBlancs > 1 ? 's' : ''}</span>` : '') + (nbPrepa ? ` <span class="tag-prepa resume-mode">🎯 ${nbPrepa} prépa</span>` : '');
  return `
  ${(() => { blocSeance.ajout = ajoutADroite && categorie(s.type) === 'lecon' && !estMoniteur() && n < cap; return ''; })()}
  ${(() => { const fini = !s.annule && finiePlanning(s.date, s.fin); blocSeance.etat = !fini ? '' : n && s.eleves.some((q) => q.statut === 'prevu') ? 'a-noter' : s.date === todayISO() ? 'passee' : ''; return ''; })()}
  <div class="ag-bloc ${blocSeance.etat} ${s.type} ${s.annule ? 'annule' : ''} ${s.eleves.some((q) => q.eleveId === UI.eleveSel) ? 'contient-sel' : ''} ${blocSeance.ajout ? 'avec-ajout' : ''} ${categorie(s.type) === 'lecon' && n < cap && !estMoniteur() ? 'a-place' : ''}" style="top:${top + 1}px;height:${height}px" data-action="editSeance" data-id="${s.id}">
    <div class="ag-bloc-top"><span class="ag-type"><i>${ICONE_TYPE[baseDe(s.type)] || '🏍️'}</i><span>${isExam(s.type) && d0 !== s.debut ? `<span class="ag-rdvh">RDV ${d0}</span> · 🎓 ${s.debut}` : s.debut}<span class="ag-nomtype"> · ${isExam(s.type) ? (d0 !== s.debut ? '' : '🎓 ') + TYPES[s.type].label : TYPES[s.type].short}</span></span>${resume}</span>${placesRonds(n, isExam(s.type) ? placesAffichees(s) : cap)}</div>
    ${s.annule ? `<div class="ag-annule">🚫 ANNULÉ ${esc(s.annule.par ? 'par la ' + s.annule.par : '')}</div>` : ''}
    <div class="ag-els ${isExam(s.type) || nbBlancs || nbPrepa || nbEval || s.eleves.some((p) => horaireP(s, p).partiel) ? 'en-lignes' : ''}">${noms}</div>
    ${isExam(s.type) && !s.annule && n < placesAffichees(s) ? `<div class="ag-libre">${placesAffichees(s) - n} place${placesAffichees(s) - n > 1 ? 's' : ''} à attribuer</div>` : ''}
    ${isExam(s.type) && s.lieu ? `<div class="ag-lieu">📍 ${esc(s.lieu)}</div>` : ''}
    ${isExam(s.type) && byId('agences', s.agenceRdv) ? `<div class="ag-rdv" style="--a:${esc(byId('agences', s.agenceRdv).couleur || '#94a3b8')}" title="Places réservées sur le compte RdvPermis de cette auto-école">🎫 RdvPermis ${esc(byId('agences', s.agenceRdv).nom)}</div>` : ''}
    ${blocSeance.ajout ? colonneAjout(s, n, n + 1).replace(/class="ag-ajout" style="[^"]*"/, 'class="ag-ajout a-droite"') : ''}
    ${blocSeance.etat === 'a-noter' ? etiquetteANoter : ''}
  </div>`;
}

// Une case par élève, côte à côte ; chaque case a la hauteur de SON horaire (ex. évaluation d'1 h dans un plateau de 2 h)
function blocCoteACote(s, top, height, cap, etroit) {
  const n = s.eleves.length;
  const libre = false; // plus de colonne « + » en pointillés : on planifie dans la bande libre à droite (comme Google Agenda)
  // élèves qui ne se chevauchent pas (ex. 10h-12h puis 12h-14h) : l'un sous l'autre dans la même colonne
  const voieEl = []; const finsVoies = [];
  s.eleves.map((p, i) => ({ i, d: toMin(horaireP(s, p).debut), f: toMin(horaireP(s, p).fin) }))
    .sort((a, b) => a.d - b.d || b.f - a.f || a.i - b.i)
    .forEach((x) => { let v = finsVoies.findIndex((fin) => fin <= x.d); if (v < 0) { v = finsVoies.length; finsVoies.push(x.f); } else finsVoies[v] = x.f; voieEl[x.i] = v; });
  const lanes = Math.max(1, finsVoies.length) + (libre ? 1 : 0);
  const MOTS = { blanc: '📝 Ex. blanc', prepa: '🎯 Prépa', evaluation: '🧭 Éval', offerte: '🎁 Offerte' };
  const cartes = s.eleves.map((p, i) => {
    const e = byId('eleves', p.eleveId);
    const a = agenceDe(e);
    const hz = horaireP(s, p);
    const m = modeP(s, p);
    const barre = p.statut === 'absent' || p.statut === 'excuse';
    const res = ['valide', 'admis'].includes(p.statut) ? ' ✅' : ['nonvalide', 'ajourne'].includes(p.statut) ? ' ❌' : p.statut === 'nonexam' ? ' ⛔' : '';
    const t = ((toMin(hz.debut) - toMin(s.debut)) / 30) * ROW_H;
    const h = Math.max(ROW_H, ((toMin(hz.fin) - toMin(hz.debut)) / 30) * ROW_H) - 3;
    const etat = finiePlanning(s.date, hz.fin) ? (p.statut === 'prevu' ? 'a-noter' : s.date === todayISO() ? 'passee' : '') : ''; // grisé : seulement aujourd'hui
    if (isExam(s.type)) {
      return `<div class="ag-carte exam ${etat} ${baseDe(s.type)} ${barre ? 'abs' : ''} ${p.eleveId === UI.eleveSel ? 'sel' : ''}" data-action="caseEleve" data-id="${s.id}" data-eid="${p.eleveId}" style="left:calc(${(voieEl[i] * 100) / lanes}% + 1px);width:calc(${100 / lanes}% - 3px);top:${t}px;height:${h}px;--a:${esc(a?.couleur || '#94a3b8')}" title="${esc(eleveNom(e))} · examen ${TYPES[s.type].label.toLowerCase()} ${s.debut}${s.lieu ? ' · ' + esc(s.lieu) : ''}">
      <div class="c-h"><i>🎓</i>${s.debut}</div>
      <div class="c-n">${nomCase(e)}${res}</div>
      <div class="c-t">Examen ${baseDe(s.type) === 'plateau' ? 'plateau' : 'circu'}</div>
      ${s.lieu && !etroit ? `<div class="c-lieu">📍 ${esc(s.lieu)}</div>` : ''}
      ${etat === 'a-noter' ? etiquetteANoter : ''}
    </div>`;
    }
    return `<div class="ag-carte ${etat} ${baseDe(s.type)} ${m} ${barre ? 'abs' : ''} ${p.eleveId === UI.eleveSel ? 'sel' : ''}" data-action="caseEleve" data-id="${s.id}" data-eid="${p.eleveId}" style="left:calc(${(voieEl[i] * 100) / lanes}% + 1px);width:calc(${100 / lanes}% - 3px);top:${t}px;height:${h}px;--a:${esc(a?.couleur || '#94a3b8')}" title="${esc(eleveNom(e))} · ${hz.debut}–${hz.fin}${e?.postit ? ' · 📌 ' + esc(e.postit) : ''}">
      <div class="c-h"><i>${ICONE_TYPE[baseDe(s.type)] || '🏍️'}</i>${hz.partiel ? `${heureCourte(hz.debut)}-${heureCourte(hz.fin)}` : hz.debut}</div>
      <div class="c-n">${vehiculeP(p) === 'scooter' ? '<span class="scoot" title="Maxi scooter">🛵</span>' : ''}${nomCase(e)}${res}</div>
      ${etiquetteJx(s, p.eleveId)}
      ${MOTS[m] ? `<div class="c-t">${etroit ? MOTS[m].split(' ')[0] : MOTS[m]}</div>` : ''}
      ${etat === 'a-noter' ? etiquetteANoter : ''}
    </div>`;
  }).join('');
  return `
  <div class="ag-bloc ag-cote ${etroit ? 'etroit' : ''} ${n < cap && !estMoniteur() ? 'a-place' : ''} ${s.type} ${s.eleves.some((q) => q.eleveId === UI.eleveSel) ? 'contient-sel' : ''}" style="top:${top + 1}px;height:${height}px" data-action="editSeance" data-id="${s.id}" title="${TYPES[s.type].label} ${s.debut}–${s.fin} · ${n}/${cap}">
    ${cartes}${libre ? colonneAjout(s, n, lanes) : n < cap ? `<span class="c-places">+${cap - n}</span>` : ''}
  </div>`;
}

// Colonne libre : une case par demi-heure ; un clic ajoute un élève à partir de cette heure (1 h par défaut)
function colonneAjout(s, n, lanes) {
  const d0 = toMin(s.debut), tot = toMin(s.fin) - d0;
  let cases = '';
  for (let dec = 0; dec < tot; dec += 30) {
    cases += `<div class="aj-case" style="top:${(dec / 30) * ROW_H}px;height:${ROW_H}px" data-action="ajoutCreneau" data-id="${s.id}" data-dec="${dec}" title="Ajouter un élève à ${fromMin(d0 + dec)}"><span>＋ ${heureCourte(fromMin(d0 + dec))}</span></div>`;
  }
  return `<div class="ag-ajout" style="left:calc(${(n * 100) / lanes}% + 1px);width:calc(${100 / lanes}% - 3px)">
    <span class="aj-places">＋ ${capDe(s) - n} place${capDe(s) - n > 1 ? 's' : ''}</span>${cases}</div>`;
}

/* ---------------------------------------------------------------------
   DÉPLACER UNE LEÇON EN LA FAISANT GLISSER (souris, doigt, stylet)
   Souris : on attrape la leçon et on la lâche ailleurs (jour, heure, moniteur).
   Tablette / téléphone : appui d'un instant sur la leçon, puis on glisse
   (un glissé rapide fait toujours défiler le planning).
   Les règles habituelles sont vérifiées (moniteur ou élève déjà pris…).
   --------------------------------------------------------------------- */
const GLISSE = { pret: null, actif: null, ignorerClic: false };
const PAS_MIN = 15; // on aligne sur le quart d'heure

function colonneSous(x, y) {
  for (const el of document.elementsFromPoint(x, y)) if (el.classList && el.classList.contains('ag-col')) return el;
  return null;
}
function commencerGlisse(g) {
  const s = byId('seances', g.id); if (!s) return;
  const r = g.el.getBoundingClientRect();
  g.seance = s;
  g.p = g.eid ? s.eleves.find((q) => q.eleveId === g.eid) : null;
  if (g.p) { // on déplace seulement cet élève
    const hz = horaireP(s, g.p);
    g.dureeMin = toMin(hz.fin) - toMin(hz.debut);
    g.decalY = g.y0 - (r.top + ((toMin(hz.debut) - toMin(s.debut)) / 30) * ROW_H);
    g.origine = g.el.querySelector(`[data-eid="${g.eid}"]`) || g.el;
  } else {
    g.dureeMin = toMin(s.fin) - toMin(s.debut);
    g.decalY = g.y0 - (r.top + ((toMin(s.debut) - toMin(debutPlanning(s))) / 30) * ROW_H);
    g.origine = g.el;
  }
  g.origine.classList.add('glisse-origine');
  const fantome = document.createElement('div');
  fantome.className = 'ag-fantome';
  fantome.style.height = ((g.dureeMin / 30) * ROW_H - 2) + 'px';
  g.fantome = fantome;
  GLISSE.actif = g;
  document.body.classList.add('glisse-en-cours');
  if (navigator.vibrate && g.tactile) try { navigator.vibrate(15); } catch (e) { /* */ }
  bougerGlisse(g.x0, g.y0);
}
function bougerGlisse(x, y) {
  const g = GLISSE.actif; if (!g) return;
  // défilement automatique près des bords
  const wrap = $('#agenda');
  if (wrap) {
    const r = wrap.getBoundingClientRect();
    if (x < r.left + 50) wrap.scrollLeft -= 14; else if (x > r.right - 40) wrap.scrollLeft += 14;
  }
  if (y < 60) window.scrollBy(0, -14); else if (y > window.innerHeight - 50) window.scrollBy(0, 14);
  const col = colonneSous(x, y);
  if (!col) { g.cible = null; g.fantome.remove(); return; }
  const hMin = toMin(DB.settings.heureMin), hMax = toMin(DB.settings.heureMax);
  const haut = y - g.decalY - col.getBoundingClientRect().top;
  let debut = hMin + Math.round(((haut / ROW_H) * 30) / PAS_MIN) * PAS_MIN;
  debut = Math.max(hMin, Math.min(debut, hMax - g.dureeMin));
  const essai = Object.assign({}, g.seance, { date: col.dataset.date, moniteurId: col.dataset.mon, debut: fromMin(debut), fin: fromMin(debut + g.dureeMin) });
  if (g.p) {
    g.cible = cibleEleve(g, essai.date, essai.moniteurId, debut, debut + g.dureeMin);
  } else {
    const { errors } = seanceConflicts(essai);
    g.cible = { date: essai.date, mon: essai.moniteurId, debut: essai.debut, fin: essai.fin, erreur: errors[0] || '' };
  }
  if (g.fantome.parentNode !== col) col.appendChild(g.fantome);
  g.fantome.style.top = (((debut - hMin) / 30) * ROW_H + 1) + 'px';
  g.fantome.classList.toggle('refus', !!g.cible.erreur);
  const mo = byId('moniteurs', essai.moniteurId);
  g.fantome.innerHTML = `${g.p ? `<b>${esc(eleveCourt(byId('eleves', g.eid)))}</b> ` : ''}<b>${essai.debut} – ${essai.fin}</b>${g.p && g.cible.lecon && !g.cible.erreur ? `<em class="ok">＋ dans la leçon ${heureCourte(g.cible.lecon.debut)}-${heureCourte(g.cible.lecon.fin)}</em>` : ''}<span>${esc(fmtDayHead(essai.date))}${DB.moniteurs.length > 1 ? ' · ' + esc(moniteurNom(mo)) : ''}</span>${g.cible.erreur ? `<em>⛔ ${esc(g.cible.erreur)}</em>` : ''}`;
}
// Où atterrit un élève qu'on sort de sa leçon : dans la leçon qui est là (s'il y a de la place),
// à un autre horaire dans sa propre leçon, ou dans une nouvelle leçon du même type
function cibleEleve(g, date, mon, a, b) {
  const src = g.seance;
  const np = Object.assign({}, g.p); delete np.dec; delete np.dur; delete np.horaireAuto;
  const sous = DB.seances.filter((x) => x.date === date && x.moniteurId === mon && toMin(x.debut) < b && a < toMin(x.fin));
  const l = sous.length === 1 && categorie(sous[0].type) === 'lecon' ? sous[0] : null;
  const seul = src.eleves.length === 1; // seul dans sa leçon : sa leçon part avec lui
  if (l && l !== src && categorie(src.type) === 'lecon' && baseDe(l.type) !== baseDe(src.type)) {
    return { date, mon, debut: fromMin(a), fin: fromMin(b), lecon: l, np, erreur: `Cette leçon est en ${TYPES[l.type].label.toLowerCase()} et ${eleveCourt(byId('eleves', g.eid))} est en ${TYPES[src.type].label.toLowerCase()} : on ne mélange pas les deux.` };
  }
  let essai;
  if (!l && seul) {
    essai = Object.assign({}, src, { date, moniteurId: mon, debut: fromMin(a), fin: fromMin(b), eleves: [np] });
  } else if (l) {
    const d0 = toMin(l.debut), tot = toMin(l.fin) - d0;
    const dec = Math.max(0, a - d0), dur = Math.min(tot - dec, b - Math.max(a, d0));
    if (!(dec === 0 && dur >= tot)) { np.dec = dec; np.dur = dur; }
    essai = Object.assign({}, l, { eleves: (l === src ? l.eleves.filter((q) => q !== g.p) : l.eleves).concat([np]) });
  } else {
    essai = { type: src.type, date, moniteurId: mon, debut: fromMin(a), fin: fromMin(b), lieu: '', eleves: [np] };
  }
  // vérification sans compter l'élève dans sa leçon de départ
  const i = src.eleves.indexOf(g.p);
  let errors;
  const toutes = DB.seances;
  src.eleves.splice(i, 1);
  if (seul && l !== src) DB.seances = toutes.filter((x) => x !== src); // sa leçon, vide, ne gêne plus
  try { errors = seanceConflicts(essai).errors; } finally { DB.seances = toutes; src.eleves.splice(i, 0, g.p); }
  const pareil = (l === src && (np.dec ?? null) === (g.p.dec ?? null) && (np.dur ?? null) === (g.p.dur ?? null))
    || (!l && seul && date === src.date && mon === src.moniteurId && fromMin(a) === src.debut);
  return { date, mon, debut: fromMin(a), fin: fromMin(b), lecon: l, np, essai, pareil, erreur: errors[0] || '' };
}
function poserEleve(g, c) {
  if (c.pareil) return;
  if (c.erreur) return toast(c.erreur, true);
  const src = g.seance, e = byId('eleves', g.eid);
  if (!c.lecon && src.eleves.length === 1) { // seul dans sa leçon, posé sur un créneau libre : on déplace sa leçon
    GLISSE.annuler = { id: src.id, avant: { date: src.date, moniteurId: src.moniteurId, debut: src.debut, fin: src.fin, eleves: src.eleves.map((q) => ({ ...q })) } };
    Object.assign(src, { date: c.date, moniteurId: c.mon, debut: c.debut, fin: c.fin, eleves: [c.np] });
    save(); render();
    return toastAnnuler(`✅ Déplacée : ${fmtDayHead(c.date)} ${c.debut} – ${c.fin}${DB.moniteurs.length > 1 ? ' · ' + moniteurNom(byId('moniteurs', c.mon)) : ''}`);
  }
  const avant = DB.seances.map((x) => ({ id: x.id, eleves: x.eleves.map((q) => ({ ...q })) }));
  src.eleves = src.eleves.filter((q) => q !== g.p);
  let nouvelle = null;
  if (c.lecon) c.lecon.eleves = c.lecon === src ? src.eleves.concat([c.np]) : c.lecon.eleves.concat([c.np]);
  else { nouvelle = Object.assign({ id: uid() }, c.essai); DB.seances.push(nouvelle); }
  const supprimee = !src.eleves.length ? src : null; // leçon vide : on l'enlève
  if (supprimee) DB.seances = DB.seances.filter((x) => x !== src);
  GLISSE.annuler = { eleve: true, avant, nouvelle: nouvelle && nouvelle.id, supprimee };
  save(); render();
  const h = c.lecon ? horaireP(c.lecon, c.np) : { debut: c.debut, fin: c.fin };
  toastAnnuler(`✅ ${eleveNom(e)} : ${fmtDayHead(c.date)} ${h.debut} – ${h.fin}${c.lecon && c.lecon !== src ? ' (ajouté dans la leçon)' : ''}`, e.id);
}
function finirGlisse(annule) {
  const g = GLISSE.actif;
  GLISSE.actif = null; GLISSE.pret = null;
  document.body.classList.remove('glisse-en-cours');
  if (!g) return;
  g.fantome.remove(); (g.origine || g.el).classList.remove('glisse-origine');
  GLISSE.ignorerClic = true; setTimeout(() => { GLISSE.ignorerClic = false; }, 350);
  const c = g.cible, s = g.seance;
  if (annule || !c) return;
  if (g.p) return poserEleve(g, c);
  if (c.date === s.date && c.mon === s.moniteurId && c.debut === s.debut) return;
  if (c.erreur) return toast(c.erreur, true);
  const avant = { date: s.date, moniteurId: s.moniteurId, debut: s.debut, fin: s.fin, rdvHeure: s.rdvHeure };
  if (s.rdvHeure) s.rdvHeure = fromMin(Math.max(0, toMin(s.rdvHeure) + toMin(c.debut) - toMin(s.debut))); // le RDV suit l'examen
  Object.assign(s, { date: c.date, moniteurId: c.mon, debut: c.debut, fin: c.fin });
  GLISSE.annuler = { id: s.id, avant };
  save(); render();
  const mo = byId('moniteurs', c.mon);
  toastAnnuler(`✅ Déplacée : ${fmtDayHead(c.date)} ${c.debut} – ${c.fin}${DB.moniteurs.length > 1 ? ' · ' + moniteurNom(mo) : ''}`);
}
// message avec un bouton « Annuler » pour revenir en arrière
function toastAnnuler(msg, eleveId) {
  const t = $('#toast');
  // nouveau RDV pour un élève : on propose tout de suite sa carte de RDV
  const carte = eleveId && byId('eleves', eleveId) && rdvNouveaux(eleveId).length
    ? ` <button class="toast-annuler toast-carte" data-action="carteRdv" data-id="${eleveId}">📇 Envoyer sa carte</button>` : '';
  t.innerHTML = `${esc(msg)} <button class="toast-annuler" data-action="annulerDeplacement">Annuler</button>${carte}`;
  t.className = 'toast'; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, carte ? 9000 : 6000);
}

// Tracé sur une leçon qui a de la place : on ouvre cette leçon et on y ajoute l'élève choisi
// (seulement sur le temps tracé si c'est une partie de la leçon, ex. 1h d'évaluation)
function rejoindreLecon(l, a, b) {
  const d0 = toMin(l.debut), tot = toMin(l.fin) - d0;
  const dec = Math.max(0, a - d0), dur = Math.min(tot - dec, b - Math.max(a, d0));
  const partiel = !(dec === 0 && dur >= tot);
  openSeance(l);
  if (UI.eleveSel && byId('eleves', UI.eleveSel)) {
    draft.eleves.push(partiel ? { eleveId: UI.eleveSel, statut: 'prevu', dec, dur } : { eleveId: UI.eleveSel, statut: 'prevu' });
  } else if (partiel) draft.nouveau = { dec, dur };
  refreshDraft();
  if (!UI.eleveSel) setTimeout(() => $('#s-search')?.focus(), 50);
}
// Colonne « + » d'une leçon : on peut y tracer l'horaire du nouvel élève (ex. 10h30 → 11h30)
// sans déplacer la leçon ; la leçon se déplace toujours en l'attrapant ailleurs (sur les élèves).
const AJOUT = { pret: null, actif: null };
function decSous(g, y) {
  const r = g.ref.getBoundingClientRect();
  return Math.max(0, Math.min(g.tot - 30, Math.floor((y - r.top) / ROW_H) * 30));
}
function marquerAjout(g, y) {
  const d = decSous(g, y);
  if (d !== g.dec0) g.bouge = true;
  g.a = Math.min(g.dec0, d); g.b = Math.max(g.dec0, d) + 30;
  g.zone.querySelectorAll('.aj-case').forEach((c) => c.classList.toggle('on', +c.dataset.dec >= g.a && +c.dataset.dec < g.b));
}
function finirAjout(annule) {
  const g = AJOUT.actif; AJOUT.actif = null; AJOUT.pret = null;
  document.body.classList.remove('glisse-en-cours');
  if (!g) return;
  g.zone.querySelectorAll('.aj-case.on').forEach((c) => c.classList.remove('on'));
  GLISSE.ignorerClic = true; setTimeout(() => { GLISSE.ignorerClic = false; }, 350);
  if (annule) return;
  const s = byId('seances', g.id); if (!s) return;
  if (UI.eleveSel && byId('eleves', UI.eleveSel) && !estMoniteur()) { // élève choisi : le créneau reste sélectionné, double-clic pour poser
    TRACE.selection = { date: s.date, mon: s.moniteurId, a: toMin(s.debut) + g.a, b: toMin(s.debut) + g.b, lecon: s.id };
    return render();
  }
  rejoindreLecon(s, toMin(s.debut) + g.a, toMin(s.debut) + g.b);
}
document.addEventListener('pointerdown', (e) => {
  if (estMoniteur() || UI.view !== 'planning' || e.button > 0) return;
  const c = e.target.closest('.aj-case'); if (!c) return;
  const s = byId('seances', c.dataset.id); if (!s) return;
  const zone = c.closest('.ag-ajout');
  const g = { id: s.id, zone, ref: zone.querySelector('.aj-case[data-dec="0"]') || c, tot: toMin(s.fin) - toMin(s.debut), dec0: +c.dataset.dec, y0: e.clientY, x0: e.clientX, tactile: e.pointerType !== 'mouse', pid: e.pointerId };
  AJOUT.pret = g;
  const demarrer = () => { if (AJOUT.pret !== g) return; AJOUT.actif = g; AJOUT.pret = null; document.body.classList.add('glisse-en-cours'); marquerAjout(g, g.y0); };
  if (g.tactile) g.minuteur = setTimeout(() => { try { zone.setPointerCapture(g.pid); } catch (err) { /* */ } demarrer(); }, 350);
  else g.demarrer = demarrer;
});
document.addEventListener('pointermove', (e) => {
  if (AJOUT.actif) { e.preventDefault(); marquerAjout(AJOUT.actif, e.clientY); return; }
  const g = AJOUT.pret; if (!g) return;
  const d = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
  if (g.tactile) { if (d > 10) { clearTimeout(g.minuteur); AJOUT.pret = null; } return; }
  if (d > 6) { g.demarrer(); marquerAjout(g, e.clientY); }
});
document.addEventListener('pointerup', () => {
  if (AJOUT.pret) { clearTimeout(AJOUT.pret.minuteur); AJOUT.pret = null; }
  if (AJOUT.actif) finirAjout(!AJOUT.actif.bouge && !AJOUT.actif.tactile);
});
document.addEventListener('pointercancel', () => {
  if (AJOUT.pret) { clearTimeout(AJOUT.pret.minuteur); AJOUT.pret = null; }
  if (AJOUT.actif) finirAjout(true);
});
document.addEventListener('touchmove', (e) => { if (AJOUT.actif) e.preventDefault(); }, { passive: false });

document.addEventListener('pointerdown', (e) => {
  if (estMoniteur() || UI.view !== 'planning' || e.button > 0) return;
  if (e.target.closest('.ag-ajout')) return; // la colonne « + » sert à ajouter un élève, pas à déplacer la leçon
  const el = e.target.closest('.ag-bloc'); if (!el) return;
  const tactile = e.pointerType !== 'mouse';
  // on attrape un élève (son nom) : seul cet élève bouge ; par l'heure en haut : toute la leçon
  const caseEl = e.target.closest('[data-eid]');
  const parHeure = e.target.closest('.ag-bloc-top'); // en-tête d'une leçon en lignes (vue semaine) : toute la leçon ; une case d'élève : lui seul
  const s0 = byId('seances', el.dataset.id);
  // leçon (plateau / circulation) : on attrape toujours l'élève, même seul dans sa leçon, pour pouvoir le mettre dans une autre leçon
  const eid = caseEl && !parHeure && s0 && (s0.eleves.length > 1 || categorie(s0.type) === 'lecon') ? caseEl.dataset.eid : null;
  GLISSE.pret = { id: el.dataset.id, el, eid, x0: e.clientX, y0: e.clientY, tactile, pid: e.pointerId };
  if (tactile) {
    GLISSE.pret.minuteur = setTimeout(() => {
      const g = GLISSE.pret; if (!g) return;
      try { el.setPointerCapture(g.pid); } catch (err) { /* */ }
      commencerGlisse(g);
    }, 380);
  }
});
document.addEventListener('pointermove', (e) => {
  if (GLISSE.actif) { e.preventDefault(); bougerGlisse(e.clientX, e.clientY); return; }
  const g = GLISSE.pret; if (!g) return;
  const d = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
  if (g.tactile) { if (d > 10) { clearTimeout(g.minuteur); GLISSE.pret = null; } return; } // le doigt fait défiler
  if (d > 6) commencerGlisse(g);
});
document.addEventListener('pointerup', () => {
  if (GLISSE.pret) clearTimeout(GLISSE.pret.minuteur);
  if (GLISSE.actif) finirGlisse(false); else GLISSE.pret = null;
});
document.addEventListener('pointercancel', () => {
  if (GLISSE.pret) clearTimeout(GLISSE.pret.minuteur);
  if (GLISSE.actif) finirGlisse(true); else GLISSE.pret = null;
});
// pendant un glissé au doigt, la page ne défile pas
document.addEventListener('touchmove', (e) => { if (GLISSE.actif) e.preventDefault(); }, { passive: false });
// pas de menu « copier » sur appui long dans le planning
document.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.agenda')) e.preventDefault(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && GLISSE.actif) finirGlisse(true); });
/* ---------------------------------------------------------------------
   CRÉER UNE LEÇON EN TRAÇANT SON CRÉNEAU
   Souris : on appuie sur une case vide et on glisse jusqu'à l'heure de fin.
   Téléphone / tablette : appui d'un instant sur une case vide, puis on glisse.
   --------------------------------------------------------------------- */
const TRACE = { pret: null, actif: null };
function heureSous(col, y) {
  const hMin = toMin(DB.settings.heureMin), hMax = toMin(DB.settings.heureMax);
  const t = hMin + Math.floor((y - col.getBoundingClientRect().top) / ROW_H) * 30;
  return Math.max(hMin, Math.min(hMax - 30, t));
}
function commencerTrace(g) {
  g.fantome = document.createElement('div');
  g.fantome.className = 'ag-fantome ag-trace';
  g.col.appendChild(g.fantome);
  TRACE.actif = g; TRACE.pret = null;
  document.body.classList.add('glisse-en-cours');
  if (navigator.vibrate && g.tactile) try { navigator.vibrate(15); } catch (err) { /* */ }
  bougerTrace(g.y0);
}
function bougerTrace(y) {
  const g = TRACE.actif; if (!g) return;
  if (y < 60) window.scrollBy(0, -14); else if (y > window.innerHeight - 50) window.scrollBy(0, 14);
  const hMin = toMin(DB.settings.heureMin);
  const t = heureSous(g.col, y);
  if (t !== g.t0) g.bouge = true;
  const a = Math.min(g.t0, t), b = Math.max(g.t0, t) + 30;
  const touches = DB.seances.filter((x) => x.date === g.col.dataset.date && x.moniteurId === g.col.dataset.mon && toMin(x.debut) < b && a < toMin(x.fin));
  // une seule leçon sous le tracé, avec de la place : on y ajoute l'élève (refus seulement si elle est complète)
  const l = touches.length === 1 && categorie(touches[0].type) === 'lecon' ? touches[0] : null;
  const rejoindre = l && placeSurCreneau(l, Math.max(a, toMin(l.debut)), Math.min(b, toMin(l.fin))) && !(UI.eleveSel && l.eleves.some((q) => q.eleveId === UI.eleveSel)) ? l : null;
  const pris = rejoindre ? null : touches[0];
  const absent = absenceSur(g.col.dataset.mon, g.col.dataset.date, a, b);
  g.creneau = { debut: a, fin: b, pris, absent, rejoindre };
  g.fantome.style.top = (((a - hMin) / 30) * ROW_H + 1) + 'px';
  g.fantome.style.height = (((b - a) / 30) * ROW_H - 2) + 'px';
  if (ABS_RAPIDE.ouvert && !estMoniteur()) { // on trace une absence
    g.fantome.style.top = (((a - hMin) / 30) * ROW_H + 1) + 'px';
    g.fantome.style.height = (((b - a) / 30) * ROW_H - 2) + 'px';
    g.fantome.classList.remove('refus'); g.fantome.classList.add('trace-abs');
    g.fantome.innerHTML = `<b>${fromMin(a)} – ${fromMin(b)}</b><span>${esc(MOTIFS_ABSENCE[ABS_RAPIDE.motif] || '')} · ${esc(moniteurNom(byId('moniteurs', g.col.dataset.mon)))}</span>`;
    return;
  }
  g.fantome.classList.toggle('refus', !!(pris || absent));
  const raison = !pris ? '' : l && !placeSurCreneau(l, Math.max(a, toMin(l.debut)), Math.min(b, toMin(l.fin))) ? `Cette leçon est complète à cette heure-là (${capDe(l)} élèves en même temps).`
    : l && UI.eleveSel && l.eleves.some((q) => q.eleveId === UI.eleveSel) ? 'Cet élève est déjà dans cette leçon.' : messageMoniteurPris(pris);
  g.fantome.innerHTML = `<b>${fromMin(a)} – ${fromMin(b)}</b><span>${fmtH((b - a) / 60)}</span>${pris ? `<em>⛔ ${esc(raison)}</em>` : absent ? `<em>⛔ ${esc(libelleAbsence(absent.a))}</em>` : rejoindre ? `<em class="ok">＋ Ajouter dans la leçon de ${esc(TYPES[l.type].label.toLowerCase())} (${heureCourte(l.debut)}-${heureCourte(l.fin)})</em>` : ''}`;
}
function finirTrace(annule) {
  const g = TRACE.actif; TRACE.actif = null; TRACE.pret = null;
  document.body.classList.remove('glisse-en-cours');
  if (!g) return;
  g.fantome.remove();
  GLISSE.ignorerClic = true; setTimeout(() => { GLISSE.ignorerClic = false; }, 350);
  if (annule || !g.creneau) return;
  if (ABS_RAPIDE.ouvert && !estMoniteur()) { // bloc absence ouvert : ces heures-là (ou la journée sur un simple clic)
    return g.bouge ? absenceDepuisPlanning(g.col.dataset.mon, g.col.dataset.date, g.creneau.debut, g.creneau.fin) : absenceDepuisPlanning(g.col.dataset.mon, g.col.dataset.date, null, null);
  }
  // appui sans glisser : comme un simple clic (durée habituelle)
  if (!g.bouge) return ACTIONS.slot({ date: g.col.dataset.date, mon: g.col.dataset.mon, t: fromMin(g.t0) });
  if (g.creneau.absent) return toast(messageAbsence(g.col.dataset.mon, g.creneau.absent), true);
  if (UI.eleveSel && byId('eleves', UI.eleveSel) && (g.creneau.rejoindre || !g.creneau.pris)) {
    TRACE.selection = { date: g.col.dataset.date, mon: g.col.dataset.mon, a: g.creneau.debut, b: g.creneau.fin, lecon: g.creneau.rejoindre ? g.creneau.rejoindre.id : null };
    return render();
  }
  if (g.creneau.rejoindre) return rejoindreLecon(g.creneau.rejoindre, g.creneau.debut, g.creneau.fin);
  if (g.creneau.pris) {
    const l = g.creneau.pris;
    return toast(categorie(l.type) === 'lecon' && l.eleves.length >= capDe(l) ? `Cette leçon est complète (${l.eleves.length}/${capDe(l)}).` : messageMoniteurPris(l), true);
  }
  openSeance({ type: 'circulation', date: g.col.dataset.date, debut: fromMin(g.creneau.debut), fin: fromMin(g.creneau.fin), moniteurId: g.col.dataset.mon, lieu: '', eleves: UI.eleveSel && byId('eleves', UI.eleveSel) ? [{ eleveId: UI.eleveSel, statut: 'prevu' }] : [] });
}
document.addEventListener('pointerdown', (e) => {
  if (estMoniteur() || UI.view !== 'planning' || e.button > 0) return;
  const slot = e.target.closest('.ag-slot'); if (!slot) return;
  const col = slot.closest('.ag-col'); if (!col) return;
  const tactile = e.pointerType !== 'mouse';
  TRACE.pret = { col, t0: toMin(slot.dataset.t), x0: e.clientX, y0: e.clientY, tactile, pid: e.pointerId };
  if (tactile) {
    TRACE.pret.minuteur = setTimeout(() => {
      const g = TRACE.pret; if (!g) return;
      try { col.setPointerCapture(g.pid); } catch (err) { /* */ }
      commencerTrace(g);
    }, 350);
  }
});
document.addEventListener('pointermove', (e) => {
  if (TRACE.actif) { e.preventDefault(); bougerTrace(e.clientY); return; }
  const g = TRACE.pret; if (!g) return;
  const d = Math.hypot(e.clientX - g.x0, e.clientY - g.y0);
  if (g.tactile) { if (d > 10) { clearTimeout(g.minuteur); TRACE.pret = null; } return; } // le doigt fait défiler
  if (d > 8) commencerTrace(g);
});
document.addEventListener('pointerup', () => {
  if (TRACE.pret) { clearTimeout(TRACE.pret.minuteur); TRACE.pret = null; }
  if (TRACE.actif) finirTrace(false);
});
document.addEventListener('pointercancel', () => {
  if (TRACE.pret) { clearTimeout(TRACE.pret.minuteur); TRACE.pret = null; }
  if (TRACE.actif) finirTrace(true);
});
document.addEventListener('touchmove', (e) => { if (TRACE.actif) e.preventDefault(); }, { passive: false });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (TRACE.actif) return finirTrace(true);
  if (TRACE.selection && UI.view === 'planning' && !document.querySelector('.modal')) { TRACE.selection = null; render(); }
});

// Petits écrans : chaque case d'un tableau reçoit le titre de sa colonne,
// pour que le tableau s'affiche en petites fiches empilées (voir styles.css).
function etiqueterTableaux(racine) {
  for (const t of racine.querySelectorAll('.table-wrap table')) {
    const titres = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    if (!titres.length) continue;
    for (const tr of t.querySelectorAll('tbody tr:not([data-lbl])')) {
      tr.setAttribute('data-lbl', '');
      [...tr.children].forEach((td, i) => { if (!td.hasAttribute('data-label')) td.setAttribute('data-label', titres[i] || ''); });
    }
  }
}
let etiquetteEnAttente = false;
new MutationObserver(() => {
  if (etiquetteEnAttente) return;
  etiquetteEnAttente = true;
  requestAnimationFrame(() => { etiquetteEnAttente = false; etiqueterTableaux(document.body); });
}).observe(document.body, { childList: true, subtree: true });

// Ouverture / fermeture d'un téléphone pliable, rotation : on redessine (hauteurs du planning, colonnes)
let largeurPrec = window.innerWidth;
window.addEventListener('resize', () => {
  requestAnimationFrame(ajusterExamens); // fenêtre réduite / agrandie : l'examen se resserre à nouveau
  if (Math.abs(window.innerWidth - largeurPrec) < 80) return;
  largeurPrec = window.innerWidth;
  renderPlusTard();
});

/* ---------------------------------------------------------------------
   CHANGER DE JOUR EN GLISSANT LE DOIGT (téléphone / tablette)
   Vers la gauche : jour (ou semaine) suivant ; vers la droite : précédent.
   Si le planning est plus large que l'écran, il défile d'abord jusqu'au bord.
   --------------------------------------------------------------------- */
const BALAYE = { debut: null };
document.addEventListener('touchstart', (e) => {
  BALAYE.debut = null;
  if (UI.view !== 'planning' || e.touches.length !== 1 || document.querySelector('.modal')) return;
  const wrap = e.target.closest && e.target.closest('#agenda'); if (!wrap) return;
  const t = e.touches[0];
  const max = wrap.scrollWidth - wrap.clientWidth;
  // le planning est-il déjà au bord ? (sinon le doigt le fait d'abord défiler)
  BALAYE.debut = { x: t.clientX, y: t.clientY, quand: Date.now(), auBordGauche: wrap.scrollLeft <= 2, auBordDroit: wrap.scrollLeft >= max - 2 };
}, { passive: true });
document.addEventListener('touchend', (e) => {
  const d = BALAYE.debut; BALAYE.debut = null;
  if (!d || GLISSE.actif || TRACE.actif || GLISSE.ignorerClic) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - d.x, dy = t.clientY - d.y;
  if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - d.quand > 800) return;
  const suivant = dx < 0;
  if (suivant ? !d.auBordDroit : !d.auBordGauche) return; // le planning défilait : pas de changement de jour
  if (suivant) ACTIONS.navNext(); else ACTIONS.navPrev();
  const a = $('#agenda');
  if (a) { a.classList.remove('arrive-droite', 'arrive-gauche'); void a.offsetWidth; a.classList.add(suivant ? 'arrive-droite' : 'arrive-gauche'); }
}, { passive: true });

// le clic qui suit un glissé n'ouvre pas la leçon
document.addEventListener('click', (e) => { if (GLISSE.ignorerClic && e.target.closest('.ag-bloc, .ag-slot')) { e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------------------------------------------------------------------
   IMPORT DES DATES D'EXAMEN (copier-coller depuis RdvPermis)
   On colle l'e-mail de confirmation / la liste des candidats :
   l'appli retrouve les élèves connus, la date, l'heure, l'épreuve et
   le centre, puis place les examens au planning après vérification.
   --------------------------------------------------------------------- */
const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MOIS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const MOIS_COURT = { janv: 1, jan: 1, fevr: 2, fev: 2, mars: 3, mar: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12 };
// Texte lu sur une photo : corrige les confusions classiques (O/0, l/1…) dans les nombres
function nettoyerOcr(t) {
  return String(t || '')
    .replace(/(?<=\d)[oO](?=\d|h|\b)/g, '0').replace(/(?<=\b|h)[oO](?=\d)/g, '0')
    .replace(/(?<=\d)[lI|](?=\d)/g, '1')
    .replace(/(\d)\s*[hH]\s*(\d{2})\b/g, '$1h$2')
    .replace(/[‘’`´]/g, "'");
}

function trouverDate(t) {
  const n = norm(t);
  let m = n.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = n.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})\b/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[2])}-${pad(m[1])}`; }
  m = n.match(/\b(\d{1,2})(?:er)?\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(\d{4})\b/);
  if (m) return `${m[3]}-${pad(MOIS[m[2]])}-${pad(m[1])}`;
  // « 15 déc. 2026 », « lun. 15 dec »
  m = n.match(/\b(\d{1,2})(?:er)?\s+(janv|jan|fevr|fev|mars|mar|avr|mai|juin|juil|aout|sept|sep|oct|nov|dec)\.?\s*(\d{4})?\b/);
  if (m) return `${m[3] || anneeProche(MOIS_COURT[m[2]], +m[1])}-${pad(MOIS_COURT[m[2]])}-${pad(m[1])}`;
  // « 15/12 » sans l'année : la prochaine fois que ce jour arrive
  m = n.match(/\b(\d{1,2})[\/.](\d{1,2})\b(?![\/.]\d)/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${anneeProche(+m[2], +m[1])}-${pad(m[2])}-${pad(m[1])}`;
  return null;
}
function anneeProche(mois, jour) {
  const auj = todayISO(), a = +auj.slice(0, 4);
  return `${a}-${pad(mois)}-${pad(jour)}` >= addDays(auj, -30) ? a : a + 1;
}
// la dernière heure de la ligne (la 1re peut venir de l'agenda à gauche de la photo)
function derniereHeure(t) {
  const ms = [...norm(t).matchAll(/(?:^|[^\d])([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)(?!\s*(?:min|mn))/g)];
  return ms.length ? `${pad(ms[ms.length - 1][1])}:${ms[ms.length - 1][2]}` : trouverHeure(t);
}
function trouverHeure(t) {
  const m = norm(t).match(/\b([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)?(?!\s*(?:min|mn))/);
  return m ? `${pad(m[1])}:${m[2] || '00'}` : null;
}
function trouverEpreuve(t) {
  const n = norm(t);
  if (/hors[\s-]+circ|plateau|\bplat\b|\bhc\b|\bpl\b|maniabilite/.test(n)) return 'exam_plateau';
  if (/circulation|\bcircu\b|\bcirc\b|\bcir\b|en circ/.test(n)) return 'exam_circulation';
  return null;
}
function trouverCentre(t) {
  for (const ligne of String(t).split('\n')) {
    const m = ligne.match(/(?:centre(?:\s+d['’]examen)?|site(?:\s+d['’]examen)?|lieu(?:\s+d['’]examen)?)\s*:\s*(.+)/i);
    if (m && m[1].trim()) return m[1].trim();
  }
  for (const ligne of String(t).split('\n')) {
    if (!/centre d['’]examen/i.test(ligne) || /epreuve|prenom|\bnom\b|heure/i.test(norm(ligne))) continue;
    const reste = ligne.replace(/.*centre d['’]examen\s*(de|d'|du)?\s*/i, '').trim();
    if (reste.length > 2) return reste;
  }
  // un centre déjà connu (examens passés) écrit quelque part
  const n = norm(t);
  const connus = [...new Set(DB.seances.filter((x) => isExam(x.type) && x.lieu).map((x) => x.lieu.trim()))];
  return connus.find((c) => c.length > 3 && n.includes(norm(c))) || null;
}
// Cherche une valeur dans la ligne de l'élève, puis de plus en plus loin autour.
function chercherAutour(lignes, i, fn, rayon = 8) {
  const v = fn(lignes[i]);
  if (v) return v;
  for (let d = 1; d <= rayon; d++) {
    for (const j of [i - d, i + d]) {
      if (j < 0 || j >= lignes.length) continue;
      const x = fn(lignes[j]);
      if (x) return x;
    }
  }
  return null;
}
function analyserImport(texte) {
  if (texte.includes(OCR_SEP.trim())) { // photo lue deux fois : la 1re lecture d'abord, la 2e ne fait que compléter
    const parts = texte.split(OCR_SEP.trim());
    let rows = [], inconnus = [];
    parts.forEach((t, k) => {
      const r = analyserImport(t);
      for (const x of r) {
        const deja = rows.find((y) => y.eleveId === x.eleveId);
        if (!deja) rows.push(x);
        else for (const c of ['lieu', 'date']) if (!deja[c] && x[c]) deja[c] = x[c]; // une autre lecture complète ce qui manque
      }
      for (const x of importInconnus) if (!inconnus.some((y) => y.cle === x.cle || memeNomLu(y.cle, x.cle))) inconnus.push(x);
    });
    // même date, même heure, même épreuve : c'est le même examen, donc le même centre
    for (const r of rows) if (!r.lieu) r.lieu = rows.find((y) => y.lieu && y.date === r.date && y.debut === r.debut && y.type === r.type)?.lieu || '';
    importInconnus = inconnus.filter((x) => !rows.some((r) => norm(eleveNom(byId('eleves', r.eleveId))).split(' ').every((m) => x.cle.includes(m))));
    return rows;
  }
  texte = nettoyerOcr(texte);
  const lignes = texte.split(/\r?\n/);
  const lignesN = lignes.map((l) => norm(l).replace(/[-‐–]/g, ' '));
  const global = { date: trouverDate(texte), heure: trouverHeure(texte), type: trouverEpreuve(texte), lieu: trouverCentre(texte) };
  // Liste en tableau (copiée depuis une page web ou un tableur) : repère la colonne « Centre / Lieu / Site »
  const SEP = /\t|;|\||\s{2,}/;
  let colCentre = -1;
  for (const ln of lignesN) {
    const cells = ln.split(SEP).map((c) => c.trim());
    if (cells.length < 3) continue;
    const k = cells.findIndex((c) => /^(centre|lieu|site)/.test(c));
    if (k >= 0) { colCentre = k; break; }
  }
  const centreColonne = (i) => {
    if (colCentre < 0) return null;
    const cells = lignes[i].split(SEP).map((c) => c.trim());
    return cells.length > colCentre && cells[colCentre] ? cells[colCentre] : null;
  };
  const motExact = (txt, w) => w && new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(txt);
  // tolère 1 lettre fausse (2 pour les noms longs) : la photo peut lire « BERNAPD » pour « BERNARD »
  const distance = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 9; const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  const mots = (txt) => txt.split(/[^a-z]+/).filter((x) => x.length > 1);
  const mot = (txt, w) => { if (!w) return false; if (motExact(txt, w)) return true; if (w.length < 5) return false; const tol = w.length >= 8 ? 2 : 1; return w.split(/\s+/).every((p) => p.length < 3 || mots(txt).some((x) => distance(x, p) <= (p.length >= 8 ? tol : 1))); };
  const centreLigne = (i, nomsAEnlever) => {
    if (/inspecteur|\b\d{9,}\b/i.test(lignes[i])) return null; // ligne RdvPermis : le centre est dans le titre, pas sur la ligne
    let t = ' ' + norm(lignes[i]).replace(/[-‐–]/g, ' ') + ' ';
    t = t.replace(/\b\d{1,4}[\/.-]\d{1,2}([\/.-]\d{2,4})?\b/g, ' ').replace(/\b\d{1,2}\s*(h|:)\s*\d{0,2}\b/g, ' ')
      .replace(/hors[\s-]+circulation|circulation|plateau|\bhc\b|\bcircu?\b|\bcir\b|\bplat\b|\bcategorie\b|\ba2\b|\ba1\b|\bam\b|\binspecteur\s*\d*|\b\d{3,}\b|[^a-z0-9' -]/g, ' ')
      .replace(/(^|\s)[a-z](?=\s|$)/g, ' ');
    for (const w of nomsAEnlever) if (w) t = t.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), ' ');
    t = t.replace(/[|;,()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length < 3 || !/[a-z]{4,}/.test(t) || /^(date|heure|nom|prenom|epreuve|centre|groupe|candidat)/.test(t)) return null;
    // on reprend l'écriture d'origine (majuscules, accents)
    const brut = lignes[i].split(/\s{2,}|\t|\|/).map((c) => c.trim()).find((c) => norm(c).includes(t.split(' ')[0]));
    return (brut && norm(brut).length <= t.length + 4 ? brut : t.toUpperCase()).trim();
  };
  // titre de tableau RdvPermis : « TREMBLAY A CIRCU 32 », même mal lu (« | Tremblay À CIRCU 32 », « TREMBLAY 4 CIRCU »…)
  const BRUIT = /^(mes|examens?|programmes?|groupe|de|permis|date|a|b|ce|le|la|les|centre|d|du)$/;
  const lireTitre = (ligne) => {
    // la photo colle parfois des bouts de l'écran voisin au titre (« nel    TREMBLAY A CIRCU 32 ») : on garde le morceau du titre
    const morceaux = String(ligne).split(/\s{3,}|\t|\|/).filter((x) => x.trim());
    if (morceaux.length > 1) { for (const mc of morceaux) { const t = lireTitre(mc); if (t) return t; } }
    ligne = String(ligne).replace(/^\s*\d{1,2}:\d{2}\s+/, ''); // heure de l'agenda collée devant
    if (/\d{1,2}\s*[:h]\s*\d{2}|\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}|\d{9,}/.test(ligne)) return null; // un titre n'a ni heure, ni date, ni n° de dossier
    const n = norm(ligne).replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
    const m = n.match(/([a-z][a-z' -]*?[a-z])\s+(?:a|a1|a2|am|4|b|be|c|ce)\s+(circu\w*|circ\w*|cir|hc|hors\w*|plat\w*)\b/)
      || n.match(/([a-z][a-z' -]*?[a-z])\s+(?:a2?|am)?(circu\w*|hors\s+circ\w*|plat\w*)\s*\d{1,3}\b/);
    if (!m) return null;
    const mots = m[1].split(' ').filter((w) => w && !BRUIT.test(w));
    if (!mots.length || /inspecteur|candidat|dossier/.test(m[1])) return null;
    return { lieu: mots.slice(-4).join(' ').toUpperCase(), type: trouverEpreuve(m[2]) };
  };
  const titreAuDessus = (i) => { for (let j = i; j >= 0 && j >= i - 40; j--) { const t = lireTitre(lignes[j]); if (t) return t; } return null; };
  const rows = [];
  // Lignes du tableau RdvPermis : « A CIR. Inspecteur 156 15:00 TOUIL TAHA-YASSINE 240193103613 ».
  // L'heure prise est celle juste avant le nom (pas les heures de l'agenda à gauche de la photo).
  const structure = [];
  lignes.forEach((l, i) => {
    const m = l.match(/(?:^|[^\d])([01]?\d|2[0-3])\s*[:hH.]\s*([0-5]\d)\s+([A-Za-zÀ-ÿ'’][A-Za-zÀ-ÿ0-9'’\- ]{2,}?)\s*[|]?\s+[|]?\s*\d{9,13}\b/);
    if (!m) return;
    // chiffres lus dans un nom (« DIALL0 ») : ce sont des lettres
    const nomLu = m[3].replace(/\S+/g, (w) => (/[A-Za-zÀ-ÿ]/.test(w) ? w.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B') : '')).replace(/\s+/g, ' ').trim();
    if (nomLu.split(' ').filter((w) => w.length > 1).length < 2 || /inspecteur|candidat|dossier/i.test(nomLu)) return;
    const titre = titreAuDessus(i);
    const lieuLu = titre?.lieu || centreColonne(i) || global.lieu || '';
    structure.push({ i, nomLu, debut: `${pad(m[1])}:${m[2]}`, type: trouverEpreuve(l.slice(0, m.index + 1)) || titre?.type || global.type || 'exam_plateau',
      date: chercherAutour(lignes, i, trouverDate, 40) || global.date || '', lieuLu, lieu: centreRetenu(lieuLu) });
  });
  const dejaLues = new Set(structure.map((x) => x.i));
  for (const x of structure) {
    const e = eleveDepuisNomLu(x.nomLu);
    if (e) rows.push({ ligne: x.i, eleveId: e.id, nomLu: x.nomLu, type: x.type, date: x.date, debut: x.debut, lieu: x.lieu, lieuLu: x.lieuLu });
  }
  for (const e of DB.eleves.filter((x) => x.statut !== 'abandon')) {
    const nom = norm(e.nom).replace(/[-‐–]/g, ' ').replace(/\s+/g, ' ').trim();
    const prenom = norm(e.prenom).replace(/[-‐–]/g, ' ').replace(/\s+/g, ' ').trim();
    lignesN.forEach((ln, i) => {
      if (dejaLues.has(i)) return; // ligne RdvPermis déjà traitée (élève trouvé ou non)
      // nom + prénom sur la même ligne, ou sur deux lignes qui se suivent (« Nom : … » / « Prénom : … »)
      const ok = (mot(ln, nom) && mot(ln, prenom)) || (mot(ln, nom) && mot(lignesN[i + 1] || '', prenom));
      if (!ok) return;
      rows.push({
        ligne: i,
        eleveId: e.id,
        type: chercherAutour(lignes, i, trouverEpreuve) || global.type || 'exam_plateau',
        date: chercherAutour(lignes, i, trouverDate) || global.date || '',
        debut: derniereHeure(lignes[i]) || chercherAutour(lignes, i, trouverHeure, 3) || global.heure || '08:00',
        lieu: titreAuDessus(i)?.lieu || centreLigne(i, [nom, prenom]) || centreColonne(i) || chercherAutour(lignes, i, trouverCentre, 12) || global.lieu || '',
      });
    });
  }
  // dédoublonne (même élève, même épreuve, même date)
  const vus = new Set();
  const out = rows.filter((r) => { const k = `${r.eleveId}|${r.type}|${r.date}`; if (vus.has(k)) return false; vus.add(k); return true; });
  // lignes qui ressemblent à « NOM Prénom » mais qui ne sont pas des élèves de l'appli : proposées à la création
  const reconnues = new Set(rows.map((r) => r.ligne));
  const exclus = /^(nom|prenom|date|heure|centre|epreuve|categorie|candidat|rdvpermis|reservation|numero|neph|lieu|site|total|permis|examen|circulation|plateau|hors|les|des|inspecteur|groupe|dossier|certains|renseignez|vous|mes|mentions|foire)$/;
  importInconnus = [];
  for (const x of structure) {
    if (reconnues.has(x.i)) continue;
    const mots = x.nomLu.split(' ');
    const cle = cleNom(x.nomLu);
    if (importInconnus.some((y) => y.cle === cle)) continue;
    // RdvPermis écrit « NOM PRÉNOM(S) » : le 1er mot est le nom
    importInconnus.push({ cle, nomLu: x.nomLu, nom: mots[0], prenom: mots.slice(1).join(' ').replace(/-/g, ' '), type: x.type, date: x.date, debut: x.debut, lieu: x.lieu, lieuLu: x.lieuLu });
  }
  lignes.forEach((l, i) => {
    if (reconnues.has(i) || dejaLues.has(i)) return;
    // « NOM Prénom » : un mot en majuscules suivi d'un mot avec une majuscule (on saute « VILLEMOMBLE Hors… »)
    const m = [...l.matchAll(/\b([A-ZÀ-Ý][A-ZÀ-Ý'’-]{1,}(?:\s+[A-ZÀ-Ý][A-ZÀ-Ý'’-]{1,})*)\s+([A-ZÀ-Ý][a-zà-ÿ'’-]{1,}(?:[\s-]+[A-ZÀ-Ý][a-zà-ÿ'’-]{1,})*)/g)]
      .map((x) => { const nomMots = x[1].trim().split(/\s+/); return [x[0], nomMots[nomMots.length - 1], x[2]]; }) // « VILLEMOMBLE DUPUIS Karima » → DUPUIS
      .find((x) => !exclus.test(norm(x[1]).split(' ')[0]) && !exclus.test(norm(x[2]).split(' ')[0]) && !/^(hors|circulation|plateau|categorie|epreuve)$/.test(norm(x[2]).split(/[\s-]/)[0]));
    let nm = m;
    if (!nm) { // tout en majuscules entre l'heure et le n° de dossier
      const r = l.match(/\b\d{1,2}[:h]\d{2}\b\s+(.+?)\s+\d{9,}\b/);
      const mots = r ? r[1].replace(/[|]/g, ' ').trim().split(/\s+/).filter((w) => /^[A-ZÀ-Ý'’-]{2,}$/.test(w)) : [];
      if (mots.length >= 2) nm = [r[1], mots[0], mots.slice(1).join(' ')];
    }
    if (!nm) return;
    const m2 = nm;
    const cle = norm(m2[1] + ' ' + m2[2]).replace(/-/g, ' ');
    if (importInconnus.some((x) => x.cle === cle)) return;
    importInconnus.push({ cle, nom: m2[1].trim(), prenom: m2[2].trim().replace(/-/g, ' '), type: trouverEpreuve(l) || titreAuDessus(i)?.type || chercherAutour(lignes, i, trouverEpreuve) || global.type || 'exam_plateau', date: chercherAutour(lignes, i, trouverDate) || global.date || '', debut: derniereHeure(l) || chercherAutour(lignes, i, trouverHeure) || global.heure || '08:00', lieu: titreAuDessus(i)?.lieu || centreLigne(i, [norm(m2[1]), norm(m2[2])]) || centreColonne(i) || chercherAutour(lignes, i, trouverCentre, 12) || global.lieu || '' });
  });
  return out;
}

let importRows = [];
let importInconnus = [];
// Distance d'édition (lettres mal lues sur une photo)
function levenshtein(a, b) {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > 3) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
// deux lectures du même nom (« TOUIL » / « TOUlL ») : mêmes mots à une lettre près
const memeNomLu = (a, b) => { const x = motsLus(a), y = motsLus(b); return x.length === y.length && x.every((w, k) => levenshtein(w, y[k]) <= 1); };
const motsLus = (t) => cleNom(t).split(' ').filter((w) => w.length > 1);
const motProche = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && levenshtein(a, b) <= (Math.min(a.length, b.length) >= 8 ? 2 : 1));
// Note de ressemblance entre un nom lu et un élève : le nom de famille doit y être, plus au moins un prénom
function noteEleve(nomLu, e) {
  const lus = motsLus(nomLu); if (!lus.length) return 0;
  const nom = motsLus(e.nom), pre = motsLus(e.prenom);
  if (!nom.length) return 0;
  const vu = (w) => lus.some((x) => motProche(x, w));
  const exact = (w) => lus.includes(w);
  if (!nom.every(vu)) {
    // nom collé (« BENALI » / « BEN ALI ») ?
    if (!lus.some((x) => motProche(x, nom.join('')))) return 0;
  }
  const preVus = pre.filter(vu).length;
  if (pre.length && !preVus) return 0;
  // RdvPermis écrit « NOM Prénoms » : le nom (ou le prénom, si la fiche est inversée) est en tête
  if (lus.length > 1 && !motProche(lus[0], nom[0]) && !motProche(lus[0], nom.join('')) && !(pre.length && motProche(lus[0], pre[0]))) return 0;
  return nom.filter(exact).length * 3 + nom.length + preVus * 2 + pre.filter(exact).length - (lus.length - nom.length - preVus) * 0.5;
}
function eleveDepuisNomLu(nomLu) {
  const alias = (DB.settings.aliasNoms || {})[cleNom(nomLu)];
  if (alias && byId('eleves', alias)) return byId('eleves', alias);
  let best = null, note = 0, egalite = false;
  for (const e of DB.eleves) {
    if (e.statut === 'abandon') continue;
    const n = noteEleve(nomLu, e);
    if (n > note) { best = e; note = n; egalite = false; } else if (n && n === note) egalite = true;
  }
  return egalite ? null : best; // deux élèves aussi probables : on laisse choisir
}
function suggestionsNomLu(nomLu, n = 5) {
  const lus = motsLus(nomLu);
  const score = (e) => { const ws = motsLus(e.nom + ' ' + e.prenom); let t = 0; for (const x of lus) { const d = Math.min(...ws.map((w) => levenshtein(x, w))); if (d <= 2) t += 3 - d; } return t; };
  return DB.eleves.map((e) => [e, score(e)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
}
function retenirNomLu(nomLu, eleveId) {
  if (!nomLu || !eleveId) return;
  (DB.settings.aliasNoms || (DB.settings.aliasNoms = {}))[cleNom(nomLu)] = eleveId; save();
}
// Centre : RdvPermis écrit « TREMBLAY A CIRCU 32 » ; on retient le nom que vous préférez
const centreRetenu = (lu) => (lu && (DB.settings.aliasCentres || {})[cleNom(lu)]) || lu || '';
function retenirCentre(lu, choisi) {
  if (!lu || !choisi || cleNom(lu) === cleNom(choisi)) return;
  (DB.settings.aliasCentres || (DB.settings.aliasCentres = {}))[cleNom(lu)] = choisi;
}
// Noms « bidon » mis sur RdvPermis pour garder une place : l'appli s'en souvient et n'en fait pas des élèves
const cleNom = (t) => norm(t).replace(/[-'’]/g, ' ').replace(/\s+/g, ' ').trim();
const nomsBlocage = () => DB.settings.nomsBlocage || (DB.settings.nomsBlocage = []);
function estNomBlocage(nom) {
  const mots = cleNom(nom).split(' ').filter(Boolean); if (!mots.length) return false;
  return nomsBlocage().some((b) => { const bm = b.split(' '); return bm.every((m) => mots.includes(m)) || mots.every((m) => bm.includes(m)); });
}
function retenirBlocage(nom) { const k = cleNom(nom); if (k && !nomsBlocage().includes(k)) { nomsBlocage().push(k); save(); } }
// après lecture : les noms de blocage deviennent des « places bloquées »
function appliquerBlocages() {
  for (const r of importRows) { const e = byId('eleves', r.eleveId); if (e && (estNomBlocage(e.nom + ' ' + e.prenom) || (r.nomLu && estNomBlocage(r.nomLu)))) { r.bloc = true; r.nomLu = e.nom.toUpperCase() + ' ' + e.prenom; r.eleveId = ''; } }
  importInconnus = importInconnus.filter((x) => {
    if (!estNomBlocage(x.nom + ' ' + x.prenom)) return true;
    importRows.push({ eleveId: '', bloc: true, nomLu: x.nomLu || x.nom + ' ' + x.prenom, type: x.type, date: x.date, debut: x.debut, lieu: x.lieu, lieuLu: x.lieuLu });
    return false;
  });
}
let importTexte = '';

// Lire le texte d'une photo (OCR, sur l'appareil : l'image n'est envoyée nulle part)
function chargerScript(src) {
  return new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = () => ko(new Error('chargement impossible')); document.head.appendChild(sc); });
}
// Photo agrandie, en gris, plus contrastée : beaucoup plus facile à lire
const OCR_SEP = '\n——— 2e lecture ———\n';
async function preparerImage(fichier) {
  try {
    const bmp = await createImageBitmap(fichier);
    const k = Math.min(3, Math.max(1, 2400 / Math.max(bmp.width, bmp.height)));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    let somme = 0; for (let i = 0; i < d.length; i += 4) somme += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const moy = somme / (d.length / 4);
    for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; const v = Math.max(0, Math.min(255, (y - moy) * 1.3 + 165)); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(img, 0, 0);
    return c;
  } catch (e) { return fichier; }
}
async function lireTexteImage(fichier, progression) {
  if (!window.Tesseract) await chargerScript('vendor/tesseract/tesseract.min.js');
  const base = new URL('vendor/tesseract/', location.href).href;
  const worker = await Tesseract.createWorker('fra', 1, {
    workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true,
    logger: (m) => { if (m.status === 'recognizing text' && progression) progression(Math.round((m.progress || 0) * 100)); },
  });
  try {
    // plusieurs lectures (photo telle quelle, photo nettoyée, autre découpage) : la 1re compte, les autres complètent
    const nette = await preparerImage(fichier);
    const textes = [];
    for (const [img, psm] of [[fichier, '4'], [nette, '4'], [nette, '3'], [fichier, '3']]) {
      await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
      textes.push((await worker.recognize(img)).data.text || '');
    }
    return textes.join(OCR_SEP);
  } finally { await worker.terminate(); }
}

function openImport() {
  openModal({
    title: '📥 Importer des dates d\'examen',
    wide: true,
    body: `
      <div class="alert info small">
        Copiez l'<strong>e-mail de confirmation RdvPermis</strong> (ou la liste des candidats affichée sur RdvPermis) et collez-le ci-dessous.
        L'appli retrouve les élèves de vos agences, la date, l'heure, l'épreuve (plateau / circulation) et le centre d'examen.
        Vous pourrez tout vérifier avant l'ajout au planning.
      </div>
      <div class="imp-photo">
        <label class="btn primary">📷 Photo ou capture d'écran RdvPermis<input type="file" accept="image/*" id="imp-photo" multiple hidden></label>
        <span class="small muted">L'appli lit les noms, dates et heures sur l'image (sur votre appareil, rien n'est envoyé).</span>
      </div>
      <div id="imp-ocr" class="small" hidden></div>
      <textarea id="imp-texte" style="min-height:200px" placeholder="… ou collez ici le texte de l'e-mail ou de la liste">${esc(importTexte)}</textarea>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" data-action="importAnalyser">Analyser</button>`,
    onMount: (m) => {
      $('#imp-photo', m).addEventListener('change', async (ev) => {
        const fichiers = [...ev.target.files]; if (!fichiers.length) return;
        const etat = $('#imp-ocr'); etat.hidden = false;
        try {
          for (const [i, f] of fichiers.entries()) {
            const texte = await lireTexteImage(f, (pct) => { etat.innerHTML = `⏳ Lecture de l'image ${fichiers.length > 1 ? `${i + 1}/${fichiers.length} ` : ''}… ${pct}%`; });
            const zone = $('#imp-texte'); if (!zone) return;
            zone.value = (zone.value.trim() ? zone.value.trim() + '\n\n' : '') + texte.trim();
          }
          etat.innerHTML = '✅ Image lue. Vérifiez ensuite la liste des élèves trouvés.';
          ACTIONS.importAnalyser();
        } catch (err) {
          etat.innerHTML = `⚠️ Lecture impossible (${esc(err.message || err)}). Vous pouvez copier le texte de la photo (appui long sur la photo sur iPhone) et le coller ici.`;
        }
        ev.target.value = '';
      });
      setTimeout(() => $('#imp-texte')?.focus(), 50);
    },
  });
}

function openImportApercu() {
  const optEleves = (sel, bloc) => `<option value="">— Élève —</option><option value="__bloc__" ${bloc ? 'selected' : ''}>🔒 Place bloquée (élève à remplacer)</option>` + DB.eleves.slice().sort(triNom).map((e) => `<option value="${e.id}" ${sel === e.id ? 'selected' : ''}>${esc(e.nom.toUpperCase())} ${esc(e.prenom)} (${esc(agenceDe(e)?.nom || '')})</option>`).join('');
  openModal({
    title: '📥 Vérifier avant d\'ajouter au planning',
    wide: true,
    body: `
      ${importRows.length ? `<p class="small muted">${importRows.filter((r) => !r.bloc).length} élève(s) trouvé(s)${importRows.some((r) => r.bloc) ? ` · <b>🔒 ${importRows.filter((r) => r.bloc).length} place(s) bloquée(s)</b> : l'examen est réservé, sans élève, à remplacer plus tard` : ''}. Corrigez si besoin, puis validez.</p>`
        : '<div class="alert warn">Aucun élève reconnu dans le texte. Vérifiez que les élèves existent dans l\'appli, ou ajoutez les lignes à la main.</div>'}
      <div class="row" style="margin-bottom:10px">
        <label class="small" style="display:flex;align-items:center;gap:6px"><strong>Centre d'examen pour toutes les lignes :</strong><input id="imp-centre-tous" placeholder="ex : TREMBLAY" style="width:180px" value="${esc(importRows.length && importRows.every((r) => r.lieu === importRows[0].lieu) ? importRows[0].lieu || '' : '')}"><button type="button" class="btn small" data-action="impCentreTous">Appliquer</button></label>
        <label class="small" style="display:flex;align-items:center;gap:6px"><strong>Places RdvPermis de :</strong><select id="imp-agrdv" style="width:auto" data-on-change="impAgRdv"><option value="">— Auto-école —</option>${DB.agences.map((a) => `<option value="${a.id}" ${(UI.importAgRdv ?? agenceProbableImport()) === a.id ? 'selected' : ''}>${esc(a.nom)}</option>`).join('')}</select></label>
        <span class="small"><strong>Moniteur accompagnateur :</strong></span>
        <select id="imp-mon" style="width:auto" data-on-change="impMonTous" title="Change le moniteur de toutes les lignes">${DB.moniteurs.map((m) => `<option value="${m.id}" ${UI.importMon === m.id ? 'selected' : ''}>${esc(moniteurNom(m))}</option>`).join('')}</select>
      </div>
      <div class="table-wrap lines-table"><table>
        <thead><tr><th>Élève</th><th>Épreuve</th><th>Date</th><th>Heure</th><th>Centre d'examen</th><th>Moniteur</th><th></th></tr></thead>
        <tbody>${importRows.map((r, i) => `<tr>
          <td class="${r.bloc ? 'imp-bloc' : ''}"><select data-on-change="impEdit" data-i="${i}" data-k="eleveId">${optEleves(r.eleveId, r.bloc)}</select>${r.nomLu ? `<div class="small muted">lu : ${esc(r.nomLu)}</div>` : ''}</td>
          <td><select data-on-change="impEdit" data-i="${i}" data-k="type">
            <option value="exam_plateau" ${r.type === 'exam_plateau' ? 'selected' : ''}>Plateau</option>
            <option value="exam_circulation" ${r.type === 'exam_circulation' ? 'selected' : ''}>Circulation</option></select></td>
          <td><input type="date" data-on-change="impEdit" data-i="${i}" data-k="date" value="${esc(r.date)}"></td>
          <td><input type="time" data-on-change="impEdit" data-i="${i}" data-k="debut" value="${esc(r.debut)}" step="900"></td>
          <td><input data-on-change="impEdit" data-i="${i}" data-k="lieu" value="${esc(r.lieu)}"></td>
          <td><select data-on-change="impEdit" data-i="${i}" data-k="mon" aria-label="Moniteur accompagnateur">${DB.moniteurs.map((m) => `<option value="${m.id}" ${(r.mon || UI.importMon || DB.moniteurs[0]?.id) === m.id ? 'selected' : ''}>${esc(moniteurNom(m))}</option>`).join('')}</select></td>
          <td><button class="btn small ghost" data-action="impDel" data-i="${i}">✕</button></td>
        </tr>`).join('')}</tbody>
      </table></div>
      <button class="btn small" style="margin-top:8px" data-action="impAdd">+ Ajouter une ligne</button>
      ${importInconnus.length ? `<div class="imp-inconnus"><div class="lbl" style="margin:12px 0 4px">Noms lus, pas encore dans l'appli</div>${importInconnus.map((x, i) => `<div class="imp-inconnu"><span><b>${esc(x.nomLu || x.nom + ' ' + x.prenom)}</b> <span class="muted small">${x.type === 'exam_circulation' ? 'circulation' : 'plateau'}${x.date ? ' · ' + fmtDate(x.date) : ''} ${esc(x.debut || '')}</span></span><span class="imp-inc-btns"><select class="imp-cest" data-on-change="impCest" data-i="${i}" title="C'est un élève déjà dans l'appli (nom écrit autrement) : l'appli s'en souviendra"><option value="">C'est… ▾</option>${suggestionsNomLu(x.nomLu || x.nom + ' ' + x.prenom).map((e) => `<option value="${e.id}">⭐ ${esc(e.nom.toUpperCase())} ${esc(e.prenom)}</option>`).join('')}<option disabled>──────────</option>${DB.eleves.slice().sort(triNom).map((e) => `<option value="${e.id}">${esc(e.nom.toUpperCase())} ${esc(e.prenom)}</option>`).join('')}</select><button class="btn small" data-action="impBloc" data-i="${i}" title="Nom mis sur RdvPermis juste pour garder la place : l'appli s'en souviendra">🔒 Place à bloquer</button><button class="btn small" data-action="impCreer" data-i="${i}">+ Créer l'élève</button></span></div>`).join('')}</div>` : ''}
      ${nomsBlocage().length ? `<div class="small muted imp-noms-bloc">🔒 Noms de blocage retenus : ${nomsBlocage().map((n, i) => `<span class="chip-bloc">${esc(n.toUpperCase())} <button class="lien" data-action="impOublierBloc" data-i="${i}" title="Ce n'est plus un nom de blocage">✕</button></span>`).join(' ')}</div>` : ''}`,
    foot: `<div class="left"><button class="btn" data-action="importRetour">◀ Modifier le texte</button></div>
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" data-action="importValider">Ajouter au planning</button>`,
  });
}

// L'auto-école du compte RdvPermis : celle de la plupart des élèves de la liste
function agenceProbableImport() {
  const n = {};
  for (const r of importRows) { const a = byId('eleves', r.eleveId)?.agenceId; if (a) n[a] = (n[a] || 0) + 1; }
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
function validerImport() {
  const agRdv = $('#imp-agrdv') ? $('#imp-agrdv').value : '';
  UI.importAgRdv = agRdv;
  const monId = $('#imp-mon').value;
  UI.importMon = monId;
  for (const r of importRows) if (r.lieuLu && r.lieu) retenirCentre(r.lieuLu, r.lieu.trim());
  const tout = importRows.filter((r) => (r.eleveId || r.bloc) && r.date && r.debut);
  const rows = tout.filter((r) => r.eleveId);
  const blocs = tout.filter((r) => r.bloc);
  if (!tout.length) return toast('Rien à ajouter : vérifiez les élèves et les dates', true);
  let ajoutes = 0; let deja = 0; const erreurs = [];
  const memeCreneau = (y, r) => y.type === r.type && y.date === r.date && y.debut === r.debut && (y.mon || monId) === (r.mon || monId);
  for (const r of rows) {
    // déjà au planning pour cette épreuve ce jour-là ?
    if (DB.seances.some((s) => s.type === r.type && s.date === r.date && s.eleves.some((p) => p.eleveId === r.eleveId))) { deja++; continue; }
    // examen existant au même moment → on y ajoute l'élève ; sinon on crée le créneau
    let s = DB.seances.find((x) => x.type === r.type && x.date === r.date && x.debut === r.debut && (!r.mon || x.moniteurId === r.mon) && (!r.lieu || !x.lieu || norm(x.lieu) === norm(r.lieu)));
    const nouveau = !s;
    if (nouveau) s = { id: uid(), type: r.type, date: r.date, debut: r.debut, fin: fromMin(toMin(r.debut) + (DB.settings.dureeDefaut[r.type] || 180)), moniteurId: r.mon || monId, lieu: r.lieu, places: tout.filter((y) => memeCreneau(y, r)).length, eleves: [] };
    else if (Number(s.places) > 0 && s.eleves.length >= Number(s.places)) s.places = s.eleves.length + 1; // une place de plus prise sur RdvPermis
    const essai = { ...s, eleves: [...s.eleves, { eleveId: r.eleveId, statut: 'prevu' }] };
    const { errors } = seanceConflicts(essai);
    if (errors.length) { erreurs.push(`${eleveNom(byId('eleves', r.eleveId))} : ${errors[0]}`); continue; }
    s.eleves = essai.eleves;
    if (!s.lieu && r.lieu) s.lieu = r.lieu;
    if (agRdv && !s.agenceRdv) s.agenceRdv = agRdv;
    if (nouveau) DB.seances.push(s);
    ajoutes++;
  }
  // places bloquées : l'examen est créé (ou agrandi) avec des places libres « à attribuer »
  let bloques = 0;
  for (const r of blocs) {
    if (r.done) continue;
    const groupe = blocs.filter((y) => memeCreneau(y, r)); groupe.forEach((y) => { y.done = true; });
    let s = DB.seances.find((x) => x.type === r.type && x.date === r.date && x.debut === r.debut && x.moniteurId === (r.mon || monId) && (!r.lieu || !x.lieu || norm(x.lieu) === norm(r.lieu)));
    if (!s) {
      s = { id: uid(), type: r.type, date: r.date, debut: r.debut, fin: fromMin(toMin(r.debut) + (DB.settings.dureeDefaut[r.type] || 180)), moniteurId: r.mon || monId, lieu: r.lieu, places: 0, eleves: [] };
      const { errors } = seanceConflicts(s);
      if (errors.length) { erreurs.push(`Place bloquée du ${fmtDate(r.date)} ${r.debut} : ${errors[0]}`); continue; }
      DB.seances.push(s);
    }
    const voulu = s.eleves.length + groupe.length;
    if ((Number(s.places) || 0) < voulu) { bloques += voulu - (Number(s.places) || s.eleves.length); s.places = voulu; }
    if (!s.lieu && r.lieu) s.lieu = r.lieu;
    if (agRdv && !s.agenceRdv) s.agenceRdv = agRdv;
  }
  blocs.forEach((y) => { delete y.done; });
  save();
  if (ajoutes || bloques) {
    const premier = tout.map((r) => r.date).sort()[0];
    UI.date = premier; UI.mode = 'jour';
    go('planning');
  }
  if (erreurs.length) {
    openModal({
      title: 'Import terminé avec des alertes',
      body: `<p>${ajoutes} élève(s) ajouté(s) au planning${bloques ? `, ${bloques} place(s) bloquée(s)` : ''}${deja ? `, ${deja} déjà présent(s)` : ''}.</p>
        ${erreurs.map((e) => `<div class="alert bad">⛔ ${esc(e)}</div>`).join('')}`,
      foot: '<button class="btn primary" data-action="closeModal">OK</button>',
    });
  } else {
    closeModal();
    toast(`${ajoutes} élève(s) ajouté(s) aux examens${bloques ? ` · 🔒 ${bloques} place(s) bloquée(s) à attribuer` : ''}${deja ? ` · ${deja} déjà au planning` : ''}`);
  }
  importTexte = '';
}

/* ---------------------------------------------------------------------
   Fenêtre « séance » pour un moniteur : consultation + présences / résultats
   --------------------------------------------------------------------- */
const seanceAMoi = (s) => !estMoniteur() || (s && s.moniteurId === Cloud.monId);
function openSeanceMoniteur(s) {
  draft = JSON.parse(JSON.stringify(s));
  const exam = isExam(s.type);
  const aMoi = seanceAMoi(s);
  openModal({
    title: `${TYPES[s.type].label} — ${esc(fmtDayLong(s.date))}`,
    body: `
      <p><strong>${s.debut} – ${s.fin}</strong>${s.lieu ? ` · 📍 ${esc(s.lieu)}` : ''}${exam && (s.rdvHeure || s.rdvLieu) ? `<br><span class="small muted">RDV élèves : ${esc(s.rdvHeure || '')} ${esc(s.rdvLieu || '')}</span>` : ''}</p>
      <div class="lbl">Élèves (${s.eleves.length})</div>
      ${aMoi ? '<p class="muted small" style="margin:-2px 0 8px">Notez la présence, puis « 📋 Suivi » pour donner votre avis sur la leçon.</p>' : `<div class="alert info small">👀 Leçon de <b>${esc(moniteurNom(byId('moniteurs', s.moniteurId)))}</b> : consultation seulement.</div>`}
      <div class="chips">
        ${s.eleves.length ? s.eleves.map((p, i) => {
          const e = byId('eleves', p.eleveId);
          const a = agenceDe(e);
          return `<div class="chip-row">
            <span class="dot" style="background:${esc(a?.couleur || '#94a3b8')}"></span>
            <span class="name">${esc(eleveNom(e))} <span class="muted small">${esc(a?.nom || '')}</span>
              ${e?.tel ? `<br><a class="small" href="tel:${esc(e.tel)}">📞 ${esc(e.tel)}</a>` : ''}</span>
            ${categorie(s.type) === 'lecon' && modeP(s, p) !== 'lecon' ? `<span class="mode-lu ${modeP(s, p)}">${MODES_ELEVE[modeP(s, p)]}</span>` : ''}
            <select data-presence-i="${i}" class="presence ${p.statut}" ${aMoi ? '' : 'disabled'}>
              ${Object.entries(statutsEleve(s, p)).map(([k, l]) => `<option value="${k}" ${p.statut === k ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            ${estExamenBlanc(s, p) ? `<button class="btn small ${p.grille ? '' : 'primary'}" data-action="grilleOuvrir" data-id="${s.id}" data-eleve="${p.eleveId}" title="Grille de l'examen blanc">📝 Grille</button>` : ''}
            <button class="btn small" data-action="suiviDepuisSeance" data-eleve="${p.eleveId}" title="Fiche de suivi">📋 Suivi</button>
          </div>`;
        }).join('') : '<div class="muted small">Aucun élève inscrit.</div>'}
      </div>`,
    foot: `<button class="btn" data-action="closeModal">Fermer</button>
      ${s.eleves.length && aMoi ? '<button class="btn primary" data-action="saveSeanceMoniteur">Enregistrer</button>' : ''}`,
  });
}

/* ---------------------------------------------------------------------
   Modal générique
   --------------------------------------------------------------------- */
function openModal({ title, body, foot = '', wide = false, onMount }) {
  const root = $('#modal-root');
  root.innerHTML = `
  <div class="modal-backdrop">
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h2>${title}</h2><button class="btn ghost" data-action="closeModal" aria-label="Fermer">✕</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
    </div>
  </div>`;
  const backdrop = $('.modal-backdrop', root);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) closeModal(); });
  if (onMount) onMount($('.modal', root));
}
function closeModal() { $('#modal-root').innerHTML = ''; }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal(); });

function formData(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) o[k] = typeof v === 'string' ? v.trim() : v;
  return o;
}

/* ---------------------------------------------------------------------
   Placer / modifier une leçon
   --------------------------------------------------------------------- */
let draft = null;

function openSeance(seance) {
  draft = JSON.parse(JSON.stringify(seance));
  const isNew = !draft.id;
  const m = byId('moniteurs', draft.moniteurId);
  openModal({
    title: isNew ? 'Placer sur le planning' : (isExam(draft.type) ? 'Examen' : 'Leçon'),
    body: `
      <div class="row" style="margin-bottom:12px">
        <input type="date" id="s-date" value="${draft.date}" style="width:auto">
        <span id="s-debut-lbl" class="lbl" style="margin:0" hidden>🎓 Examen à</span>
        <input type="time" id="s-debut" value="${draft.debut}" step="900" style="width:auto">
        <select id="s-mon" style="width:auto">
          ${DB.moniteurs.map((x) => `<option value="${x.id}" ${x.id === m?.id ? 'selected' : ''}>${esc(moniteurNom(x))}</option>`).join('')}
        </select>
      </div>
      <div id="s-errors-haut"></div>
      <div class="lbl">Type</div>
      <div class="types-simple" id="s-type"></div>
      <div id="s-lieu-wrap">
        <div class="row" style="align-items:flex-end;gap:12px">
          <div style="flex:0 0 170px"><div class="lbl">Places réservées</div>
            <input id="s-places" type="number" min="1" value="${esc(draft.places || '')}" placeholder="ex : 3"></div>
          <div style="flex:1;min-width:200px"><div class="lbl">Centre d'examen</div>
            <input id="s-lieu" value="${esc(draft.lieu || '')}" placeholder="Ex : centre d'examen de …" list="lieux-exam"></div>
          <div style="flex:1;min-width:200px"><div class="lbl">Places RdvPermis de</div>
            <select id="s-agrdv"><option value="">— Auto-école —</option>${DB.agences.map((a) => `<option value="${a.id}" ${draft.agenceRdv === a.id ? 'selected' : ''}>${esc(a.nom)}</option>`).join('')}</select></div>
        </div>
        <p class="muted small" style="margin:4px 0 0">Mettez le nombre de places réservées sur RdvPermis : les noms des élèves pourront être ajoutés plus tard.</p>
        <div class="row" style="align-items:flex-end;gap:12px">
          <div style="flex:0 0 170px"><div class="lbl">RDV élèves à</div>
            <input id="s-rdvh" type="time" step="300" value="${esc(draft.rdvHeure || '')}"></div>
          <div id="s-rdvchips" class="seg petit rdv-chips"></div>
          <div style="flex:1;min-width:200px"><div class="lbl">Lieu du rendez-vous</div>
            <input id="s-rdvl" value="${esc(draft.rdvLieu || '')}" placeholder="vide = à l'auto-école de chaque élève"></div>
        </div>
        <datalist id="lieux-exam">${[...new Set(DB.seances.filter((x) => isExam(x.type)).map((x) => x.lieu).filter(Boolean))].map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
      </div>
      <div class="lbl">Durée</div>
      <div class="seg" id="s-duree"></div>
      <div class="lbl row between"><span>Élèves <span id="s-cap" class="fill"></span></span><span id="s-tous"></span></div>
      <div id="s-eleves" class="chips"></div>
      <div id="s-suggest" style="margin-top:8px"></div>
      <div id="s-picker">
        <input id="s-search" placeholder="＋ Ajouter un élève : tapez son nom…" autocomplete="off" data-on-input="searchEleve">
        <div id="s-results" class="results"></div>
      </div>
      <div id="s-errors" style="margin-top:10px"></div>
      ${isNew ? `<div class="bloc-autre"><span>Pas une leçon ?</span>
        <button type="button" data-action="blocPoser" data-m="reunion" title="Heures payées au moniteur">👥 Réunion</button>
        <button type="button" data-action="blocPoser" data-m="bureau" title="Heures payées au moniteur">🗂️ Bureau</button>
        <button type="button" data-action="blocPoser" data-m="autre" title="Planning bloqué, pas payé">⛔ Absent</button></div>` : ''}
      ${draft.annule ? `<div class="alert bad" style="margin-top:10px">🚫 <b>Examen annulé par la ${esc(draft.annule.par || 'préfecture')}</b> (noté le ${fmtDate(draft.annule.le)}). Les élèves restent affichés pour savoir qui replacer.</div>` : ''}`,
    foot: `
      ${!isNew ? `<div class="left"><button class="btn danger" data-action="deleteSeance">Supprimer</button>${isExam(draft.type) ? (draft.annule ? '<button class="btn" data-action="annulerExam">↩️ Rétablir l\'examen</button>' : '<button class="btn" data-action="annulerExam" title="La date reste sur le planning, barrée">🚫 Annulé par la préfecture</button>') : ''}<button class="btn" data-action="duplicateSeance" title="Même leçon la semaine suivante">Copier à +7 j</button><button class="btn" id="s-rappel" data-action="rappelsSeance">📣 Envoyer à tous les élèves</button></div>` : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" data-action="saveSeance">${isNew ? 'Placer sur le planning' : 'Enregistrer'}</button>`,
    onMount: (mod) => {
      ['#s-date', '#s-debut', '#s-mon', '#s-places', '#s-rdvh'].forEach((sel) => $(sel, mod).addEventListener('change', () => { readDraft(); refreshDraft(); }));
      refreshDraft();
      if (isNew && !isExam(draft.type) && matchMedia('(pointer: fine)').matches) setTimeout(() => $('#s-search')?.focus(), 50);
    },
  });
}

function readDraft() {
  const dur = toMin(draft.fin) - toMin(draft.debut);
  draft.date = $('#s-date').value;
  draft.debut = $('#s-debut').value || draft.debut;
  draft.fin = fromMin(toMin(draft.debut) + dur);
  draft.moniteurId = $('#s-mon').value;
  if (isExam(draft.type) && $('#s-lieu')) {
    draft.lieu = $('#s-lieu').value.trim();
    draft.places = parseInt($('#s-places').value, 10) || 0;
    draft.rdvHeure = $('#s-rdvh').value || '';
    draft.rdvLieu = $('#s-rdvl').value.trim();
    if ($('#s-agrdv')) draft.agenceRdv = $('#s-agrdv').value || '';
  }
}

function refreshDraft() {
  // haut de la fenêtre à la couleur de la leçon, avec le jour, l'horaire et le moniteur
  const tete = $('.modal-head');
  if (tete && draft) {
    const base = baseDe(draft.type), ex = isExam(draft.type);
    tete.classList.add('mh-lecon'); tete.style.setProperty('--c', ex ? 'var(--exam)' : base === 'plateau' ? 'var(--plateau)' : 'var(--circu)');
    const h2 = $('h2', tete), m = byId('moniteurs', draft.moniteurId);
    if (h2) h2.innerHTML = `${ex ? '🎓' : ICONE_TYPE[base] || '🏍️'} ${esc(TYPES[draft.type]?.label || 'Leçon')} <span class="mh-info">${esc(fmtDayHead(draft.date))} · ${ex ? (draft.rdvHeure ? 'RDV ' + draft.rdvHeure + ' · ' : '') + '🎓 ' + draft.debut : draft.debut + ' – ' + draft.fin}${m ? ' · ' + esc(moniteurNom(m)) : ''}</span>`;
  }
  const cap = capDe(draft);
  const n = draft.eleves.length;
  const dur = toMin(draft.fin) - toMin(draft.debut);
  const ex = isExam(draft.type);
  $('#s-type').innerHTML = `<div class="seg">
      <button data-action="setType" data-t="plateau" class="${draft.type === 'plateau' ? 'on' : ''}">🅿️ Plateau</button>
      <button data-action="setType" data-t="circulation" class="${draft.type === 'circulation' ? 'on' : ''}">🛣️ Circulation</button>
      ${isBlanc(draft.type) ? `<button data-action="setType" data-t="${draft.type}" class="on">📝 ${TYPES[draft.type].label}</button>` : ''}
      <button data-action="setType" data-t="${ex ? draft.type : 'exam_plateau'}" class="${ex ? 'on' : ''}">🎓 Examen</button>
    </div>
    ${ex ? `<div class="seg petit"><button data-action="setType" data-t="exam_plateau" class="${draft.type === 'exam_plateau' ? 'on' : ''}">Plateau</button><button data-action="setType" data-t="exam_circulation" class="${draft.type === 'exam_circulation' ? 'on' : ''}">Circulation</button></div>` : ''}`;
  $('#s-lieu-wrap').hidden = !isExam(draft.type);
  if (isExam(draft.type)) $('#s-rdvh').placeholder = heureRdv({ ...draft, rdvHeure: '' });
  if ($('#s-debut-lbl')) $('#s-debut-lbl').hidden = !isExam(draft.type);
  if ($('#s-rappel')) $('#s-rappel').hidden = !isExam(draft.type);
  $('#s-duree').innerHTML = DUREES.map((d) => `<button data-action="setDuree" data-d="${d}" class="${d === dur ? 'on' : ''}">${fmtH(d / 60)}</button>`).join('')
    + `<span class="s-fin small"><span class="muted">${draft.debut} → fin</span><input type="time" id="s-fin" step="300" value="${draft.fin}" data-on-change="setFin" aria-label="Heure de fin"></span>`;
  if (ex && $('#s-rdvchips')) {
    const rdv = draft.rdvHeure || heureRdv({ ...draft, rdvHeure: '' });
    const av = toMin(draft.debut) - toMin(rdv);
    $('#s-rdvchips').innerHTML = [[0, 'Pile'], [30, '30 min avant'], [45, '45 min'], [60, '1 h avant']].map(([m, l]) => `<button type="button" data-action="setRdvAvance" data-m="${m}" class="${av === m ? 'on' : ''}">${l}</button>`).join('');
  }
  // « Tous présents » : leçon commencée, au moins un élève pas encore noté
  if ($('#s-tous')) $('#s-tous').innerHTML = !ex && !isBlanc(draft.type) && n && draft.date <= todayISO() && draft.eleves.some((p) => p.statut === 'prevu')
    ? '<button type="button" class="btn small primary" data-action="tousPresents">✅ Tous présents</button>' : '';
  const capEl = $('#s-cap');
  capEl.textContent = ex ? (Number(draft.places) > 0 ? `${n}/${Math.max(Number(draft.places), n)}` : `${n}`) : `${n}/${cap}`;
  capEl.className = 'fill ' + (!ex && n >= cap ? 'full' : 'free');

  for (const p of draft.eleves) if (!p.vehicule) p.vehicule = vehiculeHabituel(p.eleveId);
  $('#s-eleves').innerHTML = n ? draft.eleves.map((p, i) => {
    const e = byId('eleves', p.eleveId);
    const a = agenceDe(e);
    const lecon = categorie(draft.type) === 'lecon';
    const m = lecon ? modeP(draft, p) : '';
    const voirHoraire = lecon && toMin(draft.fin) - toMin(draft.debut) > 60 && (m === 'evaluation' || horaireP(draft, p).partiel || p.voirHoraire);
    return `<div class="chip-row el-simple">
      <span class="dot" style="background:${esc(a?.couleur || '#94a3b8')}" title="${esc(a?.nom || '')}"></span>
      <button type="button" class="nom-lien" data-action="ficheDepuisSeance" data-eleve="${p.eleveId}" title="Ouvrir la fiche de l'élève (${esc(a?.nom || '')})">${esc(eleveNom(e))}</button>
      <span class="es-droite">
        ${lecon ? `<select class="mode-sel ${m}" data-on-change="setModeEleveSel" data-i="${i}" aria-label="Ce que fait l'élève">${Object.entries(MODES_ELEVE).map(([k, l]) => `<option value="${k}" ${m === k ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
        ${voirHoraire ? choixHoraire(p, i) : lecon && toMin(draft.fin) - toMin(draft.debut) > 60 ? `<button type="button" class="btn small ghost" data-action="voirHoraire" data-i="${i}" title="Il ne fait qu'une partie de la leçon">⏱</button>` : ''}
        <select class="vehicule-sel ${vehiculeP(p)}" data-on-change="setVehicule" data-i="${i}" aria-label="Moto ou maxi scooter">${Object.entries(VEHICULES).map(([k, l]) => `<option value="${k}" ${vehiculeP(p) === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${statutsEleve(draft, p) === STATUTS_PRESENCE
          ? `<span class="pres-btns">${[['present', '✅ Présent'], ['absent', '❌ Absent'], ['excuse', '🟡 Excusé']].map(([k, l]) => `<button type="button" class="${p.statut === k ? 'on ' + k : ''}" data-action="setPresBtn" data-i="${i}" data-s="${k}" title="${k === 'absent' ? 'Absent : la leçon est due' : ''}">${l}</button>`).join('')}</span>`
          : `<select data-on-change="setPresence" data-i="${i}" class="presence ${p.statut}" aria-label="Présence">
          ${Object.entries(statutsEleve(draft, p)).map(([k, l]) => `<option value="${k}" ${p.statut === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select>`}
        ${draft.id && byId('seances', draft.id) && estExamenBlanc(draft, p) ? `<button class="btn small ${p.grille ? '' : 'primary'}" data-action="grilleOuvrir" data-id="${draft.id}" data-eleve="${p.eleveId}" title="Grille de l'examen blanc">📝 Grille${p.grille ? ' ' + resumeGrille(p.grille, baseDe(draft.type)).replace(/<[^>]+>/g, '') : ''}</button>` : ''}
        ${draft.id ? `<button class="btn small ghost" data-action="suiviDepuisSeance" data-eleve="${p.eleveId}" title="Fiche de suivi">📋</button>` : ''}
        <button class="btn small ghost es-suppr" data-action="removeEleve" data-i="${i}" title="Retirer de la leçon" aria-label="Retirer ${esc(eleveNom(e))} de la leçon">🗑️</button>
      </span>
    </div>`;
  }).join('') : '<div class="muted small">Aucun élève pour l\'instant.</div>';

  $('#s-picker').hidden = n >= cap;
  renderResults();
  renderSuggestions();

  const { errors } = seanceConflicts(draft);
  $('#s-errors').innerHTML = errors.map((e) => `<div class="alert bad">⛔ ${esc(e)}</div>`).join('')
    + (() => { const al = alertesPaiementSeance(draft); if (!al.length) return '';
      return al.length === 1 ? `<div class="alert warn">💶 ${esc(al[0])}</div>`
        : `<details class="alert warn paie-resume"><summary>💶 ${al.length} élèves ont des heures posées non payées</summary>${al.map((a) => `<div>${esc(a)}</div>`).join('')}</details>`; })();
  const pris = errors.find((e) => e.includes("qu'une chose à la fois"));
  const nv = draft.nouveau;
  const totN = toMin(draft.fin) - toMin(draft.debut);
  const bandeauNouveau = nv ? `<div class="alert info nouveau-creneau"><strong>＋ Nouvel élève de ${heureCourte(fromMin(toMin(draft.debut) + nv.dec))} à ${heureCourte(fromMin(toMin(draft.debut) + nv.dec + nv.dur))}</strong> : tapez son nom en bas, dans « ＋ Ajouter un élève ».
    <div class="row" style="gap:6px;margin-top:6px">${[30, 60, 90, 120].filter((x) => nv.dec + x <= totN).map((x) => `<button class="btn small ${nv.dur === x ? 'primary' : ''}" data-action="nouveauDuree" data-dur="${x}">${fmtH(x / 60)}</button>`).join('')}
      <button class="btn small ghost" data-action="nouveauAnnuler">Annuler</button></div></div>` : '';
  $('#s-errors-haut').innerHTML = bandeauNouveau + (pris ? `<div class="alert bad" style="margin-bottom:10px">⛔ ${esc(pris)}</div>` : '');
}

// Places libres : élèves qui ont payé des heures pas encore posées (pour combler le créneau)
function renderSuggestions() {
  const box = $('#s-suggest'); if (!box) return;
  const cap = capDe(draft);
  const libres = cap - draft.eleves.filter((p) => p.statut !== 'excuse').length;
  if (libres <= 0 || categorie(draft.type) !== 'lecon' || !draft.date || draft.date < todayISO()) { box.innerHTML = ''; return; }
  const occupes = new Set();
  for (const o of DB.seances) if (o.id !== draft.id && overlaps(o, draft)) o.eleves.forEach((p) => occupes.add(p.eleveId));
  const dedans = new Set(draft.eleves.map((p) => p.eleveId));
  const h = durH(draft);
  const liste = DB.eleves.filter((e) => e.statut === 'en_cours' && !dedans.has(e.id) && !occupes.has(e.id))
    .map((e) => ({ e, c: compteEleve(e.id) }))
    .filter((x) => x.c.heuresPossibles >= Math.min(h, 1) - 0.01)
    .sort((x, y) => y.c.heuresPossibles - x.c.heuresPossibles).slice(0, 6);
  box.innerHTML = liste.length ? `<details class="suggest"><summary class="small">💡 ${liste.length} élève${liste.length > 1 ? 's ont' : ' a'} des heures payées à poser</summary>
    ${liste.map(({ e, c }) => `<button class="result" data-action="pickEleve" data-id="${e.id}"><span class="dot" style="background:${esc(agenceDe(e)?.couleur || '#94a3b8')}"></span><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}
      <span class="muted small">${esc(agenceDe(e)?.nom || '')}${e.tel ? ' · ' + esc(e.tel) : ''}</span><span class="badge ok">${fmtH(c.heuresPossibles)} payée${c.heuresPossibles > 1 ? 's' : ''} à poser</span></button>`).join('')}</details>` : '';
}
function renderResults() {
  const box = $('#s-results');
  if (!box) return;
  const q = ($('#s-search')?.value || '').trim().toLowerCase();
  const inscrits = new Set(draft.eleves.map((p) => p.eleveId));
  const occupes = new Set();
  for (const o of DB.seances) if (o.id !== draft.id && overlaps(o, draft)) o.eleves.forEach((p) => occupes.add(p.eleveId));
  let list = DB.eleves.filter((e) => e.statut === 'en_cours' && !inscrits.has(e.id));
  if (q) list = list.filter((e) => `${e.nom} ${e.prenom} ${e.prenom} ${e.nom} ${e.tel}`.toLowerCase().includes(q));
  const tags = new Map();
  if (isExam(draft.type)) {
    for (const r of pretsPourExamen()) if (!r.exam && 'exam_' + r.base === draft.type) tags.set(r.eleve.id, r.replacer ? (r.replacer.raison === 'annule' ? 'à replacer (examen annulé)' : 'à replacer (non examinable)') : 'examen blanc ✅');
    for (const r of repassages()) if (r.type === draft.type && !tags.has(r.eleve.id)) tags.set(r.eleve.id, `repassage ${r.type === 'exam_plateau' ? 'plateau' : 'circulation'}${r.resultat === 'annule' ? ' · examen annulé' : ' · blanc à refaire'}`);
    if (draft.type === 'exam_circulation') {
      for (const e of list) if (!tags.has(e.id) && eleveExamens(e.id).exam_plateau.cls === 'ok' && eleveExamens(e.id).exam_circulation.cls !== 'warn') tags.set(e.id, 'plateau ✅');
    }
  }
  if (categorie(draft.type) === 'lecon') {
    for (const e of list) {
      const ex = prochainExamen(e.id, baseDe(draft.type));
      if (ex) { const p = preparation(e.id, ex); tags.set(e.id, `examen le ${fmtDate(ex.date)} · prépa ${fmtH(p.total)}/${DB.settings.heuresPrepa.min}h`); }
    }
  }
  list.sort((a, b) => (tags.has(b.id) - tags.has(a.id)) || triNom(a, b));
  if (!q) list = isExam(draft.type) ? list.filter((e) => tags.has(e.id)).slice(0, 8) : [];
  else list = list.slice(0, 12);
  if (!q && !list.length) { box.innerHTML = ''; return; }
  box.innerHTML = list.map((e) => {
    const a = agenceDe(e);
    const busy = occupes.has(e.id);
    const tag = tags.get(e.id);
    const ceJour = busy ? null : DB.seances.find((o) => o.id !== draft.id && o.date === draft.date && o.eleves.some((q) => q.eleveId === e.id));
    return `<button class="result" data-action="pickEleve" data-id="${e.id}" ${busy ? 'disabled title="Déjà en leçon à cette heure"' : ''}>
      <span class="dot" style="background:${esc(a?.couleur || '#94a3b8')}"></span>
      <strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}
      <span class="muted small">${esc(a?.nom || '')}${busy ? ' · déjà pris' : ''}</span>
      ${tag ? `<span class="badge exam_plateau">${esc(tag)}</span>` : ''}
      ${ceJour ? `<span class="badge warn">📅 déjà en leçon à ${heureCourte(horaireDe(ceJour, e.id).debut)}</span>` : ''}
    </button>`;
  }).join('') + `<button class="result add" data-action="quickEleve">＋ Nouvel élève${q ? ` « ${esc(q)} »` : ''}</button>`;
}

// Un moniteur ne peut faire qu'une chose à la fois : soit du plateau, soit de la circulation (ou un examen)
function messageMoniteurPris(o) {
  return `${moniteurNom(byId('moniteurs', o.moniteurId))} a déjà ${isExam(o.type) || isBlanc(o.type) ? 'un ' : 'une leçon de '}${TYPES[o.type].label.toLowerCase()} de ${o.debut} à ${o.fin} : en même temps, il peut faire tout en ${baseDe(o.type)}, mais pas du plateau et de la circulation à la fois.`;
}
// Leçon : nombre d'élèves en même temps (ex. 10h-12h puis 12h-14h = 1 à la fois, pas 2)
function elevesEnMemeTemps(s, a, b) {
  const plages = s.eleves.filter((q) => q.statut !== 'excuse').map((q) => { const h = horaireP(s, q); return [toMin(h.debut), toMin(h.fin)]; });
  const lo = a != null ? a : -Infinity, hi = b != null ? b : Infinity;
  const points = [...new Set(plages.map(([x]) => x).concat(a != null ? [a] : []))].filter((m) => m >= lo && m < hi);
  return points.reduce((max, m) => Math.max(max, plages.filter(([x, y]) => x <= m && m < y).length), 0);
}
// Il reste une place sur ce créneau (a, b en minutes) de la leçon ?
const placeSurCreneau = (s, a, b) => categorie(s.type) !== 'lecon' ? s.eleves.length < capDe(s) : elevesEnMemeTemps(s, a, b) < capDe(s);
function seanceConflicts(s) {
  const errors = [];
  const cap = capDe(s);
  if (!s.date) errors.push('Choisissez une date.');
  const nbMax = categorie(s.type) === 'lecon' ? elevesEnMemeTemps(s) : s.eleves.length;
  if (nbMax > cap) errors.push(`${nbMax} élèves en même temps pour ${cap} place${cap > 1 ? 's' : ''} en ${TYPES[s.type].label.toLowerCase()}.`);
  const avant = s.id ? byId('seances', s.id) : null;
  const memeCreneau = avant && avant.date === s.date && avant.debut === s.debut && avant.fin === s.fin && avant.moniteurId === s.moniteurId;
  const absent = !memeCreneau && s.moniteurId && s.date ? absenceSur(s.moniteurId, s.date, toMin(s.debut), toMin(s.fin)) : null;
  if (absent) errors.push(messageAbsence(s.moniteurId, absent));
  const ferme = !(avant && avant.date === s.date) && fermetureLe(s.date); // jour férié ou fermeture
  if (ferme) errors.push(messageFermeture(s.date, ferme));
  for (const o of DB.seances.filter((x) => x.id !== s.id && !x.annule && overlaps(x, s))) {
    // un moniteur peut avoir plusieurs rendez-vous en même temps (leçon, prépa, examen blanc, examen…)
    // tant que c'est tout en plateau ou tout en circulation ; jamais plateau et circulation en même temps
    if (o.moniteurId === s.moniteurId && baseDe(o.type) !== baseDe(s.type)) errors.push(messageMoniteurPris(o));
    for (const p of s.eleves) {
      const x = o.eleves.find((y) => y.eleveId === p.eleveId); if (!x) continue;
      const ho = horaireP(o, x), hs = horaireP(s, p);
      if (overlaps({ date: o.date, ...ho }, { date: s.date, ...hs })) errors.push(`${eleveNom(byId('eleves', p.eleveId))} est déjà en leçon de ${ho.debut} à ${ho.fin}.`);
    }
  }
  // maxi scooter : pas plus d'élèves dessus en même temps que de scooters
  const surScooter = s.eleves.filter((p) => vehiculeP(p) === 'scooter' && !['absent', 'excuse'].includes(p.statut));
  if (surScooter.length && s.date) {
    const nb = nbScooters();
    for (const p of surScooter) {
      const hp = { date: s.date, ...horaireP(s, p) };
      const autres = [];
      for (const q of surScooter) if (q !== p && overlaps(hp, { date: s.date, ...horaireP(s, q) })) autres.push({ e: q.eleveId, h: horaireP(s, q), m: s.moniteurId });
      for (const o of DB.seances) {
        if (o.id === s.id || o.date !== s.date) continue;
        for (const q of o.eleves) if (vehiculeP(q) === 'scooter' && !['absent', 'excuse'].includes(q.statut) && q.eleveId !== p.eleveId && overlaps(hp, { date: o.date, ...horaireP(o, q) })) autres.push({ e: q.eleveId, h: horaireP(o, q), m: o.moniteurId });
      }
      if (autres.length + 1 > nb) {
        const a = autres.find((x) => x.m !== s.moniteurId) || autres[0];
        errors.push(nb === 0 ? 'Aucun maxi scooter n\'est réglé dans Paramètres.'
          : a ? `🛵 Le maxi scooter est déjà pris de ${a.h.debut} à ${a.h.fin} par ${eleveNom(byId('eleves', a.e))} (${moniteurNom(byId('moniteurs', a.m))})${nb > 1 ? ` : les ${nb} maxi scooters sont pris` : ''}. Mettez ${eleveNom(byId('eleves', p.eleveId))} sur une moto ou à un autre horaire.` : '');
        break;
      }
    }
  }
  return { errors: errors.filter(Boolean) };
}

/* ---------------------------------------------------------------------
   ÉLÈVES
   --------------------------------------------------------------------- */
function ongletsEleves() {
  const n = repassages().filter((r) => !r.programme && (!UI.filtreAgence || r.eleve.agenceId === UI.filtreAgence)).length;
  return `<div class="fiche-onglets" style="margin:0 0 12px">
    <button class="${UI.ongletEleves === 'tous' ? 'on' : ''}" data-action="ongletEleves" data-o="tous">👥 Tous les élèves</button>
    <button class="${UI.ongletEleves === 'repassage' ? 'on' : ''}" data-action="ongletEleves" data-o="repassage">🔁 En attente de repassage ${n ? `<span class="count">${n}</span>` : ''}</button>
    <button class="${UI.ongletEleves === 'prets' ? 'on' : ''}" data-action="ongletEleves" data-o="prets">🎯 Prêts pour l'examen ${(() => { const n = pretsPourExamen().filter((r) => !r.exam && (!UI.filtreAgence || r.eleve.agenceId === UI.filtreAgence)).length; return n ? `<span class="count">${n}</span>` : ''; })()}</button>
    <button class="${UI.ongletEleves === 'examens' ? 'on' : ''}" data-action="ongletEleves" data-o="examens">🎓 Examens à venir ${placesLibres() ? `<span class="count">${placesLibres()}</span>` : ''}</button>
    <button class="${UI.ongletEleves === 'endormis' ? 'on' : ''}" data-action="ongletEleves" data-o="endormis">😴 Endormis ${(() => { const n = nbEndormis(); return n ? `<span class="count">${n}</span>` : ''; })()}</button>
  </div>`;
}

const examensAVenir = () => DB.seances.filter((x) => isExam(x.type) && x.date >= todayISO()).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));
const placesLibres = () => examensAVenir().reduce((n, x) => n + Math.max(0, placesAffichees(x) - x.eleves.length), 0);

// Ajouter un examen directement depuis l'onglet « Examens à venir » (comme AGX) : il se met tout seul sur le planning
function formNouvelExamen() {
  const f = UI.nvExam || {};
  const lieux = [...new Set(DB.seances.filter((x) => isExam(x.type) && x.lieu).map((x) => x.lieu.trim()))].sort();
  const choixEl = (DB.eleves || []).filter((e) => e.statut === 'en_cours').sort(triNom);
  return `<div class="card nv-exam">
    <div class="nv-exam-titre">🎓 Ajouter un examen</div>
    <div class="nv-exam-champs">
      <label>Épreuve<select id="ne-type"><option value="exam_plateau" ${f.type === 'exam_plateau' ? 'selected' : ''}>Plateau</option><option value="exam_circulation" ${f.type !== 'exam_plateau' ? 'selected' : ''}>Circulation</option></select></label>
      <label>Date<input id="ne-date" type="date" value="${esc(f.date || '')}"></label>
      <label>Heure<input id="ne-heure" type="time" step="300" value="${esc(f.heure || '')}"></label>
      <label>Centre d'examen<input id="ne-lieu" list="ne-lieux" value="${esc(f.lieu || '')}" placeholder="ex : TREMBLAY"><datalist id="ne-lieux">${lieux.map((l) => `<option value="${esc(l)}">`).join('')}</datalist></label>
      <label>Moniteur<select id="ne-mon">${DB.moniteurs.map((m) => `<option value="${m.id}" ${f.mon === m.id ? 'selected' : ''}>${esc(moniteurNom(m))}</option>`).join('')}</select></label>
      <label>Places<input id="ne-places" type="number" min="1" max="20" value="${esc(f.places || '')}" placeholder="ex : 2"></label>
      <label>Places RdvPermis de<select id="ne-agrdv"><option value="">—</option>${DB.agences.map((a) => `<option value="${a.id}" ${f.agrdv === a.id ? 'selected' : ''}>${esc(a.nom)}</option>`).join('')}</select></label>
    </div>
    <div class="nv-exam-eleves">
      <span class="lbl" style="margin:0">Élèves</span>
      <span id="ne-choisis">${(f.eleves || []).map((id) => `<span class="nv-exam-el">${esc(eleveNom(byId('eleves', id)))} <button type="button" data-action="neRetirer" data-id="${id}">✕</button></span>`).join('')}</span>
      <select id="ne-ajout" data-on-change="neAjouter"><option value="">+ Ajouter un élève…</option>${choixEl.map((e) => `<option value="${e.id}">${esc(e.nom.toUpperCase())} ${esc(e.prenom)}</option>`).join('')}</select>
      <button class="btn primary" data-action="neValider">Mettre sur le planning</button>
    </div>
  </div>`;
}
const lireNvExam = () => {
  if (!$('#ne-type')) return UI.nvExam || {};
  UI.nvExam = Object.assign(UI.nvExam || {}, { type: $('#ne-type').value, date: $('#ne-date').value, heure: $('#ne-heure').value, lieu: $('#ne-lieu').value.trim(), mon: $('#ne-mon').value, places: $('#ne-places').value, agrdv: $('#ne-agrdv').value });
  return UI.nvExam;
};

function viewExamens() {
  const list = examensAVenir();
  // formulaire « Ajouter un examen » replié derrière un bouton
  const form = estMoniteur() ? '' : UI.formExamenOuvert ? formNouvelExamen()
    : '<div style="margin-bottom:12px"><button class="btn primary" data-action="formExamenOuvrir">🎓 + Ajouter un examen</button></div>';
  if (!list.length) return form + '<div class="card empty">Aucun examen à venir.</div>';
  const { min } = DB.settings.heuresPrepa;
  return `${form}<div class="exav-grille">${list.map((x) => {
    const cap = placesAffichees(x), d = parseISO(x.date);
    const places = x.annule ? `<span class="badge bad">🚫 annulé · ${x.eleves.length} à replacer</span>`
      : `<span class="badge ${x.eleves.length >= cap ? 'ok' : 'warn'}">${x.eleves.length}/${cap} place${cap > 1 ? 's' : ''}</span>`;
    const lignes = x.eleves.map((p) => {
      const e = byId('eleves', p.eleveId);
      let tags = '';
      if (p.statut === 'prevu' && !x.annule) {
        const pr = preparation(p.eleveId, x), pa = paiementAvantExamen(p.eleveId, x.type);
        tags = alerteHeures(p.eleveId, x)
          + `<span class="badge ${pr.total >= min ? 'ok' : 'bad'}" title="Prépa examen : ${fmtH(pr.faites)} faite(s) + ${fmtH(pr.prevues)} prévue(s)">🎯 ${pr.total >= min ? fmtH(pr.total) : 'prépa ' + fmtH(pr.total)}</span>`
          + `<span class="badge ${pa.ok ? 'ok' : 'bad'}" title="${pa.ok ? 'Payé avant l\'examen' : 'Manque ' + eur(pa.manque) + ' avant l\'examen'}">💶 ${pa.ok ? '✓' : Math.round(pa.manque) + ' €'}</span>`;
      } else if (p.statut !== 'prevu') tags = `<span class="badge">${esc(STATUTS_EXAMEN[p.statut] || p.statut)}</span>`;
      return `<div class="exav-el"><b>${esc(eleveNom(e))}</b><span class="exav-tags">${tags}</span></div>`;
    }).join('') || '<div class="muted small exav-el">Aucun élève pour l\'instant</div>';
    return `<div class="exav-carte clickable ${x.annule ? 'ex-annule' : ''}" data-action="editSeance" data-id="${x.id}">
      <div class="exav-date"><small>${d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '').toUpperCase()}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '').toUpperCase()}</small><span>${x.debut}</span></div>
      <div class="exav-corps">
        <div class="exav-tete"><b>🎓 ${TYPES[x.type].label}</b>${places}</div>
        <div class="small muted exav-lieu">📍 ${esc(x.lieu || '—')} · ${esc(moniteurNom(byId('moniteurs', x.moniteurId)))}</div>
        ${lignes}
      </div></div>`;
  }).join('')}</div>`;
}

// « ✍️ Ajouté à la main » (+ note), avec ✕ pour l'enlever de la liste
const manuelTag = (r) => `<span class="badge">✍️ ajouté à la main${r.manuel.le ? ' le ' + fmtDate(r.manuel.le) : ''}</span>${r.manuel.note ? `<div class="small muted">${esc(r.manuel.note)}</div>` : ''} <button class="btn small ghost" data-action="retirerListeExamen" data-eleve="${r.eleve.id}" data-x="${esc(r.manuel.id)}" title="Retirer de la liste">✕</button>`;
function openAjoutListe(liste, eleveId) {
  const titre = liste === 'repassage' ? 'En attente de repassage' : 'Prêts pour l\'examen';
  const sel = eleveId || UI.eleveSel;
  const depuisFiche = !!eleveId;
  openModal({
    title: depuisFiche ? `🎓 ${esc(eleveNom(byId('eleves', eleveId)))} : repassage ou prêt` : `+ Ajouter à « ${titre} »`,
    body: `<form id="al-form" class="form-grid" onsubmit="return false">
      ${depuisFiche ? `<div class="field full"><span>Mettre dans</span><div class="seg">
        <label class="seg-radio"><input type="radio" name="liste" value="repassage" ${liste === 'repassage' ? 'checked' : ''} onchange="document.querySelectorAll('#al-rate,.al-frais').forEach((x) => { x.hidden = false; })"> 🔁 En attente de repassage</label>
        <label class="seg-radio"><input type="radio" name="liste" value="prets" ${liste === 'prets' ? 'checked' : ''} onchange="document.querySelectorAll('#al-rate,.al-frais').forEach((x) => { x.hidden = true; })"> ✅ Prêt pour l'examen</label></div></div>
      <input type="hidden" name="eleve" value="${eleveId}">
      <label class="field full" id="al-rate" ${liste === 'repassage' ? '' : 'hidden'}><span>Raté le (facultatif)</span><input type="date" name="rate"></label>
      <label class="field full al-frais" ${liste === 'repassage' ? '' : 'hidden'}><span><input type="checkbox" name="frais" style="width:auto"> 💸 Il nous doit les frais de repassage (à encaisser plus tard)</span></label>` : ''}
      <label class="field full" ${depuisFiche ? 'hidden' : ''}><span>Élève</span><select ${depuisFiche ? 'disabled' : 'name="eleve" required'}><option value="">— Choisir —</option>${DB.eleves.filter((e) => e.statut !== 'abandon').slice().sort(triNom).map((e) => `<option value="${e.id}" ${sel === e.id ? 'selected' : ''}>${esc(e.nom.toUpperCase())} ${esc(e.prenom)} (${esc(agenceDe(e)?.nom || '')})</option>`).join('')}</select></label>
      <div class="field full"><span>Épreuve</span><div class="seg"><label class="seg-radio"><input type="radio" name="base" value="plateau" checked> 🅿️ Plateau</label><label class="seg-radio"><input type="radio" name="base" value="circulation"> 🛣️ Circulation</label></div></div>
      <label class="field full"><span>Note (facultatif)</span><input name="note" placeholder="${liste === 'repassage' ? 'ex : ajourné le 12/11 (avant Go Moto)' : 'ex : prêt, examen blanc fait avec Karim'}"></label>
    </form>
    <p class="muted small">Il sortira tout seul de la liste quand il sera admis à cette épreuve. Vous pouvez aussi l'enlever avec ✕.</p>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" data-action="enregistrerAjoutListe" data-l="${liste}">${depuisFiche ? 'Enregistrer' : 'Ajouter'}</button>`,
  });
}
function viewRepassages() {
  const q = UI.rechercheEleve.toLowerCase();
  const list = repassages()
    .filter((r) => !r.programme) // déjà remis sur une date : il est dans « Examens à venir », plus ici
    .filter((r) => !UI.filtreAgence || r.eleve.agenceId === UI.filtreAgence)
    .filter((r) => !q || `${r.eleve.nom} ${r.eleve.prenom} ${r.eleve.prenom} ${r.eleve.nom}`.toLowerCase().includes(q));
  const ligne = (r) => {
    const e = r.eleve;
    const epreuve = r.type === 'exam_plateau' ? 'Plateau' : 'Circulation';
    return `<tr class="clickable" data-action="openFiche" data-id="${e.id}">
      <td><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</td>
      <td>${agenceBadge(agenceDe(e))}</td>
      <td><span class="badge ${r.type}">Repassage ${epreuve.toLowerCase()}</span></td>
      <td>${r.numPassage ? ordinal(r.numPassage) + ' passage' : '—'}</td>
      <td>${r.dernier ? `${r.resultat === 'absent' ? 'Absent' : r.resultat === 'nonexam' ? '⛔ Non examinable' : r.resultat === 'annule' ? '🚫 Annulé (préfecture)' : 'Ajourné'} le ${fmtDate(r.dernier.date)}${resumeEchec(r.dernier, e.id)}` : manuelTag(r)}</td>
      <td>${(() => { if (r.resultat === 'annule') return '<span class="muted small">pas à refaire</span>'; const b = blancValide(e.id, baseDe(r.type)); return b && (!r.dernier || finDe(b) > debutDe(r.dernier)) ? `<span class="badge ok">✅ validé le ${fmtDate(b.date)}</span>` : '<span class="badge warn">📝 à refaire</span>'; })()}</td>
      <td>${r.programme
        ? `<span class="badge ok">Programmé le ${fmtDate(r.programme.date)} à ${r.programme.debut}</span>`
        : `<button class="btn small primary" data-action="placerRepassage" data-eleve="${e.id}" data-type="${r.type}">🎓 Programmer</button>`}</td>
    </tr>`;
  };
  const ajout = `<div class="row" style="margin-bottom:8px"><button class="btn" data-action="ajoutListeExamen" data-l="repassage">+ Ajouter un élève à la main</button></div>`;
  return list.length ? `${ajout}<div class="table-wrap"><table>
    <thead><tr><th>Élève</th><th>Agence</th><th>Épreuve à repasser</th><th>Passage</th><th>Dernier examen</th><th>Examen blanc</th><th></th></tr></thead>
    <tbody>${list.map(ligne).join('')}</tbody></table></div>`
    : ajout + `<div class="card empty">${repassages().some((r) => r.programme) ? '✅ Tous les élèves à repasser ont une nouvelle date (voir « Examens à venir »).' : 'Aucun élève en attente de repassage 👍'}</div>`;
}

function viewEleves() {
  const q = UI.rechercheEleve.toLowerCase();
  const list = DB.eleves
    .filter((e) => UI.voirAnciens || e.statut === 'en_cours')
    .filter((e) => !UI.filtreAgence || e.agenceId === UI.filtreAgence)
    .sort(triNom);
  const texteRecherche = (e) => nrmTxt(`${e.nom} ${e.prenom} ${e.prenom} ${e.nom} ${e.tel || ''} ${String(e.tel || '').replace(/\D/g, '')}`);

  return `
  <div class="toolbar">
    <h1>Élèves</h1>
    <div class="spacer"></div>
    <input type="search" placeholder="🔍 Rechercher" value="${esc(UI.rechercheEleve)}" data-on-input="rechercheEleve" style="max-width:220px" id="search-eleve">
    ${agenceSelect(UI.filtreAgence, 'filtreAgence')}
    <button class="btn primary" data-action="newEleve">+ Nouvel élève</button>
    <button class="btn pastille-pl plus" data-action="menuEleves" title="Doublons, QR inscription, message à tous, importer">⋯${nbDoublons() || preinscriptions().length ? '<i class="pt-rouge"></i>' : ''}</button>
  </div>
  ${ongletsEleves()}
  ${UI.ongletEleves === 'repassage' ? viewRepassages() : UI.ongletEleves === 'prets' ? viewPrets() : UI.ongletEleves === 'examens' ? viewExamens() : UI.ongletEleves === 'endormis' ? viewEndormis() : `
  ${list.length ? `
  <div class="table-wrap"><table>
    <thead><tr><th>Élève</th><th>Agence</th><th>Téléphone</th><th>Prochaine leçon</th><th class="num">À encaisser / reste</th></tr></thead>
    <tbody>
    ${list.map((e) => {
      const cpt = compteEleve(e.id);
      const next = rdvAVenir(e.id)[0];
      const t = texteRecherche(e);
      return `<tr class="clickable" data-action="openFiche" data-id="${e.id}" data-q="${esc(t)}" ${q && !t.includes(nrmTxt(q)) ? 'hidden' : ''}>
        <td><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}${e.statut !== 'en_cours' ? ` <span class="badge">${esc(STATUTS_ELEVE[e.statut])}</span>` : ''}</td>
        <td>${agenceBadge(agenceDe(e))}</td>
        <td>${esc(e.tel || '')}</td>
        <td>${next ? `${fmtDate(next.date)} ${next.debut} · ${TYPES[next.type].short}` : '<span class="muted">—</span>'}</td>
        <td class="num">${!actifDepuis(e) ? '<span class="muted small" title="Ne conduit plus depuis le début du suivi dans Go Moto : pas compté">ancien</span>' : cpt.montantNonPaye > 0.005 ? `<span class="badge ${cpt.nonPayeFait > 0 ? 'bad' : 'warn'}" title="Heures posées non payées">⚠️ ${eur(cpt.montantNonPaye)} à encaisser</span>` : cpt.reste > 0.005 ? `<span class="txt-bad" title="Reste à payer sur le forfait">${eur(cpt.reste)}</span>` : '<span class="muted">—</span>'}${!cpt.forfait && e.statut === 'en_cours' ? ' <span class="badge" title="Aucun forfait choisi">sans forfait</span>' : ''}</td>
      </tr>`;
    }).join('')}
    <tr class="rien-trouve" ${q && !list.some((e) => texteRecherche(e).includes(nrmTxt(q))) ? '' : 'hidden'}><td colspan="5" class="muted">Aucun élève ne correspond à « <span class="rq">${esc(UI.rechercheEleve)}</span> ».</td></tr>
    </tbody></table></div>` : `<div class="card empty">Aucun élève. <br><br><button class="btn primary" data-action="newEleve">+ Ajouter un élève</button> <button class="btn" data-action="importEleves">📥 Importer depuis AGX / Excel</button></div>`}
  <label class="row small muted" style="margin-top:10px;gap:6px"><input type="checkbox" style="width:auto" data-on-change="voirAnciens" ${UI.voirAnciens ? 'checked' : ''}> Afficher aussi les anciens élèves (inactifs, permis obtenu, abandon)</label>`}`;
}

function agenceSelect(val, handler, withAll = true) {
  if (DB.agences.length < 2 && withAll) return '';
  return `<select data-on-change="${handler}" style="width:auto">
    ${withAll ? '<option value="">Toutes les agences</option>' : ''}
    ${DB.agences.map((a) => `<option value="${a.id}" ${val === a.id ? 'selected' : ''}>${esc(a.nom)}</option>`).join('')}
  </select>`;
}

function viewFiche(id) {
  const e = byId('eleves', id);
  if (!e) { UI.eleveOuvert = null; return viewEleves(); }
  const a = agenceDe(e);
  const h = eleveHeures(id);
  const fin = eleveFinances(id);
  const ex = eleveExamens(id);
  const o = UI.ongletFiche;

  let contenu = '';
  if (o === 'lecons') {
    const ss = eleveSeances(id).slice().reverse();
    // heures faites au total après chaque leçon (comme dans AGX), comptées comme dans le compte de l'élève
    // comme AGX : total des heures et nombre de leçons, à venir compris ; une leçon annulée (excusé) ne compte pas
    const cumul = new Map(); let total = 0, nb = 0;
    for (const s of eleveSeances(id)) {
      const p = s.eleves.find((x) => x.eleveId === id);
      if (isExam(s.type) || p.statut === 'excuse') continue;
      if (modeDe(s, id) === 'evaluation') { cumul.set(s.id, { eval: true, h: durP(s, p) }); continue; } // hors forfait : à part
      if (modeDe(s, id) === 'offerte') { cumul.set(s.id, { offerte: true, h: durP(s, p) }); continue; } // offerte : ne compte pas
      const h = durP(s, p); total += h; nb += 1;
      cumul.set(s.id, { h, total, nb });
    }
    contenu = ss.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Heure</th><th>Type</th><th>Moniteur</th><th>Présence / résultat</th><th class="num">Heures</th><th class="num">Leçons</th></tr></thead>
      <tbody>${ss.map((s) => {
        const p = s.eleves.find((x) => x.eleveId === id);
        const cls = { present: 'ok', admis: 'ok', valide: 'ok', absent: 'bad', ajourne: 'bad', nonexam: 'bad', nonvalide: 'bad', excuse: 'warn', prevu: '' }[p.statut];
        const annPref = s.annule && p.statut === 'prevu'; // examen annulé par la préfecture : il ne l'a pas passé
        const fond = p.statut === 'absent' ? 'l-absent' : p.statut === 'excuse' ? 'l-excuse' : isExam(s.type) ? 'l-exam' : ''; // couleur de la ligne
        return `<tr class="clickable ${fond} ${p.statut === 'excuse' || annPref ? 'annulee' : ''}" data-action="editSeance" data-id="${s.id}">
          <td>${fmtDate(s.date)}</td><td>${horaireP(s, p).debut}–${horaireP(s, p).fin}</td>
          <td><span class="badge ${s.type}">${TYPES[s.type].short}</span>${vehiculeP(p) === 'scooter' ? ' <span class="badge veh-scooter">🛵 Maxi scooter</span>' : ''}${modeDe(s, id) === 'prepa' ? ' <span class="badge prepa">🎯 Prépa exam</span>' : ''}${categorie(s.type) === 'lecon' && modeDe(s, id) === 'blanc' ? ' <span class="badge blanc_plateau">📝 Examen blanc</span>' : ''}${p.grille ? ' ' + resumeGrille(p.grille, baseDe(s.type)) : ''}${modeDe(s, id) === 'evaluation' ? ' <span class="badge">🧭 Évaluation</span>' : ''}${modeDe(s, id) === 'offerte' ? ' <span class="badge ok">🎁 Offerte</span>' : ''}</td>
          <td>${esc(moniteurNom(byId('moniteurs', s.moniteurId)))}</td>
          <td>${annPref ? `<span class="badge warn" title="Il ne l'a pas passé">🚫 Annulé par la préfecture</span>${s.annule.le ? `<div class="small muted">annulé le ${fmtDate(s.annule.le)} · pas passé</div>` : ''}` : `<span class="badge ${cls}">${statutLabelEleve(s, p)}</span>`}</td>
          ${cumul.get(s.id)?.eval || cumul.get(s.id)?.offerte ? `<td class="num" colspan="2"><span class="muted small" title="Pas comptée dans les heures">${cumul.get(s.id).offerte ? '🎁 offerte' : 'hors forfait'} (${fmtH(cumul.get(s.id).h)})</span></td></tr>`
            : `<td class="num">${cumul.has(s.id) ? `<b class="cumul-h">${fmtH(cumul.get(s.id).total)}</b>` : '<span class="muted">—</span>'}</td>
          <td class="num">${cumul.has(s.id) ? cumul.get(s.id).nb : '<span class="muted">—</span>'}</td></tr>`}`;
      }).join('')}</tbody></table></div>` : '<div class="empty">Aucune leçon. Placez-la depuis le planning.</div>';
  } else if (o === 'compte') {
    const factures = DB.factures.filter((f) => f.eleveId === id).sort((x, y) => y.date.localeCompare(x.date));
    const paiements = DB.paiements.filter((p) => p.eleveId === id).sort((x, y) => y.date.localeCompare(x.date));
    contenu = `
      ${blocCompte(id)}
      <div class="cl-bas">
        <div><div class="cl-titre">💶 Paiements <span class="muted">${paiements.length ? eur(paiements.reduce((t, p) => t + Number(p.montant || 0), 0)) : ''}</span></div>
          ${paiements.length ? paiementsCartes(paiements) : '<p class="muted small">Aucun paiement pour l\'instant.</p>'}
          <button class="btn small ghost" data-action="newPaiement" data-eleve="${id}">+ Autre montant</button></div>
        <div><div class="cl-titre">🧾 Factures</div>
          ${factures.length ? facturesTable(factures, false) : '<p class="muted small">Aucune facture.</p>'}
          <button class="btn small ghost" data-action="newFacture" data-eleve="${id}">+ Faire une facture</button></div>
      </div>`;
  } else if (o === 'suivi') {
    contenu = viewSuiviEleve(id);
  } else if (o === 'contrats') {
    contenu = viewContratsEleve(id);
  } else if (o === 'dossier') {
    contenu = viewDossierEleve(id);
  } else {
    // 3 cartes : contact, identité, formation ; ce qui manque est en orange « à compléter »
    const v = (x) => (x ? x : '<span class="ic-manque">à compléter</span>');
    const carte = (ico, titre, coul, lignes) => `<div class="ic-carte" style="--c:${coul}"><div class="ic-tete">${ico} ${titre}</div><div class="ic-corps">${lignes.map(([k, x]) => `<span class="muted">${k}</span><span>${x}</span>`).join('')}</div></div>`;
    contenu = `<div class="ic-grille">
      ${carte('📞', 'Contact', '#0ea5e9', [
        ['Téléphone', v(e.tel && `<a href="tel:${esc(e.tel)}">${esc(e.tel)}</a>`)],
        ['E-mail', v(e.email && `<a href="mailto:${esc(e.email)}">${esc(e.email)}</a>`)],
        ['Adresse', v(esc([e.adresse, [e.cp, e.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')))]])}
      ${carte('🪪', 'Identité', '#8b5cf6', [
        ['Naissance', v(e.naissance && fmtDate(e.naissance))],
        ['Lieu de naissance', v(esc(e.lieuNaissance || ''))],
        ['N° NEPH', v(esc(e.neph || ''))],
        ['Code e-photo', v(esc(e.ephotoCode || ''))]])}
      ${carte('🏍️', 'Formation', '#f97316', [
        ['Auto-école', v(esc(a?.nom || ''))],
        ['Formation', v(esc(e.formation || ''))],
        ['Il roule sur', VEHICULES[vehiculeHabituel(e.id)]],
        ['Code obtenu le', v(e.code && fmtDate(e.code))],
        ...(e.heuresPrevues ? [['Heures prévues', esc(e.heuresPrevues) + ' h']] : []),
        ['Statut', esc(STATUTS_ELEVE[e.statut] || '')]])}
    </div>
    ${e.notes ? `<div class="ic-carte ic-notes" style="--c:#64748b"><div class="ic-tete">📝 Notes</div><div class="ic-texte">${esc(e.notes).replace(/\n/g, '<br>')}</div></div>` : ''}
    <button class="btn" style="margin-top:12px" data-action="editEleve" data-id="${id}">✏️ Modifier</button>`;
  }

  return `
  <div class="toolbar">
    <button class="btn" data-action="backEleves">${UI.retourPlanning ? '◀ Planning' : '◀ Élèves'}</button>
  </div>
  <div class="card">
    <div class="fiche-head">
      <div>
        <h1>${esc(e.prenom)} ${esc(e.nom.toUpperCase())}</h1>
        <div class="row" style="margin-top:4px">${agenceBadge(a)} <span class="muted">${esc(e.formation || '')}</span> <span class="badge veh-${vehiculeHabituel(e.id)}" title="Se change avec ✏️">${VEHICULES[vehiculeHabituel(e.id)]}</span>
          ${e.tel ? `<a class="muted" href="tel:${esc(e.tel)}">📞 ${esc(e.tel)}</a> <a class="btn-wa" href="https://wa.me/${phoneIntl(e.tel)}" target="_blank" rel="noopener" title="Écrire sur WhatsApp">🟢 WhatsApp</a>` : ''}</div>
        ${postitHtml(e, true)}
      </div>
      <div class="row">
        <button class="btn primary" data-action="planifierEleve" data-id="${id}" title="Ouvrir le planning avec cet élève sélectionné">📅 Planifier</button>
        <button class="btn" data-action="carteRdv" data-id="${id}">📇 Carte de RDV</button>
        ${e.statut === 'obtenu' && !e.avisDemande ? `<button class="btn" data-action="feliOuvrir" data-id="${id}" title="Félicitations + demander un avis Google">⭐ Avis</button>` : ''}
        <button class="btn" data-action="editEleve" data-id="${id}">✏️</button>
      </div>
    </div>
    ${(() => {
      // 3 grandes cartes : heures, examen (en rouge), compte
      const c = compteEleve(id);
      const prochains = ['plateau', 'circulation'].map((b) => prochainExamen(id, b)).filter(Boolean).sort((x, y) => (x.date + x.debut).localeCompare(y.date + y.debut));
      const px = prochains[0];
      const pret = tuilePret(e).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const etats = ['plateau', 'circulation'].filter((b) => ex['exam_' + b].txt && ex['exam_' + b].txt !== '—' && !prochainExamen(id, b))
        .map((b) => `<div>${b === 'plateau' ? 'Plateau' : 'Circulation'} : ${ex['exam_' + b].txt}</div>`).join('');
      return `<div class="fiche-tuiles">
      <div class="ft violet"><i>🏍️</i><b>${fmtH(h.plateau + h.circulation)} faites</b>
        <span>+ ${fmtH(h.aVenir)} à venir · plateau ${fmtH(h.plateau)} · circu ${fmtH(h.circulation)}${h.evaluation ? ` · 🧭 éval ${fmtH(h.evaluation)}` : ''}</span>
        ${h.aNoter ? `<em title="Leçons passées dont la présence n'a pas été notée : elles sont comptées comme faites">⚠️ ${fmtH(h.aNoter)} présence à noter</em>` : ''}
        ${(() => { // pas de leçon depuis plus de 2 semaines (et rien de prévu) : à relancer
          if (e.statut && e.statut !== 'en_cours') return '';
          const auj = todayISO();
          const sts = eleveSeances(id).filter((s) => !s.annule && s.eleves.some((q) => q.eleveId === id && q.statut !== 'excuse'));
          if (sts.some((s) => s.date >= auj)) return '';
          const der = sts.filter((s) => s.date < auj).map((s) => s.date).sort().pop();
          if (!der) return '';
          const j = Math.round((parseISO(auj) - parseISO(der)) / 864e5);
          return j > 14 ? `<em title="Aucune leçon prévue">⚠️ dernière leçon il y a ${j} jours</em>` : '';
        })()}</div>
      <div class="ft rouge"><i>🎓</i><b>${px ? `${fmtDate(px.date).slice(0, 5)} à ${px.debut}` : 'Pas d\'examen prévu'}</b>
        <span>${px ? TYPES[px.type].label.toLowerCase() : ''}</span>${etats ? `<div class="ft-l">${etats}</div>` : ''}
        ${prochains.map((x) => `<div class="ft-tags">${alerteHeures(id, x)} ${alertePaiementExamen(id, x.type)} ${prepBadge(preparation(id, x))}</div>`).join('')}
        ${pret ? `<div class="ft-l">${esc(pret)}</div>` : ''}</div>
      <div class="ft ${c.montantNonPaye > 0.005 || c.reste > 0.005 ? 'orange' : 'vert'} clickable" data-action="ongletFiche" data-o="compte"><i>${c.montantNonPaye > 0.005 ? '⚠️' : '💶'}</i>
        <b>${c.montantNonPaye > 0.005 ? eur(c.montantNonPaye) : c.reste > 0.005 ? eur(c.reste) : 'À jour ✅'}</b>
        <span>${c.montantNonPaye > 0.005 ? 'à encaisser' : c.reste > 0.005 ? 'reste à payer' : 'rien à encaisser'} · ${c.forfait ? esc(c.forfait.libelle) : 'sans forfait'}</span></div>
    </div>`; })()}
    <div class="fiche-onglets">
      <button class="${o === 'lecons' ? 'on' : ''}" data-action="ongletFiche" data-o="lecons">🏍️ Leçons</button>
      <button class="${o === 'suivi' ? 'on' : ''}" data-action="ongletFiche" data-o="suivi">📋 Suivi ${(DB.suivi || []).some((x) => x.eleveId === id) ? `<span class="muted small">(${DB.suivi.filter((x) => x.eleveId === id).length})</span>` : ''}</button>
      <button class="${o === 'compte' ? 'on' : ''}" data-action="ongletFiche" data-o="compte">💶 Compte</button>
      <button class="${o === 'contrats' ? 'on' : ''}" data-action="ongletFiche" data-o="contrats">📝 Contrats ${DB.contrats.some((c) => c.eleveId === id && c.statut !== 'signe') ? '<span class="count">!</span>' : ''}</button>
      <button class="${o === 'dossier' ? 'on' : ''}" data-action="ongletFiche" data-o="dossier">📁 Dossier ${etatDossier(e).complet ? '✅' : ''}</button>
      <button class="${o === 'infos' ? 'on' : ''}" data-action="ongletFiche" data-o="infos">👤 Infos</button>
    </div>
    ${contenu}
  </div>`;
}

function openEleve(eleve, { onSaved, onCancel } = {}) {
  const isNew = !eleve.id;
  const e = eleve;
  openModal({
    title: isNew ? 'Nouvel élève' : 'Modifier l\'élève',
    body: `
    <form id="eleve-form" class="form-grid" onsubmit="return false">
      <label class="field"><span>Nom *</span><input name="nom" value="${esc(e.nom || '')}" required></label>
      <label class="field"><span>Prénom *</span><input name="prenom" value="${esc(e.prenom || '')}" required></label>
      <label class="field"><span>Agence d'inscription *</span>
        <select name="agenceId">${DB.agences.map((x) => `<option value="${x.id}" ${e.agenceId === x.id ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}</select></label>
      <label class="field"><span>Formation</span>
        <select name="formation">${FORMATIONS.map((x) => `<option ${e.formation === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
      <div class="field full"><span>Il roule sur</span>
        <div class="seg veh-choix">${Object.entries(VEHICULES).map(([k, l]) => `<label class="${(e.vehicule || 'moto') === k ? 'on' : ''}"><input type="radio" name="vehicule" value="${k}" ${(e.vehicule || 'moto') === k ? 'checked' : ''} onchange="this.closest('.veh-choix').querySelectorAll('label').forEach((x) => x.classList.toggle('on', x.contains(this)))"> ${l}</label>`).join('')}</div></div>
      <label class="field"><span>Téléphone</span><input name="tel" type="tel" value="${esc(e.tel || '')}"></label>
      <label class="field"><span>E-mail</span><input name="email" type="email" value="${esc(e.email || '')}"></label>
      ${isNew ? `<label class="field"><span>📦 Forfait choisi</span>
        <select name="forfaitId"><option value="">— À choisir plus tard —</option>${DB.prestations.filter((x) => heuresDuForfait(x) > 0 || /forfait/i.test(x.libelle)).map((x) => `<option value="${x.id}">${esc(x.libelle)} — ${prixAffiche(x)}</option>`).join('')}</select>
        <span class="small muted">Le prix est celui de l'auto-école choisie au-dessus.</span></label>
` : ''}
      <details class="full" ${isNew ? '' : 'open'}>
        <summary class="muted">Plus d'informations (adresse, NEPH, code…)</summary>
        <div class="form-grid" style="margin-top:10px">
          <label class="field full"><span>Adresse</span><input name="adresse" value="${esc(e.adresse || '')}"></label>
          <label class="field"><span>Code postal</span><input name="cp" inputmode="numeric" maxlength="5" autocomplete="postal-code" value="${esc(e.cp || '')}"></label>
          <label class="field"><span>Ville</span><input name="ville" value="${esc(e.ville || '')}"></label>
          <label class="field"><span>Date de naissance</span><input name="naissance" type="date" value="${esc(e.naissance || '')}"></label>
          <label class="field"><span>Lieu de naissance</span><input name="lieuNaissance" placeholder="Ville (département ou pays)" value="${esc(e.lieuNaissance || '')}"></label>
          <label class="field"><span>N° NEPH</span><input name="neph" value="${esc(e.neph || '')}"></label>
          <label class="field"><span>Code e-photo (ANTS)</span><input name="ephotoCode" autocapitalize="characters" value="${esc(e.ephotoCode || '')}"></label>
          <label class="field"><span>Code obtenu le</span><input name="code" type="date" value="${esc(e.code || '')}"></label>
          <label class="field"><span>🤝 Parrainé par</span>
            <select name="parrainId"><option value="">—</option>${DB.eleves.filter((x) => x.id !== e.id).slice().sort(triNom).map((x) => `<option value="${x.id}" ${e.parrainId === x.id ? 'selected' : ''}>${esc(eleveNom(x))}</option>`).join('')}</select></label>
          <label class="field"><span>Heures prévues (évaluation)</span><input name="heuresPrevues" type="number" min="0" value="${esc(e.heuresPrevues || '')}"></label>
          <label class="field"><span>Statut</span>
            <select name="statut">${Object.entries(STATUTS_ELEVE).map(([k, l]) => `<option value="${k}" ${(e.statut || 'en_cours') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field full"><span>Notes</span><textarea name="notes">${esc(e.notes || '')}</textarea></label>
        </div>
      </details>
    </form>`,
    foot: `
      ${!isNew ? `<div class="left"><button class="btn danger" data-action="deleteEleve" data-id="${e.id}">Supprimer</button></div>` : ''}
      <button class="btn" id="cancel-eleve">Annuler</button>
      <button class="btn primary" id="save-eleve">Enregistrer</button>`,
    onMount: (m) => {
      $('#cancel-eleve', m).addEventListener('click', () => { closeModal(); if (onCancel) onCancel(); });
      $('#save-eleve', m).addEventListener('click', () => {
        const form = $('#eleve-form');
        if (!form.reportValidity()) return;
        const data = formData(form);
        const { forfaitId } = data; delete data.forfaitId;
        let target;
        if (isNew) {
          target = { id: uid(), inscription: todayISO(), ...data }; DB.eleves.push(target);
          const pr = forfaitId && byId('prestations', forfaitId);
          if (pr) { const xp = prixAvecPromo(pr, target.agenceId); target.forfait = { prestationId: pr.id, libelle: pr.libelle, prix: round2(xp.prix), heures: heuresDuForfait(pr), date: todayISO() }; if (xp.promo) target.forfait.promo = promoInfo(xp); }
        }
        else {
          target = byId('eleves', e.id);
          const avantVeh = target.vehicule || 'moto';
          Object.assign(target, data);
          // moto ↔ maxi scooter : on met à jour ses leçons et examens à venir
          if ((target.vehicule || 'moto') !== avantVeh) {
            const auj = todayISO();
            for (const x of DB.seances) if (x.date >= auj) for (const q of x.eleves) if (q.eleveId === target.id && q.statut === 'prevu') q.vehicule = target.vehicule;
          }
        }
        const nouveauParrain = target.parrainId && target.parrainId !== e.parrainId;
        save();
        closeModal();
        toast('Élève enregistré');
        if (nouveauParrain) setTimeout(() => annoncerParrainage(target), 1200);
        if (onSaved) onSaved(target); else { if (isNew) { UI.eleveOuvert = target.id; UI.ongletFiche = 'lecons'; setTimeout(() => proposerBienvenue(target.id), 400); } render(); }
      });
    },
  });
}

/* ---------------------------------------------------------------------
   PAIEMENTS
   --------------------------------------------------------------------- */
function facturesTable(list, withEleve = true) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>N°</th><th>Date</th>${withEleve ? '<th>Élève</th>' : ''}<th class="num">Montant</th><th>Statut</th><th></th></tr></thead>
    <tbody>${list.map((f) => {
      const t = factureTotaux(f);
      const st = factureStatut(f);
      return `<tr class="clickable" data-action="editFacture" data-id="${f.id}">
        <td><strong>${esc(f.numero)}</strong></td>
        <td>${fmtDate(f.date)}</td>
        ${withEleve ? `<td>${esc(eleveNom(byId('eleves', f.eleveId)))}</td>` : ''}
        <td class="num">${eur(t.ttc)}</td>
        <td><span class="badge ${st.key}">${st.label}</span></td>
        <td class="num"><button class="btn small" data-action="sendFacture" data-id="${f.id}" title="Envoyer">📤 Envoyer</button></td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

function paiementsTable(list, withEleve = true) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>Date</th>${withEleve ? '<th>Élève</th>' : ''}<th>Mode</th><th class="num">Montant</th></tr></thead>
    <tbody>${list.map((p) => `
      <tr class="clickable" data-action="editPaiement" data-id="${p.id}">
        <td>${fmtDate(p.date)}</td>
        ${withEleve ? `<td>${esc(eleveNom(byId('eleves', p.eleveId)))}</td>` : ''}
        <td>${modeAvecIcone(p.mode)}${p.reference ? ` <span class="muted small">${esc(p.reference)}</span>` : ''}${p.pour ? `<div class="small muted">pour : ${esc(p.pour)}</div>` : ''}</td>
        <td class="num"><strong>${eur(p.montant)}</strong></td>
      </tr>`).join('')}</tbody></table></div>`;
}

// Élève suivi dans Go Moto : il conduit (leçon, examen), paie ou s'est inscrit depuis la date « Compté à partir du ».
// Ceux-là : tout leur compte est compté, même avant. Les anciens qui ne conduisent plus : pas comptés.
function actifDepuis(e) {
  const debut = DB.settings.debutComptes || '';
  return !debut || (e.inscription || '') >= debut
    || DB.paiements.some((p) => p.eleveId === e.id && p.date >= debut && !p.reprise)
    || eleveSeances(e.id).some((s) => s.date >= debut && s.eleves.some((q) => q.eleveId === e.id && q.statut !== 'excuse'));
}
function viewPaiements() {
  const okAgence = (eid) => !UI.filtreAgence || byId('eleves', eid)?.agenceId === UI.filtreAgence;
  const factures = DB.factures.filter((f) => okAgence(f.eleveId)).sort((a, b) => (b.date + b.numero).localeCompare(a.date + a.numero));
  const paiements = DB.paiements.filter((p) => okAgence(p.eleveId)).sort((a, b) => b.date.localeCompare(a.date));
  const encMois = paiements.filter((p) => p.date.startsWith(todayISO().slice(0, 7))).reduce((s, p) => s + Number(p.montant || 0), 0);
  // on ne compte que les élèves suivis depuis la date choisie (avant : dans AGX)
  const debut = DB.settings.debutComptes || '';
  const comptes = DB.eleves.filter((e) => (!UI.filtreAgence || e.agenceId === UI.filtreAgence) && actifDepuis(e)).map((e) => ({ e, c: compteEleve(e.id) }));
  const impayes = comptes.reduce((s, r) => s + Math.max(0, r.c.reste), 0);
  const nonPayees = comptes.reduce((s, r) => s + r.c.montantNonPaye, 0);
  const o = UI.ongletPaiements;

  let contenu = '';
  if (o === 'factures') contenu = factures.length ? facturesTable(factures) : '<div class="card empty">Aucune facture.</div>';
  else if (o === 'encaissements') {
    const duMois = paiements.filter((p) => p.date.startsWith(UI.moisEnc));
    const parMode = {};
    for (const p of duMois) parMode[p.mode] = (parMode[p.mode] || 0) + Number(p.montant || 0);
    contenu = `
      <div class="row" style="margin-bottom:10px">
        <input type="month" value="${UI.moisEnc}" data-on-change="moisEnc" style="width:auto">
        <strong>Total : ${eur(duMois.reduce((s, p) => s + Number(p.montant || 0), 0))}</strong>
        <span class="muted small">${Object.entries(parMode).map(([k, v]) => `${esc(k)} ${eur(v)}`).join(' · ')}</span>
      </div>
      ${duMois.length ? paiementsTable(duMois) : '<div class="card empty">Aucun paiement ce mois-ci.</div>'}`;
  } else {
    const rows = comptes.filter((r) => r.c.reste > 0.005 || r.c.montantNonPaye > 0.005).sort((a, b) => (b.c.nonPayeFait - a.c.nonPayeFait) || (b.c.montantNonPaye - a.c.montantNonPaye) || (b.c.reste - a.c.reste));
    contenu = rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Élève</th><th>Agence</th><th>Forfait</th><th class="num">Heures posées non payées</th><th class="num">Déjà payé</th><th class="num">Reste à payer</th></tr></thead>
      <tbody>${rows.map(({ e, c }) => `
        <tr class="clickable" data-action="openFicheCompte" data-id="${e.id}">
          <td><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</td>
          <td>${agenceBadge(agenceDe(e))}</td>
          <td class="small">${c.forfait ? esc(c.forfait.libelle) : '<span class="badge">sans forfait</span>'}</td>
          <td class="num">${c.montantNonPaye > 0.005 ? `<span class="badge ${c.nonPayeFait > 0 ? 'bad' : 'warn'}">⚠️ ${fmtH(c.heuresNonPayees)} · ${eur(c.montantNonPaye)}</span>` : '—'}</td>
          <td class="num">${eur(c.paye)}</td>
          <td class="num"><strong class="txt-bad">${eur(Math.max(0, c.reste))}</strong></td>
        </tr>`).join('')}</tbody></table></div>` : '<div class="card empty">Tout est à jour 👍</div>';
  }

  return `
  <div class="toolbar">
    <h1>Paiements</h1>
    <div class="spacer"></div>
    ${agenceSelect(UI.filtreAgence, 'filtreAgence')}
    <button class="btn primary" data-action="newPaiement">💶 Encaisser</button>
    <button class="btn pastille-pl plus" data-action="menuPaiements" data-debut="${esc(debut)}" title="Facture, reprise des paiements, export comptable">⋯</button>
  </div>
  ${(() => { // caisse du jour : ce qui a été encaissé aujourd'hui, par mode
    const auj = paiements.filter((p) => p.date === todayISO());
    const par = {}; for (const p of auj) par[p.mode || 'Autre'] = (par[p.mode || 'Autre'] || 0) + Number(p.montant || 0);
    const modes = ['CB', 'Espèces', 'Chèque', ...Object.keys(par).filter((k) => !['CB', 'Espèces', 'Chèque'].includes(k))];
    return `<div class="caisse-jour"><b>💶 Aujourd'hui</b>${modes.map((k) => `<span>${esc(k)} <b>${eur(par[k] || 0)}</b></span>`).join('')}<span class="cj-tot">Total <b>${eur(auj.reduce((s, p) => s + Number(p.montant || 0), 0))}</b></span></div>`;
  })()}
  <div class="pay-tuiles">
    <div class="pt-t vert"><i>💰</i><b>${eur(encMois)}</b><span>encaissé ce mois</span></div>
    <div class="pt-t orange"><i>⚠️</i><b>${eur(impayes)}</b><span>reste à encaisser</span></div>
    <div class="pt-t violet"><i>🏍️</i><b>${eur(nonPayees)}</b><span>heures posées non payées</span></div>
  </div>
  <div class="fiche-onglets" style="margin:0 0 12px">
    <button class="${o === 'factures' ? 'on' : ''}" data-action="ongletPaiements" data-o="factures">🧾 Factures</button>
    <button class="${o === 'encaissements' ? 'on' : ''}" data-action="ongletPaiements" data-o="encaissements">💶 Encaissements</button>
    <button class="${o === 'aregler' ? 'on' : ''}" data-action="ongletPaiements" data-o="aregler">⚠️ À régler</button>
  </div>
  ${contenu}`;
}

/* ---------------------------------------------------------------------
   Factures
   --------------------------------------------------------------------- */
let draftFacture = null;

// Numéro de passage d'un élève à une épreuve : 1 = premier passage, 2 = 1er repassage…
function numeroPassage(eleveId, s) {
  const avant = DB.seances.filter((x) => x.type === s.type && x.id !== s.id && (x.date + x.debut) < (s.date + s.debut)
    && x.eleves.some((p) => p.eleveId === eleveId && ['admis', 'ajourne', 'nonexam', 'absent'].includes(p.statut)));
  return avant.length + 1;
}

function ligneSeance(s, eleveId) {
  const p = s.eleves.find((x) => x.eleveId === eleveId);
  if (isExam(s.type)) {
    const n = numeroPassage(eleveId, s);
    const epreuve = TYPES[s.type].label.toLowerCase();
    const lieu = s.lieu ? ' - ' + s.lieu : '';
    if (n === 1) {
      const prix = DB.settings.tarifExamen[s.type] || 0;
      return { libelle: `Accompagnement ${epreuve} du ${fmtDate(s.date)}${lieu} (1er passage${prix ? '' : ' - offert'})`, qte: 1, pu: prix, seanceId: s.id };
    }
    return { libelle: `Frais de repassage ${epreuve} du ${fmtDate(s.date)}${lieu} (${n}e passage)`, qte: 1, pu: DB.settings.fraisRepassage[s.type] || 0, seanceId: s.id };
  }
  if (modeDe(s, eleveId) === 'offerte') {
    const hz = horaireP(s, p);
    return { libelle: `Leçon ${TYPES[s.type].label.toLowerCase()} du ${fmtDate(s.date)} ${hz.debut}-${hz.fin} (offerte)`, qte: round2(durP(s, p)), pu: 0, seanceId: s.id };
  }
  if (modeDe(s, eleveId) === 'evaluation') {
    const hz = horaireP(s, p);
    return { libelle: `Évaluation de départ du ${fmtDate(s.date)} ${hz.debut}-${hz.fin}${p?.statut === 'absent' ? ' (absence non excusée)' : ''}`, qte: 1, pu: prixEvaluation(eleveId), seanceId: s.id };
  }
  const hz = horaireP(s, p);
  return {
    libelle: `${modeDe(s, eleveId) === 'blanc' ? 'Examen blanc ' + baseDe(s.type) : 'Leçon ' + TYPES[s.type].label.toLowerCase() + (modeDe(s, eleveId) === 'prepa' ? ' (préparation examen)' : '')} du ${fmtDate(s.date)} ${hz.debut}-${hz.fin}${p?.statut === 'absent' ? ' (absence non excusée)' : ''}`,
    qte: round2(durP(s, p)),
    pu: DB.settings.tarifHeure[baseDe(s.type)] || 0,
    seanceId: s.id,
  };
}

function openFacture(f) {
  const isNew = !f.id;
  draftFacture = JSON.parse(JSON.stringify(f));
  const eleve = byId('eleves', draftFacture.eleveId);
  const dispo = draftFacture.eleveId ? nonFactures(draftFacture.eleveId).filter((x) => !draftFacture.lignes.some((l) => l.seanceId === x.seance.id)) : [];

  openModal({
    title: isNew ? 'Nouvelle facture' : `Facture ${esc(f.numero)}`,
    wide: true,
    body: `
    <form id="facture-form" class="form-grid" onsubmit="return false">
      <label class="field"><span>Élève</span>
        <select name="eleveId" data-on-change="factureEleve" ${isNew ? '' : 'disabled'}>
          <option value="">— Choisir —</option>
          ${DB.eleves.slice().sort(triNom).map((e) => `<option value="${e.id}" ${draftFacture.eleveId === e.id ? 'selected' : ''}>${esc(e.nom.toUpperCase())} ${esc(e.prenom)}</option>`).join('')}
        </select></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${draftFacture.date}"></label>
    </form>
    <h3 style="margin-top:14px">Lignes</h3>
    <div class="table-wrap lines-table"><table>
      <thead><tr><th>Désignation</th><th class="num" style="width:80px">Qté</th><th class="num" style="width:110px">Prix TTC</th><th class="num" style="width:100px">Total</th><th style="width:40px"></th></tr></thead>
      <tbody id="lignes"></tbody>
      <tfoot><tr><td colspan="3" class="right"><strong>Total TTC</strong></td><td class="num"><strong id="total-ttc"></strong></td><td></td></tr></tfoot>
    </table></div>
    <select id="add-presta" style="max-width:340px;margin-top:8px">
      <option value="">+ Ajouter une ligne…</option>
      ${DB.prestations.map((p) => `<option value="${p.id}">${esc(p.libelle)} — ${eur(prixPour(p, byId('eleves', draftFacture.eleveId)?.agenceId))}</option>`).join('')}
      <option value="__plateau">Heure plateau — ${eur(DB.settings.tarifHeure.plateau)}</option>
      <option value="__circulation">Heure circulation — ${eur(DB.settings.tarifHeure.circulation)}</option>
      <option value="__libre">Ligne libre</option>
    </select>
    ${dispo.length ? `
      <h3 style="margin-top:14px">Autres leçons de ${esc(eleveNom(eleve))} pas encore facturées</h3>
      <div class="check-list" id="dispo-lecons">
        ${dispo.map((x) => `<label><input type="checkbox" value="${x.seance.id}">
          ${fmtDate(x.seance.date)} ${x.seance.debut} · ${TYPES[x.seance.type].short} · ${fmtH(durH(x.seance))} · <span class="muted">${statutLabel(x.seance.type, x.part.statut)}</span></label>`).join('')}
      </div>
      <button class="btn small" style="margin-top:6px" data-action="factureAddLecons">Ajouter les leçons cochées</button>` : ''}
    `,
    foot: `
      ${!isNew ? `<div class="left"><button class="btn danger" data-action="deleteFacture" data-id="${f.id}">Supprimer</button></div>` : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      ${!isNew ? `<button class="btn" data-action="sendFacture" data-id="${f.id}">📤 Envoyer</button>` : ''}
      <button class="btn primary" data-action="saveFacture">${isNew ? 'Créer et envoyer' : 'Enregistrer'}</button>`,
    onMount: (m) => {
      renderLignes();
      $('#add-presta', m).addEventListener('change', (ev) => {
        const v = ev.target.value;
        if (!v) return;
        if (v === '__libre') draftFacture.lignes.push({ libelle: '', qte: 1, pu: 0 });
        else if (v === '__plateau' || v === '__circulation') {
          const t = v.slice(2);
          draftFacture.lignes.push({ libelle: `Heure de conduite ${TYPES[t].label.toLowerCase()}`, qte: 1, pu: DB.settings.tarifHeure[t] });
        } else {
          const p = byId('prestations', v);
          draftFacture.lignes.push({ libelle: p.libelle, qte: 1, pu: prixPour(p, byId('eleves', draftFacture.eleveId)?.agenceId) });
        }
        ev.target.value = '';
        renderLignes();
      });
    },
  });
}

function renderLignes() {
  $('#lignes').innerHTML = draftFacture.lignes.length ? draftFacture.lignes.map((l, i) => `
    <tr>
      <td><input data-on-input="ligneEdit" data-i="${i}" data-k="libelle" value="${esc(l.libelle)}"></td>
      <td><input data-on-input="ligneEdit" data-i="${i}" data-k="qte" type="number" step="0.25" min="0" value="${l.qte}" class="right"></td>
      <td><input data-on-input="ligneEdit" data-i="${i}" data-k="pu" type="number" step="0.01" value="${l.pu}" class="right"></td>
      <td class="num" id="lt-${i}">${eur(l.qte * l.pu)}</td>
      <td><button class="btn small ghost" data-action="ligneDel" data-i="${i}">✕</button></td>
    </tr>`).join('') : '<tr><td colspan="5" class="muted">Aucune ligne.</td></tr>';
  updateTotalFacture();
}
function updateTotalFacture() {
  $('#total-ttc').textContent = eur(draftFacture.lignes.reduce((s, l) => s + (Number(l.qte) || 0) * (Number(l.pu) || 0), 0));
}

async function saveFacture() {
  const form = formData($('#facture-form'));
  const isNew = !draftFacture.id;
  if (isNew) draftFacture.eleveId = form.eleveId;
  draftFacture.date = form.date || todayISO();
  draftFacture.lignes = draftFacture.lignes.map((l) => ({ ...l, qte: Number(l.qte) || 0, pu: Number(l.pu) || 0 }));
  if (!draftFacture.eleveId) return toast("Choisissez l'élève", true);
  if (!draftFacture.lignes.length) return toast('Ajoutez au moins une ligne', true);

  let f;
  if (isNew) {
    const ent = DB.entreprise;
    const ag = byId('agences', byId('eleves', draftFacture.eleveId)?.agenceId);
    const parAgence = DB.settings.numerotationParAgence && ag;
    const cle = parAgence ? 'a_' + ag.id : 'n';
    ent.compteurs = ent.compteurs || {};
    let n;
    if (Cloud.actif) {
      try { n = await Cloud.nextNumero(cle); }
      catch (e) { return toast('Connexion nécessaire pour numéroter la facture : ' + e.message, true); }
    } else n = (Number(parAgence ? ent.compteurs[cle] : ent.compteur) || 0) + 1;
    if (parAgence) ent.compteurs[cle] = n; else ent.compteur = n;
    draftFacture.id = uid();
    draftFacture.numero = `${parAgence ? prefixeFactureDe(ag) : ent.prefixe || 'F'}-${draftFacture.date.slice(0, 4)}-${String(n).padStart(4, '0')}`;
    draftFacture.tva = Number(ent.tva) || 0;
    draftFacture.agenceId = byId('eleves', draftFacture.eleveId)?.agenceId || '';
    DB.factures.push(draftFacture);
    f = draftFacture;
  } else {
    f = byId('factures', draftFacture.id);
    Object.assign(f, draftFacture);
  }
  for (const s of DB.seances) for (const p of s.eleves) if (p.factureId === f.id) delete p.factureId;
  for (const l of f.lignes) {
    const p = l.seanceId && byId('seances', l.seanceId)?.eleves.find((x) => x.eleveId === f.eleveId);
    if (p) p.factureId = f.id;
  }
  save();
  closeModal();
  toast(`Facture ${f.numero} enregistrée`);
  render();
  if (isNew) sendFacture(f.id);
}

/* ---------------------------------------------------------------------
   Paiements
   --------------------------------------------------------------------- */
function openPaiement(p, avecPostes) {
  const isNew = !p.id;
  // choisir ce que l'élève paie (évaluation, heures, frais…) : le montant se calcule tout seul
  // options à ajouter à la main : elles s'ajoutent à ce qu'il doit, et sont payées tout de suite
  const fraisMain = (eid) => {
    const e = byId('eleves', eid); const fr = DB.settings.fraisRepassage || {};
    const dossier = DB.prestations.find((x) => /dossier|inscription/i.test(x.libelle));
    return [
      { k: 'm_rep_p', lib: '🔁 Repassage examen plateau', m: fr.exam_plateau || 0 },
      { k: 'm_rep_c', lib: '🔁 Repassage examen circulation', m: fr.exam_circulation || 0 },
      { k: 'm_ex_p', lib: '🎓 Examen plateau', m: DB.settings.tarifExamen?.exam_plateau || 0 },
      { k: 'm_ex_c', lib: '🎓 Examen circulation', m: DB.settings.tarifExamen?.exam_circulation || 0 },
      ...(dossier ? [{ k: 'm_dossier', lib: `🧾 ${dossier.libelle}`, m: prixPour(dossier, e?.agenceId) }] : []),
      { k: 'm_eval', lib: '🧭 Évaluation de départ', m: eid ? prixEvaluation(eid) : '' },
      { k: 'm_prepa_p', lib: '🎯 Préparation examen plateau', m: (() => { const pr = prestationPrepa('plateau'); return pr ? prixPour(pr, e?.agenceId) : ''; })() },
      { k: 'm_prepa_c', lib: '🎯 Préparation examen circulation', m: (() => { const pr = prestationPrepa('circulation'); return pr ? prixPour(pr, e?.agenceId) : ''; })() },
      { k: 'm_autre', lib: '✏️ Autre', m: '', libre: true },
    ];
  };
  const fraisHtml = (eid) => `<details class="pay-main"><summary>➕ Ajouter à la main (repassage, examen…)</summary>${fraisMain(eid).map((x) => `<div class="pay-poste"><label><input type="checkbox" style="width:auto" data-k="${x.k}" data-m="0" data-main="1" data-lib="${esc(x.lib.replace(/^\S+\s/, ''))}"><span>${x.libre ? `<input class="pay-libre" data-k="${x.k}" placeholder="Autre : précisez" style="width:170px">` : esc(x.lib)}</span></label><span class="pay-poste-m"><input type="number" step="0.01" min="0" value="${x.m}" data-k="${x.k}" placeholder="montant"> €</span></div>`).join('')}</details>`;
  const postesHtml = (eid) => {
    const postes = eid ? postesAEncaisser(eid) : [];
    if (!eid) return '';
    if (!postes.length) return `<div class="pay-postes"><div class="lbl" style="margin:0 0 4px">Ce qu'il paie</div>${fraisHtml(eid)}</div>`;
    const coches = avecPostes ? new Set(postes.filter((x) => x.k !== 'forfait').map((x) => x.k)) : new Set();
    return `<div class="pay-postes"><div class="lbl" style="margin:0 0 4px">Ce qu'il paie</div>${postes.map((x) => `<div class="pay-poste"><label><input type="checkbox" style="width:auto" data-k="${x.k}" data-m="${x.m}" data-lib="${esc(x.lib.replace(/^\S+\s/, ''))}" ${coches.has(x.k) ? 'checked' : ''}><span>${esc(x.lib)}</span></label><span class="pay-poste-m"><input type="number" step="0.01" min="0" max="${x.m}" value="${x.m}" data-k="${x.k}" aria-label="Montant pour ${esc(x.lib)}" title="Vous pouvez n'en encaisser qu'une partie (dû : ${eur(x.m)})"> €</span></div>`).join('')}${fraisHtml(eid)}</div>`;
  };
  const facturesDe = (eid) => DB.factures.filter((f) => f.eleveId === eid);
  const premiereDue = (eid) => facturesDe(eid).filter((f) => factureStatut(f).key !== 'ok').sort((a, b) => a.date.localeCompare(b.date))[0];
  const optsFactures = (eid, sel) => `<option value="">— Aucune (acompte) —</option>` + facturesDe(eid).map((f) => {
    const reste = factureTotaux(f).ttc - facturePaye(f);
    return `<option value="${f.id}" ${sel === f.id ? 'selected' : ''}>${esc(f.numero)} — reste ${eur(Math.max(0, reste))}</option>`;
  }).join('');

  openModal({
    title: isNew ? 'Encaisser un paiement' : 'Paiement',
    body: `
    <form id="paiement-form" class="form-grid" onsubmit="return false">
      <label class="field full"><span>Élève *</span>
        <select name="eleveId" id="pay-eleve" required>
          <option value="">— Choisir —</option>
          ${DB.eleves.slice().sort(triNom).map((e) => `<option value="${e.id}" ${p.eleveId === e.id ? 'selected' : ''}>${esc(e.nom.toUpperCase())} ${esc(e.prenom)}</option>`).join('')}
        </select></label>
      ${isNew ? `<div class="field full" id="pay-postes">${postesHtml(p.eleveId)}</div>` : ''}
      <label class="field"><span>Montant (€) *</span><input type="number" name="montant" step="0.01" min="0.01" value="${p.montant ?? ''}" required id="pay-montant" class="pay-montant-gros"></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${p.date || todayISO()}" required></label>
      <div class="field full"><span>Mode</span><input type="hidden" name="mode" id="pay-mode" value="${esc(p.mode || MODES_PAIEMENT[0])}">
        <div class="pay-modes">${MODES_PAIEMENT.map((m) => `<button type="button" class="${(p.mode || MODES_PAIEMENT[0]) === m ? 'on' : ''}" data-m="${esc(m)}"><i>${ICONE_MODE[m] || '…'}</i>${esc(m)}</button>`).join('')}</div></div>
      <label class="field" id="pay-facture-l"><span>Pour la facture</span>
        <select name="factureId" id="pay-facture">${optsFactures(p.eleveId, p.factureId)}</select></label>
      <label class="field full" id="pay-ref-l"><span>Référence (n° de chèque, virement…)</span><input name="reference" value="${esc(p.reference || '')}"></label>
      ${p.pour ? `<div class="field full small muted">Pour : ${esc(p.pour)}</div>` : ''}
    </form>`,
    foot: `
      ${!isNew ? `<div class="left"><button class="btn danger" data-action="deletePaiement" data-id="${p.id}">Supprimer</button><button class="btn" data-action="recu" data-id="${p.id}">🧾 Reçu</button></div>` : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" id="save-paiement">Enregistrer</button>`,
    onMount: (m) => {
      const fillReste = () => {
        const f = byId('factures', $('#pay-facture').value);
        if (f) $('#pay-montant').value = round2(Math.max(0, factureTotaux(f).ttc - facturePaye(f)));
      };
      // « Pour la facture » seulement s'il a des factures ; « Référence » pour un chèque ou un virement
      const majChamps = () => {
        const eid = $('#pay-eleve').value;
        $('#pay-facture-l').hidden = !facturesDe(eid).length && !$('#pay-facture').value;
        $('#pay-ref-l').hidden = !['Chèque', 'Virement'].includes($('#pay-mode').value) && !$('#paiement-form [name=reference]').value;
      };
      $$('.pay-modes button', m).forEach((b) => b.addEventListener('click', () => {
        $$('.pay-modes button', m).forEach((x) => x.classList.toggle('on', x === b));
        $('#pay-mode').value = b.dataset.m; majChamps();
      }));
      $('#pay-eleve', m).addEventListener('change', () => setTimeout(majChamps, 0));
      majChamps();
      const preselect = (eid) => {
        $('#pay-facture').innerHTML = optsFactures(eid, '');
        const due = premiereDue(eid);
        if (due) { $('#pay-facture').value = due.id; fillReste(); }
      };
      const recalculer = (forcer) => {
        const cases = $$('#pay-postes input[type=checkbox]');
        if (!cases.length) return;
        const choisis = cases.filter((x) => x.checked);
        if (!choisis.length && !forcer) return; // rien de coché : on garde le montant (facture, saisie…)
        const montantDe = (x) => Number($(`#pay-postes .pay-poste-m input[data-k="${x.dataset.k}"]`)?.value) || 0;
        $('#pay-montant').value = choisis.length ? round2(choisis.reduce((t, x) => t + montantDe(x), 0)) : '';
      };
      m.addEventListener('change', (ev) => { if (ev.target.closest('#pay-postes')) recalculer(true); });
      // taper un montant à côté d'une ligne la coche et met le total à jour (ex. 400 € sur les heures faites)
      m.addEventListener('input', (ev) => {
        const inp = ev.target.closest('#pay-postes .pay-poste-m input'); if (!inp) return;
        const c = $(`#pay-postes input[type=checkbox][data-k="${inp.dataset.k}"]`); if (c) c.checked = Number(inp.value) > 0;
        recalculer(true);
      });
      $('#pay-eleve', m).addEventListener('change', (ev) => { const b = $('#pay-postes'); if (b) b.innerHTML = postesHtml(ev.target.value); preselect(ev.target.value); recalculer(); });
      $('#pay-facture', m).addEventListener('change', fillReste);
      if (isNew && p.eleveId) { preselect(p.eleveId); recalculer(); }
      $('#save-paiement', m).addEventListener('click', () => {
        const form = $('#paiement-form');
        if (!form.reportValidity()) return;
        const data = formData(form);
        data.montant = round2(data.montant);
        const manuels = [];
        const pour = $$('#pay-postes input[type=checkbox]:checked').map((x) => {
          const v = Number($(`#pay-postes .pay-poste-m input[data-k="${x.dataset.k}"]`)?.value) || 0;
          if (x.dataset.main) {
            const lib = x.dataset.k === 'm_autre' ? ($('#pay-postes .pay-libre')?.value.trim() || 'Autre') : x.dataset.lib;
            // prépa examen : le paiement va sur les heures (posées ou à poser), rien n'est ajouté à payer
            if (v > 0 && !/^m_prepa/.test(x.dataset.k)) manuels.push({ id: uid(), libelle: lib, montant: round2(v), date: data.date || todayISO() });
            return `${lib} (${eur(v)})`;
          }
          return Math.abs(v - Number(x.dataset.m)) > 0.005 ? `${x.dataset.lib} (${eur(v)})` : x.dataset.lib;
        });
        if (manuels.length) { const el = byId('eleves', data.eleveId); if (el) el.fraisManuels = (el.fraisManuels || []).concat(manuels); }
        if (pour.length) data.pour = pour.join(', ');
        const nouveau = isNew ? { id: uid(), ...data } : null;
        if (isNew) DB.paiements.push(nouveau);
        else Object.assign(byId('paiements', p.id), data);
        save();
        closeModal();
        toast(`Paiement de ${eur(data.montant)} enregistré`);
        render();
        if (nouveau) openRecu(nouveau.id); // reçu prêt à envoyer, comme la carte de RDV
      });
    },
  });
}

/* ---------------------------------------------------------------------
   PDF : facture & carte de rendez-vous
   --------------------------------------------------------------------- */
// Couleurs des documents PDF (carte de RDV, facture, contrat) — au choix dans Paramètres
const PALETTES = {
  orange: { nom: 'Orange & ardoise', fonce: [30, 41, 59], accent: [249, 115, 22], clair: [255, 237, 213] },
  marine: { nom: 'Bleu marine', fonce: [23, 37, 84], accent: [37, 99, 235], clair: [219, 234, 254] },
  turquoise: { nom: 'Vert turquoise', fonce: [19, 78, 74], accent: [20, 184, 166], clair: [204, 251, 241] },
  bordeaux: { nom: 'Bordeaux', fonce: [76, 5, 25], accent: [190, 18, 60], clair: [255, 228, 230] },
  violet: { nom: 'Violet', fonce: [46, 16, 101], accent: [124, 58, 237], clair: [237, 233, 254] },
  noir: { nom: 'Noir & or', fonce: [23, 23, 23], accent: [202, 138, 4], clair: [254, 249, 195] },
  rouge: { nom: 'Rouge & gris', fonce: [31, 41, 55], accent: [220, 38, 38], clair: [254, 226, 226] },
  gris: { nom: 'Sobre (gris)', fonce: [55, 65, 81], accent: [107, 114, 128], clair: [243, 244, 246] },
  bleuRose: { nom: 'Bleu clair & rose', fonce: [14, 165, 233], accent: [236, 72, 153], clair: [252, 231, 243], encre: [3, 105, 161] },
  vert: { nom: 'Vert', fonce: [20, 83, 45], accent: [34, 197, 94], clair: [220, 252, 231], encre: [21, 128, 61] },
  vertGris: { nom: 'Vert & gris', fonce: [75, 85, 99], accent: [22, 163, 74], clair: [220, 252, 231], encre: [21, 128, 61] },
  jaune: { nom: 'Jaune', fonce: [250, 204, 21], accent: [234, 179, 8], clair: [254, 249, 195], encre: [133, 77, 14], surFonce: [41, 37, 36], sousFonce: [87, 83, 78], surAccent: [41, 37, 36] },
};
// Couleur du texte posé sur la couleur foncée / sur l'accent (blanc, sauf palettes claires comme le jaune)
const surFonce = () => palette().surFonce || [255, 255, 255];
const sousFonce = () => palette().sousFonce || [226, 232, 240];
const surAccent = () => palette().surAccent || [255, 255, 255];
// Auto-école du document en cours de création (sa couleur passe avant la couleur générale)
let PDF_AGENCE = null;
const palette = () => PALETTES[PDF_AGENCE && PDF_AGENCE.couleursPdf] || PALETTES[DB.settings.couleursPdf] || PALETTES.orange;

function pdfText(s) {
  return String(s ?? '').replace(/[  ]/g, ' ').replace(/→/g, '->').replace(/[’]/g, "'").replace(/[“”]/g, '"').replace(/³/g, '3');
}

// buildFacturePdf et buildCarteRdvPdf : voir pdfdesign.js

// Lien « Ajouter à mon agenda » : une petite page de l'appli (agenda.html) qui lit les RDV dans le lien
// et crée le fichier agenda (iPhone, Android, Outlook) ou ouvre Google Agenda. Rien n'est envoyé à un serveur.
function lienAgenda(eleveId, seances) {
  if (!seances || !seances.length) return '';
  const e = byId('eleves', eleveId); const ec = ecoleDe(agenceDe(e));
  const hhmm = (h) => String(h || '').replace(':', '').padStart(4, '0');
  const v = seances.map((s) => {
    const hz = horaireDe(s, eleveId);
    const exam = isExam(s.type);
    const debut = exam ? heureRdv(s) : hz.debut;
    const quoi = exam ? `${TYPES[s.type].label}${vehiculeDe(s, eleveId) === 'scooter' ? ' (maxi scooter)' : ''}` : `${TYPES[s.type].label}${vehiculeDe(s, eleveId) === 'scooter' ? ' · maxi scooter' : ''}`;
    const lieu = exam ? (s.lieu || '') : (s.lieu || '');
    const note = exam ? `Rendez-vous à ${heureRdv(s)}${s.rdvLieu ? ' : ' + s.rdvLieu : ''}, examen à ${s.debut}` : '';
    return [s.date.replace(/-/g, ''), hhmm(debut), hhmm(hz.fin), quoi, lieu, note].map((x) => x || '').filter((x, i, a) => i < 4 || a.slice(i).some(Boolean));
  });
  const json = JSON.stringify({ e: ec.nom, a: [ec.adresse, ec.cp, ec.ville].filter(Boolean).join(' '), t: ec.tel || '', v });
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return new URL('agenda.html', location.href.split('#')[0]).href + '#' + b64;
}
function texteCarteRdv(eleveId, seances) {
  const e = byId('eleves', eleveId);
  const ent = DB.entreprise;
  const ag = agenceDe(e);
  const jourDe = (s) => parseISO(s.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const lignes = seances.map((s) => (isExam(s.type)
    ? `- ${jourDe(s)} : 🎓 ${TYPES[s.type].label} à ${s.debut}${s.lieu ? ' (' + s.lieu + ')' : ''}${vehiculeDe(s, eleveId) === 'scooter' ? ' 🛵 en maxi scooter' : ''}\n  👉 Rendez-vous à ${heureRdv(s)} : ${lieuRdv(s, e)}`
    : `- ${jourDe(s)} de ${s.debut} à ${s.fin} : ${TYPES[s.type].label}${vehiculeDe(s, eleveId) === 'scooter' ? ' 🛵 en maxi scooter' : ''}${s.lieu ? ' (' + s.lieu + ')' : ''}`));
  const ec = ecoleDe(ag);
  const lien = lienAgenda(eleveId, seances);
  const ap = aApporterExamen(seances);
  const examTxt = ap ? `\n\n🎓 Le jour de l'examen, n'oubliez pas :\n📄 À apporter :\n${ap.docs.map((l) => '- ' + l).join('\n')}\n🧥 Équipement obligatoire :\n${ap.equip.map((l) => '- ' + l).join('\n')}` : '';
  return `Bonjour ${e.prenom},\n\nVoici vos prochains rendez-vous moto :\n${lignes.join('\n') || '(aucun)'}${examTxt}${lien ? `\n\n📅 Ajoutez-les à votre agenda en un clic :\n${lien}` : ''}\n\n${DB.settings.conditionsRdv}\n\n${ec.nom}${ec.tel ? ' - ' + ec.tel : ''}`;
}

/* ---------------------------------------------------------------------
   Envoi (partage, e-mail, SMS, WhatsApp, téléchargement)
   --------------------------------------------------------------------- */
function phoneIntl(tel) {
  const t = String(tel || '').replace(/[^\d+]/g, '');
  if (t.startsWith('+')) return t.slice(1);
  if (t.startsWith('00')) return t.slice(2);
  if (t.startsWith('0')) return '33' + t.slice(1);
  return t;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function openSendDialog({ title, doc, filename, eleve, subject, text, textMail = text, extraBody = '', onEnvoi = null, copie = '' }) {
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });
  const canShareFile = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const email = eleve?.email || '';
  const tel = eleve?.tel || '';
  const mailto = `mailto:${encodeURIComponent(email)}?${copie ? `cc=${encodeURIComponent(copie)}&` : ''}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(textMail)}`;
  const sms = `sms:${encodeURIComponent(tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(text)}`;
  const wa = `https://wa.me/${phoneIntl(tel)}?text=${encodeURIComponent(text)}`;

  openModal({
    title,
    body: `
      ${extraBody}
      <p class="muted small">Pour : <strong>${esc(eleveNom(eleve))}</strong>${email ? ' · ' + esc(email) : ''}${tel ? ' · ' + esc(tel) : ''}${copie ? `<br>📇 Copie à l'auto-école : <b>${esc(copie)}</b>${emailAutoPret() ? '' : ' (seulement avec « ✉️ Par e-mail » : activez l\'envoi automatique pour la recevoir aussi avec SMS / WhatsApp)'}` : ''}</p>
      ${emailAutoPret() ? `<div class="envoi-auto">
        <button class="btn primary big" data-send="auto" ${email ? '' : 'disabled title="Pas d\'e-mail sur la fiche"'}>📧 Envoyer par e-mail (PDF joint)</button>
        <div class="small muted" id="envoi-etat">${email ? `Part tout de suite à ${esc(email)}, avec le PDF en pièce jointe.${copie ? ` Copie à <b>${esc(copie)}</b>.` : ''}` : "Ajoutez l'e-mail de l'élève sur sa fiche pour l'envoi automatique."}</div>
      </div>` : ''}
      <div class="send-options">
        ${canShareFile ? `<button class="btn ${emailAutoPret() ? '' : 'primary'}" data-send="share">📲 Envoyer le PDF (mail, WhatsApp…)</button>` : ''}
        <button class="btn" data-send="mail" ${email ? '' : 'disabled title="Pas d\'e-mail sur la fiche"'}>✉️ Par e-mail</button>
        <button class="btn" data-send="sms" ${tel ? '' : 'disabled title="Pas de téléphone sur la fiche"'}>💬 Par SMS</button>
        <button class="btn" data-send="wa" ${tel ? '' : 'disabled title="Pas de téléphone sur la fiche"'}>🟢 Par WhatsApp</button>
        <button class="btn" data-send="download">⬇️ Télécharger le PDF</button>
        <button class="btn" data-send="open">🖨️ Imprimer</button>
      </div>`,
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
    onMount: (m) => {
      m.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-send]');
        if (!b) return;
        const k = b.dataset.send;
        // SMS / WhatsApp / partage : la copie part quand même par e-mail à l'auto-école (preuve de l'envoi)
        const copieAuto = copie && emailAutoPret() && ['sms', 'wa', 'share'].includes(k);
        if (copieAuto) {
          const quand = new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
          const canal = { sms: 'SMS', wa: 'WhatsApp', share: 'partage du PDF' }[k];
          envoyerEmailAuto({ to: copie, subject: `📇 Copie — ${subject} — ${eleveNom(eleve)} (${canal})`, text: `Copie de la carte envoyée par ${canal} à ${eleveNom(eleve)}${tel ? ` (${tel})` : ''} le ${quand}.\n\n————————————\n\n${textMail}`, ecole: ecoleDe(agenceDe(eleve)), pj: { nom: filename, base64: doc.output('datauristring').split(',')[1] } })
            .then((rc) => { if (rc.etat === 'erreur') toast(`Copie non envoyée à ${copie} : ${rc.erreur || 'erreur'}`, true); });
        }
        if (onEnvoi && k !== 'auto') onEnvoi(k, { copie: k === 'mail' || copieAuto ? copie : '' });
        try {
          if (k === 'auto') {
            b.disabled = true;
            $('#envoi-etat').textContent = '⏳ Envoi en cours…';
            const base64 = doc.output('datauristring').split(',')[1];
            const r = await envoyerEmailAuto({ to: email, subject, text: textMail, ecole: ecoleDe(agenceDe(eleve)), pj: { nom: filename, base64 } });
            const m = messageResultat(r, email);
            // copie pour l'auto-école (preuve de l'envoi), seulement si l'e-mail de l'élève est parti
            let copieOk = false;
            if (copie && r.etat !== 'erreur') {
              const quand = new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
              const rc = await envoyerEmailAuto({ to: copie, subject: `📇 Copie — ${subject} — ${eleveNom(eleve)}`, text: `Copie de l'e-mail envoyé à ${eleveNom(eleve)} (${email}) le ${quand}.\n\n————————————\n\n${textMail}`, ecole: ecoleDe(agenceDe(eleve)), pj: { nom: filename, base64 } });
              copieOk = rc.etat !== 'erreur';
              if (copieOk) m.txt += ` · copie envoyée à ${copie}`;
            }
            if (onEnvoi && r.etat !== 'erreur') onEnvoi('auto', { copie: copieOk ? copie : '' });
            $('#envoi-etat').textContent = m.txt;
            b.disabled = false;
            if (m.ok && r.etat === 'ok') b.textContent = '✅ Envoyé — renvoyer ?';
            toast(m.txt, !m.ok);
          } else if (k === 'share') await navigator.share({ files: [file], title: subject, text: textMail }); // la carte est jointe : message court
          else if (k === 'mail') { downloadBlob(blob, filename); setTimeout(() => { window.location.href = mailto; }, 400); toast('PDF téléchargé : joignez-le à l\'e-mail'); }
          else if (k === 'sms') window.location.href = sms;
          else if (k === 'wa') {
            // iPad / téléphone : on envoie le PDF (message court) — choisir WhatsApp puis l'élève ; sinon le texte complet
            if (canShareFile) { try { await navigator.share({ files: [file], text: textMail }); } catch (err) { /* annulé */ } } else window.open(wa, '_blank');
          }
          else if (k === 'download') downloadBlob(blob, filename);
          else if (k === 'open') window.open(URL.createObjectURL(blob), '_blank');
        } catch (err) {
          if (err && err.name !== 'AbortError') toast('Envoi impossible : ' + err.message, true);
        }
      });
    },
  });
}

function sendFacture(id) {
  const f = byId('factures', id);
  const e = byId('eleves', f.eleveId);
  const ent = DB.entreprise;
  const t = factureTotaux(f);
  const reste = Math.max(0, t.ttc - facturePaye(f));
  const ec = ecoleDe(byId('agences', f.agenceId) || agenceDe(e));
  const text = `Bonjour ${e?.prenom || ''},\n\nVeuillez trouver ci-joint votre facture n° ${f.numero} du ${fmtDate(f.date)} d'un montant de ${eur(t.ttc)}${reste === 0 ? ' (réglée, merci)' : reste < t.ttc ? ` (reste à payer : ${eur(reste)})` : ''}.\n\nCordialement,\n${ec.nom}${ec.tel ? '\n' + ec.tel : ''}`;
  openSendDialog({
    title: `Envoyer la facture ${esc(f.numero)}`,
    doc: buildFacturePdf(f),
    filename: `Facture-${f.numero}.pdf`,
    eleve: e,
    subject: `Facture ${f.numero} - ${ec.nom}`,
    text,
  });
}

// Liste des élèves qui ont des rendez-vous à venir : envoyer leur carte (comme dans AGX)
function openCartesRdv() {
  const auj = todayISO();
  const envoyees = UI.cartesEnvoyees || (UI.cartesEnvoyees = new Set());
  const ids = new Set();
  for (const s of DB.seances) if (s.date >= auj) for (const p of s.eleves) if (p.statut === 'prevu') ids.add(p.eleveId);
  const lignes = [...ids].map((id) => ({ e: byId('eleves', id), ss: rdvNouveaux(id) }))
    .filter((x) => x.e && (x.ss.length || envoyees.has(x.e.id)))
    .map((x) => (x.ss.length ? x : { e: x.e, ss: rdvAVenir(x.e.id) })).filter((x) => x.ss.length)
    .sort((a, b) => (a.ss[0].date + a.ss[0].debut).localeCompare(b.ss[0].date + b.ss[0].debut));
  openModal({
    title: '📇 Cartes de rendez-vous à envoyer',
    wide: true,
    body: lignes.length ? `<p class="small muted" style="margin-top:0">Élèves qui ont de <b>nouveaux</b> rendez-vous, pas encore envoyés. La carte reprend tous leurs prochains rendez-vous.</p>
      <div class="cartes-liste">${lignes.map(({ e, ss }) => `<div class="carte-ligne ${envoyees.has(e.id) ? 'faite' : ''}">
        <span class="dot" style="background:${esc(agenceDe(e)?.couleur || '#94a3b8')}"></span>
        <span class="carte-nom"><b>${esc(eleveNom(e))}</b><small>${envoyees.has(e.id) ? ss.length + ' RDV' : ss.length + ' nouveau' + (ss.length > 1 ? 'x' : '') + ' RDV'} · prochain ${esc(fmtDayHead(ss[0].date))} ${ss[0].debut}${e.tel ? '' : ' · <span class="txt-bad">pas de téléphone</span>'}</small></span>
        ${envoyees.has(e.id) ? '<span class="badge ok">envoyée</span>' : ''}
        <button class="btn small ${envoyees.has(e.id) ? '' : 'primary'}" data-action="carteRdvDepuisListe" data-id="${e.id}">📇 Envoyer</button></div>`).join('')}</div>`
      : '<div class="card empty">✅ Toutes les cartes sont à jour : aucun nouveau rendez-vous à envoyer.</div>',
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
  });
}

// Prix de l'évaluation de départ : celui de l'auto-école de l'élève s'il est réglé (0 = offerte), sinon le prix normal
function prixEvaluation(eleveId) {
  const a = agenceDe(byId('eleves', eleveId));
  return a && a.prixEvaluation != null && a.prixEvaluation !== '' ? Number(a.prixEvaluation) || 0 : (DB.settings.tarifEvaluation ?? 50);
}
// Journal des cartes de RDV envoyées (preuve : quand, comment, quels RDV, copie à qui)
const CANAUX = { auto: '📧 e-mail', mail: '✉️ e-mail', sms: '💬 SMS', wa: '🟢 WhatsApp', share: '📲 partage', download: '⬇️ PDF téléchargé', open: '🖨️ imprimé' };
function noterEnvoiCarte(eleveId, canal, seances, copie) {
  const e = byId('eleves', eleveId); if (!e) return;
  const j = (e.envoisCartes || []).slice(-29);
  j.push({ le: new Date().toISOString(), canal, rdv: seances.map((s) => `${s.date} ${horaireDe(s, eleveId).debut}`), copie: copie || '' });
  e.envoisCartes = j; save();
}
function historiqueCartes(e) {
  const j = (e.envoisCartes || []).slice(-4).reverse();
  if (!j.length) return '';
  return `<div class="hist-cartes"><div class="lbl" style="margin:0 0 4px">📨 Cartes déjà envoyées</div>${j.map((x) => `<div class="small">${new Date(x.le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · ${CANAUX[x.canal] || x.canal} · ${x.rdv.length} RDV${x.copie ? ` · <span class="txt-ok">copie à ${esc(x.copie)}</span>` : ''}</div>`).join('')}</div>`;
}
function sendCarteRdv(eleveId, tous = false) {
  const e = byId('eleves', eleveId);
  const avenir = rdvAVenir(eleveId), nouveaux = rdvNouveaux(eleveId);
  const seances = avenir; // toujours tous ses prochains rendez-vous
  openSendDialog({
    title: 'Envoyer la carte de RDV',
    doc: buildCarteRdvPdf(eleveId, seances),
    filename: `Carte-RDV-${e.nom}-${e.prenom}.pdf`.replace(/\s+/g, '_'),
    eleve: e,
    subject: `Vos rendez-vous moto - ${ecoleDe(agenceDe(e)).nom}`,
    text: texteCarteRdv(eleveId, seances),
    textMail: `Bonjour ${e.prenom || ''},\n\nVoici votre carte de rendez-vous.\n\n${ecoleDe(agenceDe(e)).nom}${ecoleDe(agenceDe(e)).tel ? ' - ' + ecoleDe(agenceDe(e)).tel : ''}`,
    extraBody: (!e.email && !e.tel ? `<div class="alert bad carte-manque"><b>📵 Impossible d'envoyer : pas d'e-mail ni de téléphone</b> sur la fiche de ${esc(e.prenom || eleveNom(e))}.<br><button class="btn small primary" data-action="carteCompleter" data-id="${e.id}">✏️ Ajouter son téléphone / e-mail</button> <span class="small muted">ou « Télécharger » / « Imprimer » pour la donner en main propre.</span></div>` : '')
      + (seances.length
      ? `<div class="alert info">📇 Tous ses prochains rendez-vous sur la carte : ${seances.length}${nouveaux.length ? ` (dont ${nouveaux.length} nouveau${nouveaux.length > 1 ? 'x' : ''})` : ''}.</div>`
      : `<div class="alert warn"><b>📅 Aucun rendez-vous à venir</b> : la carte serait vide. Placez d'abord ses leçons sur le planning.<br><button class="btn small primary" data-action="planifierEleve" data-id="${e.id}">📅 Planifier ${esc(e.prenom || '')}</button></div>`) + historiqueCartes(e),
    copie: adresseCopie(ecoleDe(agenceDe(e))),
    onEnvoi: (canal, x) => { marquerRdvEnvoyes(eleveId, seances); noterEnvoiCarte(eleveId, canal, seances, x && x.copie); },
  });
}

/* ---------------------------------------------------------------------
   PARAMÈTRES
   --------------------------------------------------------------------- */
// Paramètres : d'abord des tuiles ; un appui n'affiche que cette partie
const TUILES_PARAM = [ // les plus précis d'abord (« Rappels (leçons et examens) », « Prestations (pour les factures) »)
  [/rappels/i, '🔔', 'Rappels', '#f59e0b'], [/prestations/i, '🏷️', 'Prestations', '#6366f1'], [/pay\u00e9 avant/i, '🎓', 'Payé avant examen', '#dc2626'],
  [/factur/i, '🧾', 'Facturation', '#64748b'], [/auto-?\u00e9coles|agences/i, '🏢', 'Auto-écoles', '#f97316'], [/moniteurs/i, '🧑‍🏫', 'Moniteurs', '#0ea5e9'],
  [/le\u00e7ons|tarifs/i, '💶', 'Leçons & tarifs', '#10b981'], [/f\u00e9ri\u00e9s|fermetures/i, '🎌', 'Jours fériés', '#ef4444'], [/couleurs/i, '🎨', 'Couleurs', '#8b5cf6'],
  [/rappels/i, '🔔', 'Rappels', '#f59e0b'], [/contrats/i, '📝', 'Contrats', '#0f766e'], [/prestations/i, '🏷️', 'Prestations', '#6366f1'],
  [/promotions/i, '🎁', 'Promotions', '#ec4899'], [/examen/i, '🎓', 'Payé avant examen', '#dc2626'], [/e-?mails/i, '📧', 'E-mails', '#2563eb'],
  [/en ligne|partag/i, '🌐', 'Planning en ligne', '#0891b2'], [/sauvegarde/i, '💾', 'Sauvegarde', '#475569'],
];
function paramEnTuiles(v) {
  const cartes = [...v.querySelectorAll('.grid > .card')].filter((c) => c.querySelector(':scope > h2'));
  if (!cartes.length) return;
  const infos = cartes.map((c, i) => {
    const titre = c.querySelector(':scope > h2').textContent.trim();
    const t = TUILES_PARAM.find(([re]) => re.test(titre));
    return { c, cle: titre, ico: t ? t[1] : '⚙️', lib: t ? t[2] : titre.replace(/^[^\p{L}]+/u, ''), coul: t ? t[3] : '#64748b', i };
  });
  const grille = cartes[0].parentElement;
  const choisi = infos.find((x) => x.cle === UI.paramSection);
  if (!choisi) {
    UI.paramSection = null;
    grille.hidden = true;
    const t = document.createElement('div'); t.className = 'param-tuiles';
    t.innerHTML = infos.map((x) => `<button type="button" class="param-tuile" data-action="paramOuvrir" data-cle="${esc(x.cle)}"><span style="background:${x.coul}1f">${x.ico}</span><b>${esc(x.lib)}</b></button>`).join('');
    grille.before(t);
    return;
  }
  for (const x of infos) x.c.hidden = x !== choisi;
  grille.classList.add('param-seule');
  // les longues explications passent derrière ⓘ (les avertissements ⚠️ restent visibles)
  const expl = [...choisi.c.querySelectorAll('p.muted, p.small')].filter((x) => x.textContent.trim().length > 70 && !/^⚠️/.test(x.textContent.trim()) && !x.closest('.alert'));
  expl.forEach((x) => x.classList.add('rcp-expl'));
  if (UI.paramInfo) choisi.c.classList.add('voir-info');
  const r = document.createElement('div'); r.className = 'param-retour';
  r.innerHTML = `<button type="button" class="btn" data-action="paramRetour">◀ Paramètres</button><span class="param-titre">${choisi.ico} ${esc(choisi.lib)}</span>${expl.length ? `<button type="button" class="rcp-i ${UI.paramInfo ? 'on' : ''}" data-action="paramInfo" title="Explications">ⓘ</button>` : ''}`;
  grille.before(r);
}
function viewParametres() {
  const s = DB.settings;
  const ent = DB.entreprise;
  const ligne = (contenu, action, id) => `<div class="chip-row">${contenu}<button class="btn small" data-action="${action}" data-id="${id}">Modifier</button></div>`;
  return `
  <div class="toolbar"><h1>Paramètres</h1></div>
  <div class="grid cols-2">
    <div class="card">
      <h2>Facturation & infos communes</h2>
      <p class="muted small">Numérotation des factures et TVA. Les autres informations ne servent qu'à compléter ce qu'une auto-école n'a pas renseigné.</p>
      ${ligne(`<span class="name">${esc(ent.nom)} <span class="muted small">· ${DB.settings.numerotationParAgence ? 'une suite de factures par auto-école' : `factures ${esc(ent.prefixe)}-AAAA-####`} · TVA ${ent.tva}%</span></span>`, 'editEntreprise', '')}
      <label class="row small" style="gap:8px;margin-top:8px"><input type="checkbox" style="width:auto" data-on-change="numParAgence" ${DB.settings.numerotationParAgence ? 'checked' : ''}> Une suite de numéros de factures <strong>par auto-école</strong> (sociétés / SIRET différents)</label>
      ${DB.settings.numerotationParAgence ? `<div class="small muted" style="margin-top:6px">${DB.agences.map((a) => `${esc(a.nom)} : <strong>${esc(prefixeFactureDe(a))}-${todayISO().slice(0, 4)}-${String((Number((ent.compteurs || {})['a_' + a.id]) || 0) + 1).padStart(4, '0')}</strong> (prochaine)`).join('<br>')}<br>Pour changer le début ou le dernier numéro : ✏️ sur l'auto-école.</div>` : ''}
    </div>
    <div class="card">
      <h2>Auto-écoles (agences)</h2>
      <p class="muted small">Chaque élève est inscrit dans une auto-école : son logo, son nom, son SIRET, sa signature et son tampon figurent sur les documents de l'élève.</p>
      ${DB.agences.map((a) => {
        const manque = ['siret', 'agrement', 'assureur', 'mediateur'].filter((k) => !a[k]).length;
        return ligne(`${a.logo ? `<img class="ligne-logo" src="${a.logo}" alt="">` : `<span class="dot" style="background:${esc(a.couleur)}"></span>`}<span class="name">${esc(a.nom)} <span class="muted small">${esc(a.ville || '')}</span>${manque ? ' <span class="badge warn">infos à compléter</span>' : ''}</span>`, 'editAgence', a.id);
      }).join('')}
      <button class="btn" data-action="editAgence">+ Ajouter une auto-école</button>
    </div>
    <div class="card">
      <h2>Moniteurs</h2>
      ${DB.moniteurs.map((m) => { const n = absencesDe(m).filter((a) => finAbsence(a) >= todayISO()).length;
        return ligne(`<span class="dot" style="background:${esc(m.couleur)}"></span><span class="name">${esc(moniteurNom(m))}</span>${tauxDe(m) ? `<span class="muted small">${eur(tauxDe(m))} /h</span>` : '<span class="muted small">taux horaire à indiquer</span>'}
          <button class="btn small ghost" data-action="absencesMoniteur" data-id="${m.id}">🌴 Absences${n ? ` (${n})` : ''}</button>`, 'editMoniteur', m.id); }).join('')}
      <button class="btn" data-action="editMoniteur">+ Ajouter un moniteur</button>
    </div>
    <div class="card">
      <h2>Leçons & tarifs</h2>
      <form id="settings-form" class="form-grid" onsubmit="return false">
        <label class="field"><span>Max élèves circulation</span><input type="number" min="1" name="capCirc" value="${s.capacite.circulation}"></label>
        <label class="field"><span>Max élèves plateau</span><input type="number" min="1" name="capPlateau" value="${s.capacite.plateau}"></label>
        <label class="field"><span>🛵 Nombre de maxi scooters</span><input type="number" min="0" name="nbScooters" value="${s.nbScooters ?? 1}"></label>
        <label class="field"><span>Prix heure circulation (€)</span><input type="number" step="0.01" name="tarifCirc" value="${s.tarifHeure.circulation}"></label>
        <label class="field"><span>Prix heure plateau (€)</span><input type="number" step="0.01" name="tarifPlateau" value="${s.tarifHeure.plateau}"></label>
        <label class="field"><span>Évaluation de départ (€, hors forfait)</span><input type="number" step="0.01" min="0" name="tarifEval" value="${s.tarifEvaluation ?? 50}"></label>
        <label class="field"><span>1er accompagnement examen plateau (€, 0 = offert)</span><input type="number" step="0.01" min="0" name="tarifExP" value="${s.tarifExamen.exam_plateau}"></label>
        <label class="field"><span>1er accompagnement examen circulation (€, 0 = offert)</span><input type="number" step="0.01" min="0" name="tarifExC" value="${s.tarifExamen.exam_circulation}"></label>
        <label class="field"><span>Frais de repassage plateau (€)</span><input type="number" step="0.01" min="0" name="repP" value="${s.fraisRepassage.exam_plateau}"></label>
        <label class="field"><span>Frais de repassage circulation (€)</span><input type="number" step="0.01" min="0" name="repC" value="${s.fraisRepassage.exam_circulation}"></label>
        <label class="field"><span>Préparation examen : heures minimum</span><input type="number" min="0" name="prepaMin" value="${s.heuresPrepa.min}"></label>
        <label class="field"><span>Préparation examen : heures maximum</span><input type="number" min="0" name="prepaMax" value="${s.heuresPrepa.max}"></label>
        <label class="field"><span>⚠️ Minimum d'heures de plateau avant l'examen plateau</span><input type="number" min="0" step="0.5" name="minExP" value="${(s.heuresMinExamen || {}).plateau ?? 10}"></label>
        <label class="field"><span>⚠️ Minimum d'heures de circulation avant l'examen circulation</span><input type="number" min="0" step="0.5" name="minExC" value="${(s.heuresMinExamen || {}).circulation ?? 12}"></label>
        <label class="field"><span>Planning de</span><input type="time" step="1800" name="heureMin" value="${s.heureMin}"></label>
        <label class="field"><span>à</span><input type="time" step="1800" name="heureMax" value="${s.heureMax}"></label>
        <label class="field full"><span>Texte en bas de la carte de RDV</span><textarea name="conditionsRdv">${esc(s.conditionsRdv)}</textarea></label>
        <label class="field full"><span>Texte en bas des factures</span><textarea name="mentionsFacture">${esc(s.mentionsFacture)}</textarea></label>
      </form>
      <div class="row" style="margin-top:10px;justify-content:flex-end"><button class="btn primary" data-action="saveSettings">Enregistrer</button></div>
    </div>
    ${carteFermetures()}
    <div class="card">
      <h2>🎨 Couleurs des documents</h2>
      <p class="muted small">Carte de rendez-vous, factures et contrats.</p>
      <div class="seg" style="margin-bottom:10px">
        <button class="${DB.settings.designPdf !== 'classique' ? 'on' : ''}" data-action="choisirDesign" data-k="moderne">✨ Style moderne</button>
        <button class="${DB.settings.designPdf === 'classique' ? 'on' : ''}" data-action="choisirDesign" data-k="classique">Style classique</button>
      </div>
      <div class="palettes">
        ${Object.entries(PALETTES).map(([k, pl]) => `<button class="palette ${(DB.settings.couleursPdf || 'orange') === k ? 'on' : ''}" data-action="choisirPalette" data-k="${k}">
          <span class="pal-bande" style="background:rgb(${pl.fonce})"><span style="background:rgb(${pl.accent})"></span></span>
          <span class="pal-nom">${esc(pl.nom)}</span></button>`).join('')}
      </div>
      <div class="row" style="margin-top:10px"><button class="btn small" data-action="apercuPalette">👁️ Voir un exemple de carte de RDV</button></div>
      ${DB.agences.length > 1 ? `<h3 style="margin-top:14px">Une couleur par auto-école</h3>
        <p class="muted small">Les documents d'un élève prennent la couleur de <strong>son</strong> auto-école. « Couleur générale » = celle choisie ci-dessus.</p>
        ${DB.agences.map((a) => { const pl = PALETTES[a.couleursPdf]; return `<div class="chip-row">
          <span class="pal-mini" style="background:rgb(${(pl || palette()).fonce})"><span style="background:rgb(${(pl || palette()).accent})"></span></span>
          <span class="name">${esc(a.nom)}</span>
          <select data-on-change="paletteAgence" data-id="${a.id}" style="width:auto">
            <option value="">Couleur générale</option>
            ${Object.entries(PALETTES).map(([k, x]) => `<option value="${k}" ${a.couleursPdf === k ? 'selected' : ''}>${esc(x.nom)}</option>`).join('')}
          </select>
          <button class="btn small ghost" data-action="apercuPalette" data-agence="${a.id}" title="Voir un exemple">👁️</button>
        </div>`; }).join('')}` : ''}
    </div>
    ${viewParamRappels()}
    ${viewParamContrats()}
    <div class="card">
      <h2>Prestations (pour les factures)</h2>
      ${(() => { const g = forfaitsARegrouper(); return g ? `<div class="alert warn" style="margin-bottom:10px">📦 <b>${g.length} forfaits ${fmtH(g.heures)}</b> en double (un par auto-école). <button class="btn small primary" data-action="regrouperForfaits">Regrouper en un seul « ${esc(g.nom)} »</button><div class="small muted" style="margin-top:4px">Il restera un seul forfait ; en cliquant dessus, vous verrez le prix de chaque auto-école.</div></div>` : ''; })()}
      <p class="muted small" style="margin-top:-4px">Pour un forfait, indiquez les heures de conduite incluses : il pourra être choisi sur la fiche de l'élève.</p>
      ${DB.prestations.map((p) => ligne(`<span class="name">${heuresDuForfait(p) ? '📦 ' : ''}${esc(p.libelle)}${heuresDuForfait(p) ? ` <span class="muted small">· ${fmtH(heuresDuForfait(p))} incluses</span>` : ''}</span><strong>${prixAffiche(p)}</strong>`, 'editPrestation', p.id)).join('')}
      <button class="btn" data-action="editPrestation">+ Ajouter</button>
    </div>
    ${viewParamPromos()}
    ${viewParamRegleExamen()}
    ${viewAcces()}
    ${viewParamEmail()}
    <div class="card">
      <h2>🌐 Planning partagé en ligne</h2>
      ${Cloud.actif ? `
        <p><span class="badge ok">Connecté</span> ${esc(Cloud.user.email)}</p>
        <p class="muted small">Toutes les modifications sont partagées en direct avec les agences et les moniteurs.</p>
        <div class="row"><button class="btn" data-action="cloudLogout">Se déconnecter</button>
        ${window.FIREBASE_CONFIG ? '' : '<button class="btn danger" data-action="cloudForget">Désactiver sur cet appareil</button>'}</div>`
      : `
        <p class="muted small">Pour que les agences et les moniteurs voient le même planning. Collez la configuration de votre projet Firebase (voir le guide FIREBASE.md).</p>
        <textarea id="cloud-cfg" placeholder='const firebaseConfig = { apiKey: "...", projectId: "...", ... };'></textarea>
        <div class="row" style="margin-top:8px"><button class="btn primary" data-action="cloudActiver">Activer le planning partagé</button></div>`}
    </div>
    <div class="card">
      <h2>Sauvegarde</h2>
      <p class="muted small">Version de l'appli : <strong>${APP_VERSION}</strong></p>
      <p class="muted small">${Cloud.actif ? 'Les données sont en ligne. Une copie de sauvegarde en plus, c\'est plus sûr.' : 'Les données sont gardées sur cet appareil. Faites une sauvegarde régulièrement.'}</p>
      ${blocParamSauvegarde()}
      <div class="row">
        <button class="btn primary" data-action="exportData">⬇️ Sauvegarder</button>
        <label class="btn">⬆️ Restaurer<input type="file" accept="application/json,.json" hidden data-on-change="importData"></label>
        <button class="btn" data-action="loadDemo">Données de démo</button>
        <button class="btn danger" data-action="resetData">Tout effacer</button>
      </div>
    </div>
  </div>`;
}

function viewAcces() {
  if (!Cloud.actif) return '';
  const admins = (DB.settings.acces && DB.settings.acces.admins) || [];
  return `
    <div class="card">
      <h2>🔐 Accès à l'appli</h2>
      <p class="muted small"><strong>Direction / secrétariat</strong> : accès complet. <strong>Moniteur</strong> : uniquement son planning (élèves, présences, résultats) — pas de paiements, factures, contrats, fiches ni paramètres.</p>
      <h3>Moniteurs</h3>
      ${DB.moniteurs.map((m) => `
        <div class="chip-row" style="flex-wrap:wrap">
          <span class="dot" style="background:${esc(m.couleur)}"></span>
          <span class="name">${esc(moniteurNom(m))} <span class="muted small">${m.email ? esc(m.email) : ''}</span></span>
          ${m.email ? '<span class="badge ok">accès moniteur</span>' : '<span class="badge">pas d\'accès</span>'}
          <button class="btn small" data-action="accesMoniteur" data-id="${m.id}">${m.email ? 'Modifier' : 'Donner l\'accès'}</button>
          ${m.email ? `<button class="btn small ghost" data-action="retirerAccesMoniteur" data-id="${m.id}" title="Retirer l'accès">✕</button>` : ''}
        </div>`).join('') || '<p class="muted small">Ajoutez d\'abord vos moniteurs ci-dessus.</p>'}
      <h3 style="margin-top:12px">Direction / secrétariat</h3>
      <p class="muted small">Les comptes propriétaires (écrits dans les règles Firebase) ont toujours un accès complet.</p>
      ${admins.map((em) => `<div class="chip-row"><span class="name">${esc(em)}</span><span class="badge ok">accès complet</span>
        <button class="btn small ghost" data-action="retirerAdmin" data-email="${esc(em)}" title="Retirer l'accès">✕</button></div>`).join('')}
      <button class="btn" data-action="ajouterAdmin">+ Ajouter un accès direction / secrétariat</button>
    </div>`;
}

function openAcces({ titre, email = '', explication, onOk }) {
  openModal({
    title: titre,
    body: `
      <p class="muted small">${explication}</p>
      <form id="acces-form" class="form-grid" onsubmit="return false">
        <label class="field full"><span>E-mail de connexion *</span><input name="email" type="email" required value="${esc(email)}"></label>
        <label class="field full"><span>Mot de passe provisoire (6 caractères min.) — laissez vide si le compte existe déjà</span><input name="mdp" type="text" autocomplete="off" minlength="6"></label>
      </form>
      <p class="muted small">Communiquez le mot de passe à la personne de vive voix ou par SMS. Elle pourra le changer avec « Mot de passe oublié ? » sur l'écran de connexion.</p>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" id="acces-ok">Enregistrer</button>`,
    onMount: (m) => {
      $('#acces-ok', m).addEventListener('click', async () => {
        const form = $('#acces-form');
        if (!form.reportValidity()) return;
        const { email: em, mdp } = formData(form);
        const email = em.toLowerCase();
        $('#acces-ok').disabled = true;
        try {
          let etat = 'existe';
          if (mdp) etat = await Cloud.creerCompte(email, mdp);
          onOk(email);
          save(); closeModal(); render();
          toast(etat === 'cree' ? `Compte créé pour ${email} ✅` : `Accès donné à ${email} ✅`);
        } catch (e) {
          $('#acces-ok').disabled = false;
          const msg = { 'auth/weak-password': 'mot de passe trop court (6 caractères minimum)', 'auth/invalid-email': 'e-mail invalide' }[e.code] || e.message;
          toast('Impossible : ' + msg, true);
        }
      });
    },
  });
}

function openSimpleForm({ title, fields, values = {}, onSave, onDelete }) {
  openModal({
    title,
    body: `<form id="simple-form" class="form-grid" onsubmit="return false">
      ${fields.map((f) => f.type === 'image' ? `<div class="field full"><span>${esc(f.label)}</span>
        <div class="champ-image"><div class="ci-apercu" id="ci-${f.name}">${values[f.name] ? `<img src="${values[f.name]}" alt="">` : '<span class="muted small">Aucun</span>'}</div>
          <input type="hidden" name="${f.name}" value="${esc(values[f.name] ?? '')}">
          <label class="btn">📷 ${values[f.name] ? 'Changer' : 'Ajouter'}<input type="file" accept="image/*" hidden data-image-pour="${f.name}"></label>
          <button type="button" class="btn ghost" data-retirer-image="${f.name}">Retirer</button></div>
        ${f.aide ? `<span class="small muted">${esc(f.aide)}</span>` : ''}</div>`
      : `<label class="field ${f.full ? 'full' : ''}"><span>${esc(f.label)}</span>
        <input name="${f.name}" type="${f.type || 'text'}" ${f.step ? `step="${f.step}"` : ''} ${f.required ? 'required' : ''} value="${esc(values[f.name] ?? '')}">
      </label>`).join('')}
    </form>`,
    foot: `${onDelete ? '<div class="left"><button class="btn danger" id="sf-del">Supprimer</button></div>' : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" id="sf-save">Enregistrer</button>`,
    onMount: (m) => {
      m.querySelectorAll('[data-image-pour]').forEach((inp) => inp.addEventListener('change', async () => {
        const file = inp.files[0]; if (!file) return;
        try {
          const img = await logoReduit(file);
          $(`#simple-form [name="${inp.dataset.imagePour}"]`).value = img;
          $(`#ci-${inp.dataset.imagePour}`).innerHTML = `<img src="${img}" alt="">`;
        } catch (e) { toast("Image illisible : essayez un fichier PNG ou JPEG.", true); }
      }));
      m.querySelectorAll('[data-retirer-image]').forEach((b) => b.addEventListener('click', () => {
        $(`#simple-form [name="${b.dataset.retirerImage}"]`).value = '';
        $(`#ci-${b.dataset.retirerImage}`).innerHTML = '<span class="muted small">Aucun</span>';
      }));
      $('#sf-save', m).addEventListener('click', () => {
        const form = $('#simple-form');
        if (!form.reportValidity()) return;
        onSave(formData(form));
        save(); closeModal(); render(); toast('Enregistré');
      });
      if (onDelete) $('#sf-del', m).addEventListener('click', () => { if (onDelete()) { save(); closeModal(); render(); } });
    },
  });
}

/* ---------------------------------------------------------------------
   Données de démonstration
   --------------------------------------------------------------------- */
function demoData() {
  const db = defaultState();
  db.entreprise = { nom: 'Auto-école Démo', adresse: '12 rue de la République', cp: '69001', ville: 'Lyon', tel: '04 78 00 00 01', email: 'contact@exemple.fr', siret: '123 456 789 00011', agrement: 'E 01 069 0001 0', prefixe: 'F', compteur: 0, tva: 20 };
  db.agences = [
    { id: 'ag1', nom: 'Auto-école Centre', adresse: '12 rue de la République', cp: '69001', ville: 'Lyon', tel: '04 78 00 00 01', email: 'centre@exemple.fr', siret: '111 111 111 00011', agrement: 'E 01 069 0001 0', dateAgrement: '2015-03-02', exploitant: 'M. Exemple, gérant', assureur: 'Assureur Exemple', police: 'RC-0001', mediateur: 'Médiateur Exemple (www.mediateur-exemple.fr)', couleur: COULEURS_AGENCE[0] },
    { id: 'ag2', nom: 'Auto-école Gare', adresse: '3 place de la Gare', cp: '69003', ville: 'Lyon', tel: '04 78 00 00 02', email: 'gare@exemple.fr', siret: '222 222 222 00022', agrement: 'E 02 069 0002 0', dateAgrement: '2018-06-11', exploitant: 'Mme Exemple, gérante', assureur: 'Assureur Exemple', police: 'RC-0002', mediateur: 'Médiateur Exemple (www.mediateur-exemple.fr)', couleur: COULEURS_AGENCE[1] },
    { id: 'ag3', nom: 'Auto-école Nord', adresse: '8 av. du Parc', cp: '69009', ville: 'Lyon', tel: '04 78 00 00 03', email: 'nord@exemple.fr', siret: '333 333 333 00033', agrement: 'E 03 069 0003 0', dateAgrement: '2020-09-14', exploitant: 'M. Exemple, gérant', assureur: 'Assureur Exemple', police: 'RC-0003', mediateur: 'Médiateur Exemple (www.mediateur-exemple.fr)', couleur: COULEURS_AGENCE[2] },
  ];
  db.moniteurs = [
    { id: 'm1', prenom: 'Karim', nom: 'B.', tel: '', couleur: '#f97316' },
    { id: 'm2', prenom: 'Julie', nom: 'D.', tel: '', couleur: '#0ea5e9' },
  ];
  const noms = [['Martin', 'Lucas'], ['Bernard', 'Emma'], ['Petit', 'Nathan'], ['Durand', 'Léa'], ['Leroy', 'Hugo'], ['Moreau', 'Chloé'], ['Simon', 'Louis'], ['Laurent', 'Inès'], ['Michel', 'Adam'], ['Garcia', 'Sarah']];
  db.eleves = noms.map(([nom, prenom], i) => ({
    id: 'el' + i, nom, prenom, agenceId: ['ag1', 'ag2', 'ag3'][i % 3], formation: i === 8 ? 'Passerelle A2 → A' : 'A2',
    tel: `06 12 34 56 ${pad(10 + i)}`, email: `${prenom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${nom.toLowerCase()}@exemple.fr`,
    adresse: `${i + 4} avenue des Lilas`, cp: '69007', ville: 'Lyon', inscription: addDays(todayISO(), -60), neph: `1234567890${pad(i)}`, statut: 'en_cours', notes: '',
  }));
  const t = todayISO();
  const add = (off, debut, fin, type, mid, eleves) => {
    const date = addDays(t, off);
    db.seances.push({ id: uid(), date, debut, fin, type, moniteurId: mid, lieu: '', eleves: eleves.map((e) => ({ eleveId: 'el' + e, statut: date < t ? 'present' : 'prevu' })) });
  };
  add(-7, '08:00', '10:00', 'plateau', 'm1', [0, 1, 2, 3, 4]);
  add(-7, '10:00', '12:00', 'circulation', 'm2', [5, 6, 7]);
  add(-3, '14:00', '16:00', 'circulation', 'm1', [0, 1]);
  db.seances[db.seances.length - 1].eleves[0].mode = 'prepa';
  add(0, '08:00', '10:00', 'plateau', 'm1', [0, 2, 4, 6, 8]);
  add(0, '08:00', '10:00', 'circulation', 'm2', [1, 3, 5]);
  add(0, '10:30', '12:30', 'circulation', 'm1', [7, 9]);
  add(0, '14:00', '16:00', 'plateau', 'm2', [2, 3, 7]);
  add(0, '16:00', '17:30', 'circulation', 'm1', [4]);
  add(1, '09:00', '11:00', 'plateau', 'm1', [4, 5, 9]);
  add(1, '13:30', '15:30', 'circulation', 'm2', [6, 8]);
  add(2, '08:00', '10:00', 'plateau', 'm1', [0, 1, 2, 3]);
  add(3, '10:00', '12:00', 'circulation', 'm2', [4, 5, 7]);
  add(2, '14:00', '16:00', 'circulation', 'm2', [0, 3]);
  db.seances[db.seances.length - 1].eleves[0].mode = 'prepa';
  add(-2, '08:00', '11:00', 'exam_plateau', 'm2', [5, 6, 7]);
  add(4, '13:00', '16:00', 'exam_circulation', 'm1', [0, 3]);
  db.seances[db.seances.length - 2].lieu = "Centre d'examen Lyon Sud";
  db.seances[db.seances.length - 2].eleves.forEach((p, i) => { p.statut = i === 1 ? 'ajourne' : 'admis'; });
  db.seances[db.seances.length - 1].lieu = "Centre d'examen Lyon Sud";
  add(-5, '17:00', '18:00', 'blanc_plateau', 'm1', [4, 9]);
  db.seances[db.seances.length - 1].eleves = [{ eleveId: 'el4', statut: 'valide' }, { eleveId: 'el9', statut: 'nonvalide' }];
  add(-6, '10:00', '11:00', 'blanc_circulation', 'm2', [0, 3]);
  db.seances[db.seances.length - 1].eleves = [{ eleveId: 'el0', statut: 'valide' }, { eleveId: 'el3', statut: 'valide' }];
  // Motos & pleins (démo)
  const ilya = (j) => { const d = new Date(); d.setDate(d.getDate() - j); return toISODate(d); };
  const em = (type, ref = '') => ({ type, ref, texte: '', majLe: new Date().toISOString() });
  const mo = (id, surnom, modele, plaque, couleur, proprio, carburant, reservoir, km, emplacement) => ({ id, surnom, modele, plaque, categorie: 'A2', couleur, proprio, carburant, reservoir, km, emplacement });
  db.motos = [
    mo('mo1', 'La Bleue', 'Yamaha MT-07', 'GH-482-KL', '#3b82f6', 'ag1', 'SP98', 14, 18560, em('agence', 'ag1')),
    mo('mo2', 'Rosa', 'Honda CB500F', 'FK-905-TR', '#ec4899', 'ag1', 'E10', 17.1, 14230, em('agence', 'ag1')),
    mo('mo3', 'Orage', 'Suzuki SV650', 'GA-318-PV', '#6366f1', 'ag1', 'SP98', 13.8, 27450, em('piste')),
    mo('mo4', 'Flash', 'Kawasaki Z650', 'FT-219-BN', '#22c55e', 'ag2', 'SP98', 15, 23110, em('piste')),
    mo('mo5', 'Kiwi', 'Kawasaki Z650', 'FW-664-LC', '#84cc16', 'ag2', 'E10', 15, 19870, em('agence', 'ag2')),
    mo('mo6', 'Grizzly', 'Yamaha XSR700', 'EY-142-MD', '#78716c', 'ag2', 'SP98', 13, 31020, em('agence', 'ag1')),
    mo('mo7', 'Titan', 'Honda CB650R', 'EZ-731-QR', '#ef4444', 'ag3', 'SP98', 15.4, 10080, em('moniteur', 'm2')),
    mo('mo8', 'Soleil', 'Yamaha MT-07', 'GL-207-SN', '#eab308', 'ag3', 'E10', 14, 8640, em('agence', 'ag3')),
    mo('mo9', 'Nuit', 'Honda CB500F', 'FB-873-XA', '#334155', 'ag3', 'SP95', 17.1, 22310, em('garage')),
  ];
  const pl = (motoId, j, litres, montant, km, station, complet = false) => db.pleins.push({ id: uid(), motoId, date: ilya(j), litres, montant, km, station, complet, auteur: 'local', auteurNom: j % 2 ? 'Karim B.' : 'Julie D.', creeLe: new Date().toISOString() });
  db.pleins = [];
  pl('mo1', 40, 12.6, 23.3, 18180, 'Avenue des Tilleuls', true); pl('mo1', 12, 7.0, 13.0, 18420, 'Centre commercial');
  pl('mo2', 30, 15.5, 27.4, 13900, 'Route de Roissy', true); pl('mo2', 4, 6.1, 10.8, 14100, 'Centre commercial');
  pl('mo3', 25, 12.9, 24.4, 27150, 'Avenue des Tilleuls', true); pl('mo3', 9, 5.2, 9.8, 27300, 'Avenue des Tilleuls');
  pl('mo4', 20, 13.5, 25.0, 22860, 'Route de Roissy', true); pl('mo4', 3, 12.9, 24.6, 23100, 'Centre commercial', true);
  pl('mo5', 18, 14.2, 24.8, 19500, 'Centre commercial', true); pl('mo5', 6, 7.4, 12.9, 19700, 'Rond-point de la Gare');
  pl('mo6', 35, 12.4, 23.7, 30500, 'Route de Roissy', true); pl('mo6', 11, 6.0, 11.4, 30800, 'Avenue des Tilleuls');
  pl('mo7', 33, 14.8, 27.6, 9620, 'Centre commercial', true); pl('mo7', 6, 3.0, 5.6, 9850, 'Rond-point de la Gare');
  pl('mo8', 14, 13.1, 22.9, 8300, 'Centre commercial', true); pl('mo8', 1, 8.9, 15.6, 8560, 'Avenue des Tilleuls');
  pl('mo9', 40, 16.4, 29.9, 21600, 'Route de Roissy', true); pl('mo9', 15, 3.5, 6.4, 22000, 'Rond-point de la Gare');
  return db;
}

/* ---------------------------------------------------------------------
   Actions
   --------------------------------------------------------------------- */
const ACTIONS = {
  closeModal,

  /* Navigation planning */
  setMode(d) { UI.mode = d.m; render(); },
  setMonSemaine(d) { UI.moniteurSemaine = d.id; render(); },
  choixMonSemaine(d, el) { UI.moniteurSemaine = el.value; render(); },
  voirDimanche(d) { UI.date = d.d; UI.mode = 'jour'; render(); },
  annulerDeplacement() {
    const a = GLISSE.annuler; if (!a) return;
    if (a.eleve) {
      if (a.nouvelle) DB.seances = DB.seances.filter((x) => x.id !== a.nouvelle);
      if (a.supprimee && !byId('seances', a.supprimee.id)) DB.seances.push(a.supprimee);
      for (const v of a.avant) { const x = byId('seances', v.id); if (x) { x.eleves = v.eleves; if (v.debut) { x.debut = v.debut; x.fin = v.fin; } } }
      GLISSE.annuler = null; save(); render();
      if (document.querySelector('.cr-filtres')) { UI_CR.poses.pop(); openTrouverCreneau(UI_CR.eid); } // « Trouve-moi un créneau » ouvert : on rafraîchit
      return toast('Déplacement annulé');
    }
    const s = byId('seances', a.id); if (!s) return;
    Object.assign(s, a.avant); GLISSE.annuler = null;
    save(); render(); toast('Déplacement annulé');
  },
  navPrev() { UI.date = addDays(UI.date, UI.mode === 'semaine' ? -7 : -1); render(); },
  navNext() { UI.date = addDays(UI.date, UI.mode === 'semaine' ? 7 : 1); render(); },
  navToday() { UI.date = todayISO(); render(); },
  navPick(d, el) { if (el.value) { UI.date = el.value; render(); } },

  /* Placer une leçon */
  selPlacer() {
    const z = TRACE.selection; if (!z) return;
    const now = Date.now();
    if (now - (TRACE.dernierClicSel || 0) > 450) { TRACE.dernierClicSel = now; return; } // 1er clic : on attend le 2e
    TRACE.dernierClicSel = 0;
    const l = z.lecon && byId('seances', z.lecon);
    if (l) placerDirect({ lecon: l, a: z.a, b: z.b });
    else placerDirect({ date: z.date, mon: z.mon, t: fromMin(z.a), fin: fromMin(z.b) });
  },
  selAnnuler() { TRACE.selection = null; render(); },
  // examen placé depuis la barre du planning : le jour affiché, le 1er moniteur, l'élève choisi à gauche déjà inscrit
  nouvelExamen() {
    const mon = (UI.mode === 'semaine' && UI.moniteurSemaine) || DB.moniteurs[0]?.id;
    if (!mon) return toast('Ajoutez d\'abord un moniteur (onglet Moniteurs).', true);
    const e = UI.eleveSel && byId('eleves', UI.eleveSel);
    openSeance({ type: 'exam_plateau', date: UI.date, debut: '08:00', fin: fromMin(toMin('08:00') + (DB.settings.dureeDefaut.exam_plateau || 180)), moniteurId: mon, lieu: '', places: '', eleves: e ? [{ eleveId: e.id, statut: 'prevu' }] : [] });
  },
  neAjouter(d, el) {
    const f = lireNvExam(); if (!el.value) return;
    f.eleves = [...new Set([...(f.eleves || []), el.value])];
    render();
  },
  neRetirer(d) { const f = lireNvExam(); f.eleves = (f.eleves || []).filter((x) => x !== d.id); render(); },
  neValider() {
    const f = lireNvExam();
    if (!f.date || !f.heure) return toast('Indiquez la date et l\'heure de l\'examen.', true);
    const eleves = (f.eleves || []).map((id) => ({ eleveId: id, statut: 'prevu' }));
    const places = Math.max(parseInt(f.places, 10) || 0, eleves.length) || 1;
    const s = { id: uid(), type: f.type || 'exam_circulation', date: f.date, debut: f.heure, fin: fromMin(Math.min(toMin(f.heure) + (DB.settings.dureeDefaut[f.type] || 180), 23 * 60 + 59)), moniteurId: f.mon || DB.moniteurs[0]?.id, lieu: f.lieu || '', places, agenceRdv: f.agrdv || '', eleves };
    const { errors } = seanceConflicts(s);
    if (errors.length) return toast(errors[0], true);
    DB.seances.push(s); save();
    UI.nvExam = { type: s.type, mon: s.moniteurId, lieu: s.lieu, agrdv: s.agenceRdv }; // on garde l'épreuve, le moniteur et le centre pour le suivant
    render(); // le formulaire reste ouvert pour en ajouter un autre
    toast(`✅ ${TYPES[s.type].label} du ${fmtDate(s.date)} à ${s.debut} mis sur le planning${eleves.length ? ` (${eleves.length} élève${eleves.length > 1 ? 's' : ''})` : ''}`);
  },
  calMois(d) { const m = parseISO((UI.calMois || UI.date.slice(0, 7)) + '-01'); m.setMonth(m.getMonth() + Number(d.n)); UI.calMois = toISODate(m).slice(0, 7); render(); },
  calAller(d) { UI.date = d.date; UI.calMois = d.date.slice(0, 7); render(); },
  slot(d, el, e) {
    if (ABS_RAPIDE.ouvert && !estMoniteur()) return absenceDepuisPlanning(d.mon, d.date, null, null); // bloc absence ouvert : toute la journée
    const lp = leconAvecPlace(d.date, d.mon, toMin(d.t));
    if (avecDoubleClic(e, () => selectionnerCreneau(d), () => (lp ? placerDirect({ lecon: lp, a: toMin(d.t), b: toMin(lp.fin) }) : placerDirect({ date: d.date, mon: d.mon, t: d.t })))) return;
    ACTIONS.slotSimple(d);
  },
  slotSimple(d) {
    if (estMoniteur()) return toast('Seule la direction place les leçons. Cliquez sur une leçon pour noter les présences.');
    const type = 'circulation';
    const debut = toMin(d.t);
    const duMoniteur = DB.seances.filter((x) => x.date === d.date && x.moniteurId === d.mon);
    // le moniteur est déjà occupé à cette heure → on ne propose pas de créneau
    const pris = duMoniteur.find((x) => toMin(x.debut) <= debut && debut < toMin(x.fin));
    const lp = leconAvecPlace(d.date, d.mon, debut);
    if (lp) { // bande libre d'une leçon : on l'ouvre pour y ajouter un élève (à partir de cette heure)
      const dec = debut - toMin(lp.debut);
      openSeance(lp);
      if (dec > 0) { draft.nouveau = { dec, dur: Math.min(60, toMin(lp.fin) - debut) }; refreshDraft(); }
      return setTimeout(() => $('#s-search')?.focus(), 50);
    }
    if (pris) return toast(messageMoniteurPris(pris), true);
    const absent = absenceSur(d.mon, d.date, debut, debut + 30);
    if (absent) return toast(messageAbsence(d.mon, absent), true);
    // la durée habituelle s'arrête avant la leçon suivante (ou l'absence) du moniteur
    const suivante = [...duMoniteur.map((x) => toMin(x.debut)), ...absencesLe(d.mon, d.date).map((x) => x.debut)].filter((t) => t > debut).sort((a, b) => a - b)[0];
    let fin = debut + dureeDe(type);
    if (suivante != null && suivante < fin) {
      if (suivante - debut < 30) return toast(`Moins de 30 min libres avant la leçon de ${fromMin(suivante)} : choisissez un autre horaire.`, true);
      fin = suivante;
    }
    openSeance({ type, date: d.date, debut: d.t, fin: fromMin(fin), moniteurId: d.mon, lieu: '', eleves: UI.eleveSel && byId('eleves', UI.eleveSel) ? [{ eleveId: UI.eleveSel, statut: 'prevu' }] : [] });
  },
  editSeance(d, el, e) {
    const s = byId('seances', d.id); if (!s) return;
    const ouvrir = () => (estMoniteur() ? openSeanceMoniteur(s) : openSeance(s));
    // élève choisi + leçon qui a de la place (et où il n'est pas) : 1 clic = cadre bleu sur la leçon, 2 clics = il est ajouté
    const peutRejoindre = UI.eleveSel && (categorie(s.type) === 'lecon' || isExam(s.type)) && s.eleves.length < capDe(s) && !s.eleves.some((q) => q.eleveId === UI.eleveSel);
    const simple = peutRejoindre ? () => { TRACE.selection = { date: s.date, mon: s.moniteurId, a: toMin(s.debut), b: toMin(s.fin), lecon: s.id }; render(); } : ouvrir;
    if (avecDoubleClic(e, simple, () => placerDirect({ lecon: s }))) return;
    ouvrir();
  },
  suiviDepuisSeance(d) {
    if (estMoniteur()) {
      const s = byId('seances', draft.id);
      $$('[data-presence-i]').forEach((el) => { draft.eleves[+el.dataset.presenceI].statut = el.value; });
      if (s && JSON.stringify(s.eleves) !== JSON.stringify(draft.eleves)) { s.eleves = draft.eleves; save(); }
    } else {
      readDraft();
      const { errors } = seanceConflicts(draft);
      if (errors.length) { refreshDraft(); return toast(errors[0], true); }
      Object.assign(byId('seances', draft.id), JSON.parse(JSON.stringify(draft)));
      save(); render();
    }
    ACTIONS.openSuivi({ eleve: d.eleve, seance: draft.id }, null, { stopPropagation() {} });
  },
  ficheDepuisSeance(d) {
    if (estMoniteur()) return;
    readDraft();
    const avant = draft.id ? byId('seances', draft.id) : null;
    const change = !avant || JSON.stringify(avant) !== JSON.stringify(draft);
    if (change && (draft.eleves.length || avant) && confirm('Enregistrer les changements de cette leçon avant d\'ouvrir la fiche de l\'élève ?')) {
      ACTIONS.saveSeance();
      if ($('#seance-form') || document.querySelector('.modal [data-action=saveSeance]')) return; // pas enregistrée (conflit) : on reste sur la leçon
    }
    closeModal();
    go('eleves', { eleveOuvert: d.eleve, ongletFiche: 'lecons', retourPlanning: true });
  },
  ajoutListeExamen(d) { openAjoutListe(d.l || 'repassage', d.eleve); },
  enregistrerAjoutListe(d) {
    const f = $('#al-form'); const e = byId('eleves', f.elements.eleve.value);
    if (!e) return toast('Choisissez un élève', true);
    if (f.elements.liste) d = { ...d, l: f.elements.liste.value };
    const base = f.elements.base.value || 'plateau';
    const rate = d.l === 'repassage' && f.elements.rate ? f.elements.rate.value : '';
    const deja = (d.l === 'repassage' ? repassages().some((r) => r.eleve.id === e.id && r.type === 'exam_' + base)
      : pretsPourExamen().some((r) => r.eleve.id === e.id && r.base === base));
    if (deja) return toast(`${eleveNom(e)} est déjà dans cette liste pour le ${base}.`, true);
    const note = [rate ? `raté le ${fmtDate(rate)}` : '', f.elements.note.value.trim()].filter(Boolean).join(' · ');
    e.listesExamen = (e.listesExamen || []).concat({ id: uid(), liste: d.l, base, le: todayISO(), note, ...(rate ? { rate } : {}) });
    if (d.l === 'repassage' && f.elements.frais && f.elements.frais.checked) ajouterFraisDu(e.id, `Repassage examen ${base}`, (DB.settings.fraisRepassage || {})['exam_' + base] || 0);
    save(); closeModal(); render(); toast(`✍️ ${eleveNom(e)} ajouté (${base})`);
  },
  retirerListeExamen(d, el, ev) {
    if (ev) ev.stopPropagation();
    const e = byId('eleves', d.eleve); if (!e) return;
    if (!confirm(`Retirer ${eleveNom(e)} de cette liste ?`)) return;
    e.listesExamen = (e.listesExamen || []).filter((x) => x.id !== d.x); save(); render();
  },
  annulerExam() {
    const s = byId('seances', draft.id); if (!s) return;
    if (s.annule) { delete s.annule; save(); closeModal(); render(); return toast('↩️ Examen rétabli'); }
    if (!confirm(`Noter l'examen du ${fmtDate(s.date)} à ${s.debut} comme annulé par la préfecture ?\n\nIl reste sur le planning (barré), avec ses élèves, pour savoir qui replacer.`)) return;
    s.annule = { par: 'préfecture', le: todayISO() };
    save(); closeModal(); render(); toast('🚫 Examen noté annulé par la préfecture');
  },
  saveSeanceMoniteur() {
    const s = byId('seances', draft.id);
    if (!s || !seanceAMoi(s)) return closeModal();
    $$('[data-presence-i]').forEach((el) => { draft.eleves[+el.dataset.presenceI].statut = el.value; });
    s.eleves = draft.eleves;
    save(); closeModal(); render(); toast('Enregistré');
  },
  setType(d) {
    readDraft();
    const avant = draft.type;
    draft.type = d.t;
    if (categorie(draft.type) !== 'lecon') { delete draft.prepa; draft.eleves.forEach((p) => delete p.mode); }
    for (const p of draft.eleves) if (!statutsEleve(draft, p)[p.statut]) p.statut = 'prevu';
    if (!draft.id && categorie(avant) !== categorie(draft.type)) draft.fin = fromMin(toMin(draft.debut) + dureeDe(draft.type));
    refreshDraft();
  },
  setHoraireEleve(d, el) {
    const p = draft.eleves[+d.i]; if (!p) return;
    delete p.horaireAuto;
    if (!el.value) { delete p.dec; delete p.dur; } else { const [dec, dur] = el.value.split('-').map(Number); p.dec = dec; p.dur = dur; }
    refreshDraft();
  },
  setVehicule(d, el) { const p = draft.eleves[+d.i]; if (p) { p.vehicule = el.value === 'scooter' ? 'scooter' : 'moto'; refreshDraft(); } },
  setModeEleveSel(d, el) { ACTIONS.setModeEleve({ i: d.i, m: el.value }); },
  voirHoraire(d) { const p = draft.eleves[+d.i]; if (p) { p.voirHoraire = true; refreshDraft(); } },
  setModeEleve(d) {
    const p = draft.eleves[+d.i]; if (!p) return;
    const parDefaut = 'lecon';
    const avant = p.mode;
    if (d.m === parDefaut) delete p.mode; else p.mode = d.m;
    // l'évaluation dure 1h : dans une leçon plus longue, l'élève passe tout seul sur la 1re heure
    if (d.m === 'evaluation' && avant !== 'evaluation' && p.dur == null && toMin(draft.fin) - toMin(draft.debut) > 60) { p.dec = 0; p.dur = 60; p.horaireAuto = true; }
    if (d.m !== 'evaluation' && avant === 'evaluation' && p.horaireAuto) { delete p.dec; delete p.dur; delete p.horaireAuto; }
    if (!statutsEleve(draft, p)[p.statut]) p.statut = 'prevu';
    refreshDraft();
  },
  setDuree(d) { draft.fin = fromMin(toMin(draft.debut) + Number(d.d)); refreshDraft(); },
  setFin(d, el) {
    readDraft();
    if (!el.value || toMin(el.value) <= toMin(draft.debut)) { el.value = draft.fin; return toast('L\'heure de fin doit être après le début', true); }
    draft.fin = el.value; refreshDraft();
  },
  setRdvAvance(d) {
    readDraft();
    draft.rdvHeure = fromMin(Math.max(0, toMin(draft.debut) - Number(d.m)));
    $('#s-rdvh').value = draft.rdvHeure; refreshDraft();
  },
  searchEleve() { renderResults(); },
  plChercheEleve(d, el) {
    const q = nrmTxt(el.value);
    const box = el.parentElement.querySelector('.pl-res'); if (!box) return;
    if (!q) { box.innerHTML = ''; return; }
    const liste = DB.eleves.filter((e) => nrmTxt(`${e.nom} ${e.prenom} ${e.prenom} ${e.nom}`).includes(q)).sort(triNom).slice(0, 8);
    box.innerHTML = liste.map((e) => `<button class="result" data-action="plChoisirEleve" data-id="${e.id}"><span class="dot" style="background:${esc(agenceDe(e)?.couleur || '#94a3b8')}"></span><span><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</span><span class="muted small">${esc(agenceDe(e)?.nom || '')}</span></button>`).join('') || '<div class="muted small" style="padding:6px">Aucun élève</div>';
  },
  plModePose(d) { UI.modePose = { eid: d.id, m: d.m }; render(); },
  plTypePose(d) { UI.typePose = { eid: d.id, t: d.t }; render(); },
  plChoisirEleve(d) { UI.eleveSel = d.id; memoEleveSel(); render(); },
  plFiche(d) { go('eleves', { eleveOuvert: d.id, ongletFiche: 'lecons', retourPlanning: true }); },
  plSansEleve() { UI.eleveSel = null; memoEleveSel(); TRACE.selection = null; render(); },
  plAllerLecon(d) { UI.date = d.date; render(); setTimeout(() => document.querySelector(`.ag-bloc[data-id="${d.id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); },
  planifierEleve(d) { go('planning', { eleveSel: d.id, mode: UI.mode || 'semaine' }); memoEleveSel(); },
  ajoutCreneau(d, el, e) {
    if (GLISSE.ignorerClic) return;
    const s0 = byId('seances', d.id);
    if (s0 && avecDoubleClic(e, () => { // simple clic : 1h sélectionnée dans la leçon
      const a = toMin(s0.debut) + (+d.dec || 0);
      TRACE.selection = { date: s0.date, mon: s0.moniteurId, a, b: Math.min(toMin(s0.fin), a + 60), lecon: s0.id }; render();
    }, () => placerDirect({ lecon: s0, dec: +d.dec || 0 }))) return;
    const s = byId('seances', d.id); if (!s) return;
    const tot = toMin(s.fin) - toMin(s.debut), dec = Math.min(+d.dec || 0, tot - 30);
    openSeance(s);
    draft.nouveau = { dec, dur: Math.min(60, tot - dec) };
    refreshDraft();
    setTimeout(() => $('#s-search')?.focus(), 50);
  },
  nouveauDuree(d) { if (draft.nouveau) { draft.nouveau.dur = +d.dur; refreshDraft(); } },
  nouveauAnnuler() { delete draft.nouveau; refreshDraft(); },
  pickEleve(d) {
    if (draft.eleves.length >= capDe(draft)) return toast('Complet', true);
    if (isExam(draft.type) && !verifierPaiementExamen(d.id, draft.type)) return;
    const nv = draft.nouveau; delete draft.nouveau;
    const tot = toMin(draft.fin) - toMin(draft.debut);
    draft.eleves.push(nv && !(nv.dec === 0 && nv.dur >= tot) ? { eleveId: d.id, statut: 'prevu', dec: nv.dec, dur: nv.dur } : { eleveId: d.id, statut: 'prevu' });
    $('#s-search').value = '';
    refreshDraft();
    $('#s-search')?.focus();
  },
  removeEleve(d) {
    const p = draft.eleves[+d.i];
    if (p.factureId && !confirm('Cette leçon est déjà facturée pour cet élève. La retirer quand même ?')) return;
    draft.eleves.splice(+d.i, 1);
    refreshDraft();
  },
  setPresBtn(d) {
    readDraft();
    const p = draft.eleves[+d.i]; p.statut = p.statut === d.s ? 'prevu' : d.s; // 2e appui : on revient à « prévu »
    refreshDraft(); renderSuggestions();
    if (p.statut === 'excuse' && $('#s-suggest .result')) toast('Une place s\'est libérée : voyez les élèves proposés en bas 💡');
  },
  tousPresents() {
    readDraft();
    for (const p of draft.eleves) if (p.statut === 'prevu' && statutsEleve(draft, p) === STATUTS_PRESENCE) p.statut = 'present';
    refreshDraft(); renderSuggestions();
  },
  setPresence(d, el) {
    draft.eleves[+d.i].statut = el.value; el.className = 'presence ' + el.value;
    renderSuggestions();
    if (el.value === 'excuse' && $('#s-suggest .result')) toast('Une place s\'est libérée : voyez les élèves proposés en bas 💡');
  },
  quickEleve() {
    readDraft();
    const snapshot = draft;
    const q = ($('#s-search')?.value || '').trim();
    const [nom, ...rest] = q.split(/\s+/);
    openEleve({ nom: nom || '', prenom: rest.join(' '), agenceId: DB.agences[0]?.id, formation: 'A2', statut: 'en_cours' }, {
      onSaved: (e) => {
        const nv = snapshot.nouveau; delete snapshot.nouveau;
        const tot = toMin(snapshot.fin) - toMin(snapshot.debut);
        if (snapshot.eleves.length < capDe(snapshot)) snapshot.eleves.push(nv && !(nv.dec === 0 && nv.dur >= tot) ? { eleveId: e.id, statut: 'prevu', dec: nv.dec, dur: nv.dur } : { eleveId: e.id, statut: 'prevu' });
        openSeance(snapshot);
      },
      onCancel: () => openSeance(snapshot),
    });
  },
  saveSeance() {
    readDraft();
    const { errors } = seanceConflicts(draft);
    if (errors.length) { refreshDraft(); return toast(errors[0], true); }
    if (!draft.eleves.length && !(isExam(draft.type) && draft.places) && !confirm('Aucun élève : placer quand même ce créneau ?')) return;
    // Admis à l'examen circulation → permis obtenu
    const recus = draft.type === 'exam_circulation' ? draft.eleves.filter((p) => p.statut === 'admis').map((p) => byId('eleves', p.eleveId)).filter((e) => e && e.statut !== 'obtenu').map((e) => e.id) : [];
    if (draft.id) Object.assign(byId('seances', draft.id), draft);
    else { draft.id = uid(); DB.seances.push(draft); }
    save(); closeModal(); render(); toast(isExam(draft.type) ? 'Examen enregistré' : isBlanc(draft.type) ? 'Examen blanc enregistré' : 'Leçon enregistrée');
    if (recus.length) { apresAdmisCirculation(recus); render(); }
    else if (draft.type === 'exam_plateau') apresAdmisPlateau(draft.eleves.filter((p) => p.statut === 'admis').map((p) => p.eleveId));
  },
  deleteSeance() {
    if (draft.eleves.some((p) => p.factureId)) return toast('Impossible : cette leçon est déjà facturée.', true);
    if (!confirm('Supprimer cette leçon ?')) return;
    DB.seances = DB.seances.filter((s) => s.id !== draft.id);
    save(); closeModal(); render(); toast('Leçon supprimée');
  },
  duplicateSeance() {
    readDraft();
    const copy = JSON.parse(JSON.stringify(draft));
    copy.id = undefined;
    copy.date = addDays(copy.date, 7);
    copy.eleves = copy.eleves.map((p) => ({ eleveId: p.eleveId, statut: 'prevu' }));
    openSeance(copy);
    toast('Copie prête : vérifiez puis validez');
  },

  /* Élèves */
  rechercheEleve(d, el) {
    // instantané : on cache les lignes qui ne correspondent pas, sans recalculer toute la liste
    UI.rechercheEleve = el.value;
    const q = nrmTxt(el.value);
    let n = 0;
    $$('#view tr[data-q]').forEach((tr) => { const ok = !q || tr.dataset.q.includes(q); tr.hidden = !ok; if (ok) n++; });
    const vide = $('#view tr.rien-trouve');
    if (vide) { vide.hidden = n > 0; const rq = vide.querySelector('.rq'); if (rq) rq.textContent = el.value; }
  },
  filtreAgence(d, el) { UI.filtreAgence = el.value; render(); },
  voirAnciens(d, el) { UI.voirAnciens = el.checked; render(); },
  choisirDesign(d) { DB.settings.designPdf = d.k; save(); render(); toast(d.k === 'moderne' ? 'Style moderne activé' : 'Style classique'); },
  choisirPalette(d) { DB.settings.couleursPdf = d.k; save(); render(); toast('Couleurs : ' + PALETTES[d.k].nom); },
  paletteAgence(d, el) {
    const a = byId('agences', d.id);
    if (el.value) a.couleursPdf = el.value; else delete a.couleursPdf;
    save(); render(); toast(`${a.nom} : ${el.value ? PALETTES[el.value].nom : 'couleur générale'}`);
  },
  apercuPalette(d) {
    const e = (d && d.agence ? DB.eleves.find((x) => x.agenceId === d.agence) : null) || DB.eleves[0];
    if (d && d.agence && (!e || e.agenceId !== d.agence)) return toast("Aucun élève dans cette auto-école pour l'exemple", true);
    if (!e) return toast("Ajoutez d'abord un élève", true);
    window.open(URL.createObjectURL(buildCarteRdvPdf(e.id, rdvAVenir(e.id)).output('blob')), '_blank');
  },
  ongletEleves(d) { UI.ongletEleves = d.o; render(); },
  importExamens() { if (!DB.moniteurs.length) return toast('Ajoutez d\'abord un moniteur', true); openImport(); },
  impCreer(d) {
    const x = importInconnus[+d.i]; if (!x) return;
    $$('.modal [data-on-change=impEdit]').forEach((el) => { const r = importRows[+el.dataset.i]; if (r) r[el.dataset.k] = el.value; });
    const cap = (t) => t.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase());
    const e = { id: uid(), nom: cap(x.nom), prenom: cap(x.prenom), agenceId: DB.agences[0]?.id, formation: 'A2', statut: 'en_cours', inscription: todayISO() };
    DB.eleves.push(e); save();
    importRows.push({ eleveId: e.id, nomLu: x.nomLu, type: x.type, date: x.date, debut: x.debut, lieu: x.lieu, lieuLu: x.lieuLu });
    if (x.nomLu) retenirNomLu(x.nomLu, e.id);
    importInconnus.splice(+d.i, 1);
    openImportApercu(); toast(`${eleveNom(e)} créé (auto-école : ${agenceDe(e)?.nom || '—'}, à corriger sur sa fiche si besoin)`);
  },
  importAnalyser() {
    importTexte = $('#imp-texte').value;
    if (!importTexte.trim()) return toast('Collez d\'abord le texte', true);
    importRows = analyserImport(importTexte);
    appliquerBlocages();
    UI.importAgRdv = undefined;
    openImportApercu();
  },
  importRetour() { openImport(); },
  impEdit(d, el) {
    const r = importRows[+d.i];
    if (d.k === 'eleveId' && el.value === '__bloc__') { // place bloquée : on retient le nom lu (ou celui de l'élève reconnu)
      const e = byId('eleves', r.eleveId); const nom = r.nomLu || (e ? e.nom + ' ' + e.prenom : '');
      if (nom) retenirBlocage(nom);
      r.bloc = true; r.nomLu = nom; r.eleveId = ''; return;
    }
    if (d.k === 'eleveId') { r.bloc = false; if (r.nomLu && el.value) retenirNomLu(r.nomLu, el.value); }
    r[d.k] = el.value;
  },
  impBloc(d) {
    const x = importInconnus[+d.i]; if (!x) return;
    $$('.modal [data-on-change=impEdit]').forEach((el) => { const r = importRows[+el.dataset.i]; if (r && el.value !== '__bloc__') r[el.dataset.k] = el.value; });
    UI.importMon = $('#imp-mon').value;
    retenirBlocage(x.nom + ' ' + x.prenom);
    importRows.push({ eleveId: '', bloc: true, nomLu: x.nom + ' ' + x.prenom, type: x.type, date: x.date, debut: x.debut, lieu: x.lieu });
    importInconnus.splice(+d.i, 1);
    openImportApercu(); toast(`🔒 « ${x.nom} ${x.prenom} » : place bloquée. Ce nom sera reconnu automatiquement la prochaine fois.`);
  },
  impCest(d, el) {
    const x = importInconnus[+d.i]; const e = byId('eleves', el.value); if (!x || !e) return;
    $$('.modal [data-on-change=impEdit]').forEach((f) => { const r = importRows[+f.dataset.i]; if (r && f.value !== '__bloc__') r[f.dataset.k] = f.value; });
    UI.importMon = $('#imp-mon').value;
    retenirNomLu(x.nomLu || x.nom + ' ' + x.prenom, e.id);
    importRows.push({ eleveId: e.id, nomLu: x.nomLu, type: x.type, date: x.date, debut: x.debut, lieu: x.lieu, lieuLu: x.lieuLu });
    importInconnus.splice(+d.i, 1);
    openImportApercu(); toast(`« ${x.nomLu || x.nom} » = ${eleveNom(e)} : retenu pour les prochaines fois`);
  },
  impOublierBloc(d) { UI.importMon = $('#imp-mon').value; nomsBlocage().splice(+d.i, 1); save(); openImportApercu(); },
  impMonTous(d, el) { UI.importMon = el.value; importRows.forEach((r) => { r.mon = el.value; }); $$('.modal select[data-k=mon]').forEach((x) => { x.value = el.value; }); },
  impAgRdv(d, el) { UI.importAgRdv = el.value; },
  impCentreTous() {
    const v = ($('#imp-centre-tous').value || '').trim(); if (!v) return;
    $$('.modal [data-on-change=impEdit]').forEach((el) => { const r = importRows[+el.dataset.i]; if (r) r[el.dataset.k] = el.value; });
    UI.importMon = $('#imp-mon').value;
    importRows.forEach((r) => { r.lieu = v; }); importInconnus.forEach((x) => { x.lieu = v; });
    openImportApercu(); toast(`Centre « ${v} » mis sur toutes les lignes`);
  },
  impDel(d) { UI.importMon = $('#imp-mon').value; importRows.splice(+d.i, 1); openImportApercu(); },
  impAdd() {
    UI.importMon = $('#imp-mon').value;
    const last = importRows[importRows.length - 1];
    importRows.push({ eleveId: '', type: last?.type || 'exam_plateau', date: last?.date || '', debut: last?.debut || '08:00', lieu: last?.lieu || '' });
    openImportApercu();
  },
  importValider: validerImport,
  placerRepassage(d, el, ev) {
    ev.stopPropagation();
    const date = todayISO() < UI.date ? UI.date : todayISO();
    openSeance({
      type: d.type, date, debut: '08:00', fin: fromMin(toMin('08:00') + (DB.settings.dureeDefaut[d.type] || 180)),
      moniteurId: DB.moniteurs[0]?.id, lieu: '', eleves: [{ eleveId: d.eleve, statut: 'prevu' }],
    });
    toast('Choisissez la date et l\'heure du repassage');
  },
  newEleve() { openEleve({ agenceId: UI.filtreAgence || DB.agences[0]?.id, formation: 'A2', statut: 'en_cours' }); },
  editEleve(d) { openEleve(byId('eleves', d.id)); },
  openFiche(d) { go('eleves', { eleveOuvert: d.id, ongletFiche: 'lecons' }); },
  openFicheCompte(d) { go('eleves', { eleveOuvert: d.id, ongletFiche: 'compte' }); },
  ongletFiche(d) { UI.ongletFiche = d.o; render(); },
  backEleves() {
    UI.eleveOuvert = null;
    if (UI.retourPlanning) { UI.retourPlanning = false; return go('planning'); }
    render();
  },
  deleteEleve(d) {
    const id = d.id; const e = byId('eleves', id); if (!e) return;
    const nf = DB.factures.filter((f) => f.eleveId === id).length, np = DB.paiements.filter((p) => p.eleveId === id).length;
    const nc = DB.contrats.filter((c) => c.eleveId === id).length;
    const nl = DB.seances.filter((s) => s.eleves.some((p) => p.eleveId === id)).length;
    if (nf || np || nc) {
      // il a des papiers : on peut quand même le supprimer, après une confirmation claire
      const liste = [np && `${np} paiement${np > 1 ? 's' : ''}`, nf && `${nf} facture${nf > 1 ? 's' : ''}`, nc && `${nc} contrat${nc > 1 ? 's' : ''}`].filter(Boolean).join(', ');
      if (!confirm(`⚠️ Supprimer ${eleveNom(e)} pour de bon ?\n\nIl est retiré de ses ${nl} leçon${nl > 1 ? 's' : ''}, et on supprime aussi : ${liste}.\nSes paiements ne compteront plus dans la caisse ni dans l'export comptable${nf ? ', et ses factures disparaîtront (leur numéro ne sera pas réutilisé)' : ''}.\n\nPour garder une trace, mettez-le plutôt en « Abandon ».`)) return;
      if (!confirm(`Dernière vérification : supprimer définitivement ${eleveNom(e)} ?`)) return;
      DB.paiements = DB.paiements.filter((p) => p.eleveId !== id);
      DB.factures = DB.factures.filter((f) => f.eleveId !== id);
      DB.contrats = DB.contrats.filter((c) => c.eleveId !== id);
      if (Array.isArray(DB.suivi)) DB.suivi = DB.suivi.filter((x) => x.eleveId !== id);
    } else if (!confirm('Supprimer cet élève et le retirer de ses leçons ?')) return;
    DB.eleves = DB.eleves.filter((x) => x.id !== id);
    for (const s of DB.seances) s.eleves = s.eleves.filter((p) => p.eleveId !== id);
    UI.eleveOuvert = null;
    save(); closeModal(); render(); toast('Élève supprimé');
  },
  carteRdv(d) { sendCarteRdv(d.id); },
  carteRdvTous(d) { sendCarteRdv(d.id, d.tous === '1'); },
  carteCompleter(d) { const id = d.id; openEleve(byId('eleves', id), { onSaved: () => { render(); sendCarteRdv(id); }, onCancel: () => sendCarteRdv(id) }); },
  cartesRdvListe() { openCartesRdv(); },
  carteRdvDepuisListe(d) { (UI.cartesEnvoyees || (UI.cartesEnvoyees = new Set())).add(d.id); sendCarteRdv(d.id); },

  /* Factures */
  newFacture(d) {
    const eleve = d.eleve ? byId('eleves', d.eleve) : null;
    const f = { eleveId: eleve?.id || '', date: todayISO(), lignes: [] };
    if (eleve) for (const x of nonFactures(eleve.id)) if (x.part.statut !== 'prevu') f.lignes.push(ligneSeance(x.seance, eleve.id));
    openFacture(f);
  },
  factureEleve(d, el) {
    const e = byId('eleves', el.value);
    draftFacture.eleveId = el.value;
    draftFacture.date = $('[name=date]').value;
    draftFacture.lignes = draftFacture.lignes.filter((l) => !l.seanceId);
    if (e) for (const x of nonFactures(e.id)) if (x.part.statut !== 'prevu') draftFacture.lignes.push(ligneSeance(x.seance, e.id));
    openFacture(draftFacture);
  },
  factureAddLecons() {
    for (const i of $$('#dispo-lecons input:checked')) draftFacture.lignes.push(ligneSeance(byId('seances', i.value), draftFacture.eleveId));
    draftFacture.date = $('[name=date]').value;
    openFacture(draftFacture);
  },
  ligneEdit(d, el) {
    const l = draftFacture.lignes[+d.i];
    l[d.k] = el.value;
    $('#lt-' + d.i).textContent = eur((Number(l.qte) || 0) * (Number(l.pu) || 0));
    updateTotalFacture();
  },
  ligneDel(d) { draftFacture.lignes.splice(+d.i, 1); renderLignes(); },
  saveFacture,
  editFacture(d) { openFacture(byId('factures', d.id)); },
  sendFacture(d, el, ev) { ev.stopPropagation(); sendFacture(d.id); },
  deleteFacture(d) {
    const f = byId('factures', d.id);
    if (DB.paiements.some((p) => p.factureId === f.id)) return toast('Des paiements sont liés à cette facture : supprimez-les d\'abord.', true);
    if (!confirm(`Supprimer la facture ${f.numero} ?`)) return;
    for (const s of DB.seances) for (const p of s.eleves) if (p.factureId === f.id) delete p.factureId;
    DB.factures = DB.factures.filter((x) => x.id !== f.id);
    save(); closeModal(); render(); toast('Facture supprimée');
  },

  /* Paiements */
  ongletPaiements(d) { UI.ongletPaiements = d.o; render(); },
  moisEnc(d, el) { if (el.value) { UI.moisEnc = el.value; render(); } },
  debutComptes(d, el) { DB.settings.debutComptes = el.value || ''; save(); render(); },
  newPaiement(d) { openPaiement({ eleveId: d.eleve || '', mode: 'CB' }); },
  editPaiement(d) { openPaiement(byId('paiements', d.id)); },
  deletePaiement(d) {
    if (!confirm('Supprimer ce paiement ?')) return;
    DB.paiements = DB.paiements.filter((p) => p.id !== d.id);
    save(); closeModal(); render(); toast('Paiement supprimé');
  },

  /* Paramètres */
  saveSettings() {
    const f = formData($('#settings-form'));
    const s = DB.settings;
    s.capacite.circulation = Math.max(1, parseInt(f.capCirc, 10) || 3);
    s.capacite.plateau = Math.max(1, parseInt(f.capPlateau, 10) || 5);
    s.nbScooters = f.nbScooters === '' || f.nbScooters == null ? 1 : Math.max(0, parseInt(f.nbScooters, 10) || 0);
    s.tarifHeure.circulation = Number(f.tarifCirc) || 0;
    s.tarifEvaluation = f.tarifEval === '' || f.tarifEval == null ? 50 : Number(f.tarifEval) || 0;
    s.tarifHeure.plateau = Number(f.tarifPlateau) || 0;
    s.tarifExamen.exam_plateau = Number(f.tarifExP) || 0;
    s.tarifExamen.exam_circulation = Number(f.tarifExC) || 0;
    s.fraisRepassage.exam_plateau = Number(f.repP) || 0;
    s.fraisRepassage.exam_circulation = Number(f.repC) || 0;
    s.heuresPrepa.min = parseInt(f.prepaMin, 10) || 0;
    s.heuresPrepa.max = Math.max(s.heuresPrepa.min, parseInt(f.prepaMax, 10) || 0);
    s.heuresMinExamen = { plateau: Math.max(0, Number(f.minExP) || 0), circulation: Math.max(0, Number(f.minExC) || 0) };
    if (f.heureMin && f.heureMax && toMin(f.heureMax) > toMin(f.heureMin)) { s.heureMin = f.heureMin; s.heureMax = f.heureMax; }
    s.conditionsRdv = f.conditionsRdv;
    s.mentionsFacture = f.mentionsFacture;
    save(); render(); toast('Paramètres enregistrés');
  },
  editEntreprise() {
    openSimpleForm({
      title: 'Mon auto-école',
      values: DB.entreprise,
      fields: [
        { name: 'nom', label: 'Nom *', required: true, full: true },
        { name: 'adresse', label: 'Adresse', full: true },
        { name: 'cp', label: 'Code postal' }, { name: 'ville', label: 'Ville' },
        { name: 'tel', label: 'Téléphone', type: 'tel' }, { name: 'email', label: 'E-mail', type: 'email' },
        { name: 'siret', label: 'SIRET' }, { name: 'agrement', label: 'N° agrément' },
        { name: 'prefixe', label: 'Début des n° de facture *', required: true },
        { name: 'compteur', label: 'Dernier n° de facture utilisé', type: 'number' },
        { name: 'tva', label: 'TVA % (0 si non assujetti)', type: 'number', step: '0.1' },
      ],
      onSave: (data) => {
        data.compteur = parseInt(data.compteur, 10) || 0;
        data.tva = Number(data.tva) || 0;
        Object.assign(DB.entreprise, data);
        if (Cloud.actif) Cloud.setCompteur(data.compteur).catch(() => {});
      },
    });
  },
  numParAgence(d, el) { DB.settings.numerotationParAgence = el.checked; save(); render(); },
  editAgence(d) {
    const a0 = d.id ? byId('agences', d.id) : null;
    const a = a0;
    if (a0) a0.dernierNumero = (DB.entreprise.compteurs || {})['a_' + a0.id] || 0;
    setTimeout(() => { if (a0) delete a0.dernierNumero; }, 0);
    openSimpleForm({
      title: a ? "Modifier l'auto-école" : 'Nouvelle auto-école',
      values: a || { couleur: COULEURS_AGENCE[DB.agences.length % COULEURS_AGENCE.length] },
      fields: [
        { name: 'logo', label: "Logo de l'auto-école", type: 'image', aide: 'Il apparaît sur les factures, les contrats et les cartes de rendez-vous. Un fichier PNG sur fond transparent rend le mieux.' },
        { name: 'nom', label: "Nom de l'auto-école *", required: true, full: true },
        { name: 'adresse', label: 'Adresse', full: true },
        { name: 'cp', label: 'Code postal' }, { name: 'ville', label: 'Ville' },
        { name: 'tel', label: 'Téléphone', type: 'tel' }, { name: 'email', label: 'E-mail', type: 'email' },
        { name: 'avisGoogle', label: '⭐ Lien « laisser un avis » Google (envoyé aux élèves qui ont leur permis)', type: 'url', full: true },
        { name: 'siret', label: 'SIRET' }, { name: 'exploitant', label: 'Représentée par (exploitant)' },
        { name: 'agrement', label: "N° d'agrément" }, { name: 'dateAgrement', label: "Date de l'agrément", type: 'date' },
        { name: 'assureur', label: 'Assureur (responsabilité civile)' }, { name: 'police', label: "N° de contrat d'assurance" },
        { name: 'garantie', label: "Garantie financière (organisme et montant) — vide s'il n'y en a pas", full: true },
        { name: 'mediateur', label: 'Médiateur de la consommation (nom, site internet)', full: true },
        { name: 'couleur', label: 'Couleur dans le planning', type: 'color' },
        { name: 'prixEvaluation', label: "Prix de l'évaluation de départ (€) — 0 = offerte, vide = prix normal", type: 'number', step: '0.01' },
        { name: 'prefixeFacture', label: 'Début des n° de facture (ex : TRE)' },
        { name: 'dernierNumero', label: 'Dernier n° de facture utilisé (cette année)', type: 'number' },
      ],
      onSave: (data) => {
        const dernier = data.dernierNumero; delete data.dernierNumero;
        if (data.prixEvaluation === '' || data.prixEvaluation == null) delete data.prixEvaluation; else data.prixEvaluation = Number(data.prixEvaluation) || 0;
        if (a && !('prixEvaluation' in data)) delete a.prixEvaluation;
        data.prefixeFacture = String(data.prefixeFacture || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        let cible = a;
        if (a) Object.assign(a, data); else { cible = { id: uid(), ...data }; DB.agences.push(cible); }
        if (dernier !== '' && dernier != null) {
          const n = parseInt(dernier, 10) || 0;
          DB.entreprise.compteurs = DB.entreprise.compteurs || {};
          DB.entreprise.compteurs['a_' + cible.id] = n;
          if (Cloud.actif) Cloud.setCompteur(n, 'a_' + cible.id).catch(() => {});
        }
      },
      onDelete: a && (() => {
        if (DB.agences.length < 2) { toast('Il faut au moins une agence.', true); return false; }
        if (DB.eleves.some((x) => x.agenceId === a.id)) { toast('Des élèves sont inscrits dans cette agence.', true); return false; }
        if (!confirm('Supprimer cette agence ?')) return false;
        DB.agences = DB.agences.filter((x) => x.id !== a.id); return true;
      }),
    });
  },
  editMoniteur(d) {
    const m = d.id ? byId('moniteurs', d.id) : null;
    openSimpleForm({
      title: m ? 'Modifier le moniteur' : 'Nouveau moniteur',
      values: m || { couleur: '#22c55e' },
      fields: [
        { name: 'prenom', label: 'Prénom *', required: true }, { name: 'nom', label: 'Nom' },
        { name: 'tel', label: 'Téléphone', type: 'tel' }, { name: 'couleur', label: 'Couleur', type: 'color' },
        { name: 'tauxHoraire', label: 'Taux horaire (€ de l\'heure, pour le récap et la paie)', type: 'number', step: '0.01' },
      ],
      onSave: (data) => { if (m) Object.assign(m, data); else DB.moniteurs.push({ id: uid(), ...data }); },
      onDelete: m && (() => {
        if (DB.seances.some((s) => s.moniteurId === m.id)) { toast('Ce moniteur a des leçons au planning.', true); return false; }
        if (!confirm('Supprimer ce moniteur ?')) return false;
        DB.moniteurs = DB.moniteurs.filter((x) => x.id !== m.id); return true;
      }),
    });
  },
  regrouperForfaits() {
    const g = forfaitsARegrouper(); if (!g) return;
    const apercu = DB.agences.map((a) => `• ${a.nom} : ${eur(g.prix[a.id] ?? g.base)}`).join('\n');
    if (!confirm(`Regrouper ces ${g.length} forfaits en un seul « ${g.nom} » ?\n\nPrix par auto-école :\n${apercu}\n\nLes élèves qui ont déjà un de ces forfaits gardent leur prix.`)) return;
    const cible = g.cible;
    Object.assign(cible, { libelle: g.nom, heures: g.heures, prix: g.base, prixAgences: g.prix });
    const ids = new Set(g.liste.map((p) => p.id));
    for (const e of DB.eleves) if (e.forfait && ids.has(e.forfait.prestationId)) e.forfait.prestationId = cible.id;
    DB.prestations = DB.prestations.filter((p) => p === cible || !ids.has(p.id));
    save(); render();
    toast(`✅ Un seul forfait « ${g.nom} », avec le prix de chaque auto-école`);
  },
  editPrestation(d) {
    const p = d.id ? byId('prestations', d.id) : null;
    const valeurs = Object.assign({}, p || {});
    for (const a of DB.agences) { const v = p && p.prixAgences ? p.prixAgences[a.id] : null; valeurs['pa_' + a.id] = v != null && v !== '' ? v : ''; }
    openSimpleForm({
      title: p ? 'Modifier la prestation' : 'Nouvelle prestation',
      values: valeurs,
      fields: [{ name: 'libelle', label: 'Libellé *', required: true, full: true }, { name: 'prix', label: 'Prix TTC par défaut (€)', type: 'number', step: '0.01', required: true },
        { name: 'heures', label: 'Heures de conduite incluses (si c\'est un forfait)', type: 'number', step: '0.5' },
        ...DB.agences.map((a) => ({ name: 'pa_' + a.id, label: `Prix à ${a.nom} (€) — vide = prix par défaut`, type: 'number', step: '0.01' }))],
      onSave: (data) => {
        const prixAgences = {};
        for (const a of DB.agences) { const v = data['pa_' + a.id]; delete data['pa_' + a.id]; if (v !== '' && v != null && !isNaN(Number(v))) prixAgences[a.id] = Number(v); }
        data.prix = Number(data.prix) || 0; data.heures = Number(data.heures) || 0; data.prixAgences = prixAgences;
        let cible = p;
        if (p) Object.assign(p, data); else { cible = { id: uid(), ...data }; DB.prestations.push(cible); }
        // les élèves qui ont déjà ce forfait : proposer de mettre leur prix à jour
        const aMettreAJour = DB.eleves.filter((e) => e.forfait && e.forfait.prestationId === cible.id && Math.abs((Number(e.forfait.prix) || 0) - prixPour(cible, e.agenceId)) > 0.005);
        if (aMettreAJour.length && confirm(`${aMettreAJour.length} élève${aMettreAJour.length > 1 ? 's ont' : ' a'} déjà le forfait « ${cible.libelle} » à un autre prix.\n\nMettre à jour leur prix avec celui de leur auto-école ?`)) {
          for (const e of aMettreAJour) e.forfait.prix = round2(prixPour(cible, e.agenceId));
        }
      },
      onDelete: p && (() => { if (!confirm('Supprimer cette prestation ?')) return false; DB.prestations = DB.prestations.filter((x) => x.id !== p.id); return true; }),
    });
  },
  exportData() {
    downloadBlob(new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' }), nomSauvegarde());
    if (directionIci()) { marquerSauvegarde('telechargement'); render(); }
  },
  importData(d, el) {
    const file = el.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!data.eleves || !data.seances) throw new Error('fichier non reconnu');
        if (!confirm(Cloud.actif ? 'ATTENTION : mode partagé. Remplacer le planning de TOUT LE MONDE par celui de la sauvegarde ?' : 'Remplacer toutes les données actuelles par celles de la sauvegarde ?')) return;
        DB = migrate(data); save(); render(); toast('Données restaurées');
      } catch (err) { toast('Restauration impossible : ' + err.message, true); }
    };
    reader.readAsText(file);
  },
  async cloudLogin(d, el) {
    const form = $('#login-form');
    if (!form.reportValidity()) return;
    const { email, password } = formData(form);
    Cloud.error = '';
    if (!Cloud.auth) { Cloud.error = "La connexion en ligne n'a pas démarré. Fermez l'appli (ou l'onglet) et rouvrez-la."; return render(); }
    const bouton = el || $('[data-action=cloudLogin]');
    if (bouton) { bouton.disabled = true; bouton.textContent = '⏳ Connexion…'; }
    // si rien ne se passe (Safari bloqué, réseau coupé), on le dit au lieu de laisser un bouton muet
    const lent = setTimeout(() => { if (bouton && bouton.isConnected && !Cloud.user) bouton.textContent = '⏳ Connexion… (2e essai)'; }, 8500);
    try { await Cloud.login(email, password); }
    catch (e) {
      const code = String((e && e.code) || '');
      Cloud.error = code === 'delai' ? "La connexion ne répond pas. Vérifiez internet, puis fermez tous les onglets Go Moto et fermez Safari complètement avant de rouvrir l'appli (pas en navigation privée)."
        : /network/.test(code) ? "Pas de connexion internet : réessayez quand le réseau revient."
        : /too-many-requests/.test(code) ? "Trop d'essais : attendez quelques minutes ou touchez « Mot de passe oublié ? »."
        : 'E-mail ou mot de passe incorrect.';
      render();
    } finally { clearTimeout(lent); if (!Cloud.user && bouton && bouton.isConnected) { bouton.disabled = false; bouton.textContent = 'Se connecter'; } }
  },
  cloudReparer() {
    if (!confirm("Réparer l'appli ?\n\nLa mémoire de cet appareil est vidée puis l'appli redémarre. Les données en ligne (élèves, planning, paiements) ne sont pas touchées.")) return;
    toast('🔧 Réparation… l\'appli redémarre');
    if (Cloud.fs) Cloud.reparer(); else location.reload();
  },
  async cloudReset() {
    const email = $('#login-form [name=email]').value.trim();
    if (!email) return toast("Tapez d'abord votre e-mail", true);
    try { await Cloud.resetPassword(email); toast('E-mail de réinitialisation envoyé'); }
    catch (e) { toast('Impossible : ' + e.message, true); }
  },
  menuPlanning() { openMenuPlanning(); },
  formExamenOuvrir() { UI.formExamenOuvert = true; render(); },
  paramOuvrir(d) { UI.paramSection = d.cle; UI.paramInfo = false; render(); window.scrollTo(0, 0); },
  paramInfo() { UI.paramInfo = !UI.paramInfo; render(); },
  paramRetour() { UI.paramSection = null; render(); window.scrollTo(0, 0); },
  voirANoter() { openANoter(); },
  anoterTous(d) {
    const s = byId('seances', d.id); if (!s) return;
    for (const p of s.eleves) if (p.statut === 'prevu') p.statut = 'present';
    save(); render(); openANoter(); toast('✅ Présences notées');
  },
  anoterOuvrir(d) { const s = byId('seances', d.id); if (s) { closeModal(); openSeance(s); } },
  menuEleves() { openMenuEleves(); },
  menuPaiements(d) { openMenuPaiements(d.debut); },
  async cloudLogout() { if (confirm(`Se déconnecter (${Cloud.user ? Cloud.user.email : ''}) ?`)) await Cloud.logout(); },
  async cloudUpload() {
    try { await Cloud.upload(DB); toast('Données envoyées en ligne ✅'); render(); }
    catch (e) { toast('Envoi impossible : ' + e.message, true); }
  },
  async cloudStartEmpty() {
    if (!confirm('Commencer avec un planning vide (les données de cet appareil ne seront pas envoyées) ?')) return;
    DB = defaultState();
    try { await Cloud.upload(DB); render(); } catch (e) { toast('Impossible : ' + e.message, true); }
  },
  cloudActiver() {
    try {
      const cfg = parseFirebaseConfig($('#cloud-cfg').value);
      Cloud.saveConfig(cfg);
      toast('Configuration enregistrée, redémarrage…');
      setTimeout(() => location.reload(), 600);
    } catch (e) { toast('Configuration non reconnue : ' + e.message, true); }
  },
  async cloudForget() {
    if (!confirm('Désactiver le planning partagé sur cet appareil ? (Les données en ligne ne sont pas effacées.)')) return;
    Cloud.forgetConfig();
    await Cloud.logout(); // recharge la page
  },
  accesMoniteur(d) {
    const m = byId('moniteurs', d.id);
    openAcces({
      titre: `Accès moniteur — ${esc(moniteurNom(m))}`,
      email: m.email || '',
      explication: `${esc(moniteurNom(m))} verra uniquement <strong>son</strong> planning : ses leçons et examens, le nom et le téléphone des élèves, et pourra noter présences et résultats.`,
      onOk: (email) => {
        if (DB.moniteurs.some((x) => x.id !== m.id && (x.email || '').toLowerCase() === email)) throw new Error('cet e-mail est déjà utilisé par un autre moniteur');
        m.email = email;
      },
    });
  },
  retirerAccesMoniteur(d) {
    const m = byId('moniteurs', d.id);
    if (!confirm(`Retirer l'accès de ${moniteurNom(m)} ? Il ne pourra plus voir le planning.`)) return;
    delete m.email; save(); render(); toast('Accès retiré');
  },
  ajouterAdmin() {
    openAcces({
      titre: 'Accès direction / secrétariat',
      explication: 'Cette personne aura un <strong>accès complet</strong> : planning, élèves, paiements, factures, contrats et paramètres.',
      onOk: (email) => {
        DB.settings.acces = DB.settings.acces || { admins: [] };
        if (!DB.settings.acces.admins.includes(email)) DB.settings.acces.admins.push(email);
      },
    });
  },
  retirerAdmin(d) {
    if (!confirm(`Retirer l'accès complet de ${d.email} ?`)) return;
    DB.settings.acces.admins = DB.settings.acces.admins.filter((x) => x !== d.email);
    save(); render(); toast('Accès retiré');
  },
  loadDemo() {
    if (Cloud.actif) return toast('Impossible en mode partagé : cela remplacerait le planning de tout le monde.', true);
    if (DB.eleves.length && !confirm('Remplacer les données actuelles par des données de démonstration ?')) return;
    DB = demoData(); save(); go('planning', { date: todayISO(), mode: 'jour' }); toast('Données de démonstration chargées');
  },
  resetData() {
    if (Cloud.actif) return toast('Impossible en mode partagé : cela effacerait le planning de tout le monde.', true);
    if (!confirm('Effacer TOUTES les données ?')) return;
    if (!confirm('Vraiment tout effacer ? C\'est irréversible.')) return;
    DB = defaultState(); save(); go('planning'); toast('Données effacées');
  },
};

Object.assign(ACTIONS, PROMO_ACTIONS, JOURNEE_ACTIONS, ECHEANCIER_ACTIONS, CASE_ELEVE_ACTIONS, DOUBLONS_ACTIONS, CONTRAT_ACTIONS, RAPPEL_ACTIONS, SUIVI_ACTIONS, EMAIL_ACTIONS, MOTO_ACTIONS, COMPTE_ACTIONS, IMPORT_ELEVES_ACTIONS, IMPORT_AGENDA_ACTIONS, RECAP_ACTIONS, ABSENCE_ACTIONS, SAUVEGARDE_ACTIONS, REPRISE_ACTIONS, ENTRETIEN_ACTIONS, FELICITATIONS_ACTIONS, PREINSC_ACTIONS, DOSSIER_ACTIONS, CRENEAU_ACTIONS, FERIES_ACTIONS, ANNONCE_ACTIONS, BILAN_ACTIONS, POSTIT_ACTIONS, ENDORMIS_ACTIONS, TRAME_ACTIONS, RECU_ACTIONS, GRILLE_ACTIONS);

/* ---------------------------------------------------------------------
   Synchronisation en ligne
   --------------------------------------------------------------------- */
let renderTimer = null;
function renderPlusTard() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    const a = document.activeElement;
    if (a && $('#view').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return renderPlusTard();
    if (typeof motosOccupe === 'function' && motosOccupe()) return renderPlusTard(); // une moto est en train de rouler
    render();
  }, 250);
}
// Demande de la direction (une seule fois) : Compiègne en bleu, d'un autre bleu que Familys
function couleurCompiegne() {
  if (estMoniteur() || !DB.agences) return;
  const a = DB.agences.find((x) => /compi[eè]gne/i.test(x.nom || ''));
  if (!a || a.couleurAuto === 'bleu-1') return;
  const fam = DB.agences.find((x) => /famil/i.test(x.nom || ''));
  const rgb = (h) => { const m = String(h || '').match(/^#?([0-9a-f]{6})$/i); const v = m ? parseInt(m[1], 16) : 0; return [v >> 16, (v >> 8) & 255, v & 255]; };
  const dist = (x, y) => { const p = rgb(x), q = rgb(y); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  const bleus = ['#1e3a8a', '#0ea5e9', '#4f46e5', '#06b6d4'];
  const autres = DB.agences.filter((x) => x !== a).map((x) => x.couleur);
  a.couleur = bleus.sort((x, y) => Math.min(...autres.map((c) => dist(y, c)), 999) - Math.min(...autres.map((c) => dist(x, c)), 999))[0];
  a.couleurAuto = 'bleu-1';
  save();
}
Cloud.onChange = (db) => {
  if (Cloud.deconnexion) return;
  DB = migrate(db);
  setTimeout(couleurCompiegne, 500);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(DB)); } catch (e) { /* plein */ }
  renderPlusTard();
  setTimeout(appliquerSignaturesDistance, 0); // contrats signés à distance en attente
  setTimeout(sauvegardeAuto, 4000); // sauvegarde de la semaine
  if (window.PREPA_A_ENREGISTRER) { window.PREPA_A_ENREGISTRER = false; setTimeout(save, 1500); } // prépas remises : enregistrées en ligne
};
Cloud.onState = () => render();

/* ---------------------------------------------------------------------
   Démarrage
   --------------------------------------------------------------------- */
Cloud.start();
initRecherche();
render();
if (!Cloud.enabled) setTimeout(sauvegardeAuto, 4000);
if (!Cloud.enabled) setTimeout(couleurCompiegne, 500);
if (!Cloud.enabled) save(); // enregistre aussi les données converties depuis une ancienne version
// Mise à jour forcée : si la version en ligne est plus récente que celle gardée sur l'appareil, on vide et on recharge (une fois)
async function verifierMiseAJour() {
  try {
    if (!('caches' in window) || !location.protocol.startsWith('http')) return;
    const ici = (await caches.keys()).filter((k) => k.startsWith('moto-planning-')); // avant le fetch (qui peut remplir le cache)
    const t = await (await fetch('sw.js?verif=' + Date.now(), { cache: 'no-store' })).text();
    const enLigne = (t.match(/moto-planning-v\d+/) || [])[0];
    if (!enLigne || !ici.length || ici.includes(enLigne)) return;
    if (sessionStorage.getItem('maj-forcee') === enLigne) return; // déjà essayé dans cet onglet
    sessionStorage.setItem('maj-forcee', enLigne);
    const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
    await Promise.all(regs.map((r) => r.unregister()));
    await Promise.all(ici.map((k) => caches.delete(k)));
    location.reload();
  } catch (e) { /* hors ligne : on garde la version actuelle */ }
}
setTimeout(verifierMiseAJour, 1500);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verifierMiseAJour(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then((r) => r.update())
    .catch(() => {});
  // Nouvelle version installée → on recharge une fois pour l'afficher
  // (pas lors de la toute première visite : seulement quand une version remplace une autre)
  const avaitUneVersion = !!navigator.serviceWorker.controller;
  let rechargee = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!avaitUneVersion || rechargee) return;
    const a = document.activeElement;
    if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return; // ne coupe pas une saisie en cours
    rechargee = true; location.reload();
  });
}

// Planning ouvert : toutes les 5 minutes on redessine (ligne de l'heure, leçons terminées grisées)
setInterval(() => {
  if (document.hidden || UI.view !== 'planning' || document.querySelector('.modal') || GLISSE.actif || TRACE.actif || TRACE.selection) return;
  const y = window.scrollY, ag = document.querySelector('#agenda'), x = ag ? ag.scrollLeft : 0;
  render(); window.scrollTo(0, y); const ag2 = document.querySelector('#agenda'); if (ag2) ag2.scrollLeft = x;
}, 5 * 60 * 1000);
