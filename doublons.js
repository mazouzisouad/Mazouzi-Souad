/* =====================================================================
   DOUBLONS D'ÉLÈVES — le même élève enregistré plusieurs fois
   (import AGX + import Google Agenda, saisie à la main…).
   On repère les fiches au même nom (prénom et nom dans n'importe quel ordre,
   sans tenir compte des accents ni des majuscules), puis on les FUSIONNE :
   leçons, paiements, factures, contrats et suivi passent sur la fiche gardée,
   les infos manquantes (téléphone, e-mail, NEPH…) y sont recopiées,
   et les fiches en trop sont supprimées. Rien n'est perdu.
   ===================================================================== */
'use strict';

const cleDoublon = (e) => String(`${e.nom || ''} ${e.prenom || ''}`)
  .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');

// Ce qui est rattaché à un élève (pour choisir la fiche à garder et l'afficher)
function poidsEleve(id) {
  const lecons = eleveSeances(id).length;
  const paiements = DB.paiements.filter((p) => p.eleveId === id).length;
  const factures = DB.factures.filter((f) => f.eleveId === id).length;
  const contrats = (DB.contrats || []).filter((c) => c.eleveId === id).length;
  return { lecons, paiements, factures, contrats, total: lecons + paiements * 3 + factures * 3 + contrats * 3 };
}
const champsRemplis = (e) => Object.values(e).filter((v) => v !== '' && v != null).length;

// Mots du nom (sans accents) ; « Mohamed Ali B. » → mohamed, ali, b
const motsNom = (e) => String(`${e.nom || ''} ${e.prenom || ''}`).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
const telCourt = (e) => String(e.tel || '').replace(/\D/g, '').slice(-9);
// « petit » est-il une forme courte de « grand » ? (tous ses mots y sont, une initiale compte pour le mot qui commence par elle)
function nomInclus(petit, grand) {
  if (petit.filter((m) => m.length > 1).length < 2) return false;
  return petit.every((m) => grand.includes(m) || (m.length === 1 && grand.some((g) => g[0] === m)));
}
function memePersonne(a, b) {
  const ma = motsNom(a), mb = motsNom(b);
  if (cleDoublon(a) === cleDoublon(b)) return true;
  if (ma.length <= mb.length ? nomInclus(ma, mb) : nomInclus(mb, ma)) return true;
  const ta = telCourt(a);
  return ta.length === 9 && ta === telCourt(b) && ma.some((m) => m.length > 1 && mb.includes(m));
}
const cleGroupe = (g) => g.map((e) => e.id).sort().join('|');

// Rapide même avec beaucoup d'élèves : on ne compare que les élèves qui ont au moins un mot du nom en commun
function groupesDoublons() {
  const liste = DB.eleves.map((e) => ({ e, mots: motsNom(e), tel: telCourt(e) })).filter((x) => x.mots.length);
  for (const x of liste) x.cle = [...x.mots].sort().join(' ');
  const parent = liste.map((_, i) => i);
  const racine = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const parMot = new Map();
  liste.forEach((x, i) => { for (const m of new Set(x.mots)) if (m.length > 1) { if (!parMot.has(m)) parMot.set(m, []); parMot.get(m).push(i); } });
  const vus = new Set();
  const meme = (a, b) => (a.e.passerelleDe === b.e.id || b.e.passerelleDe === a.e.id) ? false // A2 puis passerelle : pas un doublon
    : a.cle === b.cle
    || (a.mots.length <= b.mots.length ? nomInclus(a.mots, b.mots) : nomInclus(b.mots, a.mots))
    || (a.tel.length === 9 && a.tel === b.tel);
  for (const idx of parMot.values()) {
    if (idx.length < 2) continue;
    for (let u = 0; u < idx.length; u++) for (let v = u + 1; v < idx.length; v++) {
      const i = idx[u], k = idx[v], cle = i < k ? i * 100000 + k : k * 100000 + i;
      if (vus.has(cle)) continue; vus.add(cle);
      if (racine(i) !== racine(k) && meme(liste[i], liste[k])) parent[racine(k)] = racine(i);
    }
  }
  const groupes = new Map();
  liste.forEach((x, i) => { const r = racine(i); if (!groupes.has(r)) groupes.set(r, []); groupes.get(r).push(x.e); });
  const multiples = [...groupes.values()].filter((g) => g.length > 1);
  if (!multiples.length) return [];
  // fiche proposée : la plus complète (infos AGX : NEPH, adresse…) et la plus utilisée (leçons, paiements)
  const score = (e) => poidsEleve(e.id).total + champsRemplis(e);
  return multiples.map((g) => {
    const sc = new Map(g.map((e) => [e.id, score(e)]));
    g.sort((a, b) => (sc.get(b.id) - sc.get(a.id)) || String(a.inscription || '').localeCompare(String(b.inscription || '')));
    g.aVerifier = new Set(g.map(cleDoublon)).size > 1; // noms pas tout à fait identiques
    return g;
  }).sort((a, b) => triNom(a[0], b[0]));
}
// Nombre de doublons pour le bouton (le calcul complet n'est fait qu'à l'ouverture de la fenêtre)
let MEMO_DOUBLONS = null;
function nbDoublons() {
  const sig = DB.eleves.length + '|' + DB.eleves.reduce((t, e) => t + (e.nom || '').length * 7 + (e.prenom || '').length + (e.tel || '').length, 0);
  if (MEMO_DOUBLONS && MEMO_DOUBLONS.db === DB && MEMO_DOUBLONS.sig === sig) return MEMO_DOUBLONS.n;
  const n = groupesDoublons().reduce((t, g) => t + g.length - 1, 0);
  MEMO_DOUBLONS = { db: DB, sig, n };
  return n;
}
// Deux numéros de téléphone différents : peut-être deux personnes qui ont le même nom (homonymes)
const telsDifferents = (g) => new Set(g.map(telCourt).filter(Boolean)).size > 1;
const sur = (g) => !g.aVerifier && !telsDifferents(g); // compris dans « Tout fusionner »

// Fusionne les fiches « autres » dans « garde »
function fusionnerEleves(gardeId, autresIds) {
  const garde = byId('eleves', gardeId); if (!garde) return;
  const autres = new Set(autresIds.filter((id) => id !== gardeId));
  if (!autres.size) return;
  for (const id of autres) {
    const e = byId('eleves', id); if (!e) continue;
    for (const [k, v] of Object.entries(e)) { // on recopie ce qui manque sur la fiche gardée
      if (k === 'id' || v === '' || v == null) continue;
      if (garde[k] === '' || garde[k] == null) garde[k] = v;
      else if (k === 'notes' && v && !String(garde.notes).includes(v)) garde.notes = `${garde.notes}\n${v}`;
    }
    if (e.statut === 'en_cours') garde.statut = 'en_cours';
  }
  for (const s of DB.seances) {
    if (!s.eleves.some((p) => autres.has(p.eleveId))) continue;
    const vus = new Set(); const liste = [];
    for (const p of s.eleves) {
      const q = autres.has(p.eleveId) ? { ...p, eleveId: gardeId } : p;
      if (vus.has(q.eleveId)) continue; // déjà dans cette leçon sous l'autre fiche
      vus.add(q.eleveId); liste.push(q);
    }
    s.eleves = liste;
  }
  for (const nom of ['paiements', 'factures', 'contrats', 'suivi']) for (const x of (DB[nom] || [])) if (autres.has(x.eleveId)) x.eleveId = gardeId;
  DB.eleves = DB.eleves.filter((e) => !autres.has(e.id));
  if (autres.has(UI.eleveSel)) { UI.eleveSel = gardeId; if (typeof memoEleveSel === 'function') memoEleveSel(); }
  if (autres.has(UI.eleveOuvert)) UI.eleveOuvert = gardeId;
}

const CHOIX_DOUBLON = {}; // clé du groupe → id de la fiche à garder
function contenuDoublons() {
  const groupes = groupesDoublons();
  if (!groupes.length) return '<div class="card empty">✅ Aucun doublon trouvé : aucun élève n\'a deux fiches au même nom (ni nom raccourci, ni même téléphone).</div>';
  return `<p class="small" style="margin-top:0"><strong>${groupes.length}</strong> élève${groupes.length > 1 ? 's' : ''} en double. Pour chacun, cochez la fiche à <strong>garder</strong> (proposée : celle qui a le plus de leçons et de paiements), puis <strong>Fusionner</strong> : tout ce qui est sur les autres fiches passe sur celle-ci.</p>
    <div class="row" style="margin-bottom:10px">${groupes.some(sur) ? `<button class="btn primary" data-action="fusionnerTout">🧹 Tout fusionner (${groupes.filter(sur).length} sûrs)</button>` : ''}</div>
    ${groupes.map((g) => {
      const k = cleGroupe(g);
      const choix = g.some((e) => e.id === CHOIX_DOUBLON[k]) ? CHOIX_DOUBLON[k] : g[0].id;
      return `<div class="card doublon">
        <div class="row" style="justify-content:space-between;margin-bottom:6px"><strong>${esc(eleveNom(g[0]))}</strong> <span class="muted small">${g.length} fiches</span></div>
        ${telsDifferents(g) ? '<div class="alert warn small" style="margin-bottom:6px">⚠️ Téléphones différents : vérifiez que c\'est bien la même personne (pas un homonyme). Non compris dans « Tout fusionner ».</div>'
          : g.aVerifier ? '<div class="alert warn small" style="margin-bottom:6px">🔎 Noms proches mais pas identiques (nom raccourci, 2e prénom…) : vérifiez avant de fusionner. Non compris dans « Tout fusionner ».</div>' : ''}
        ${g.map((e) => { const w = poidsEleve(e.id); const a = agenceDe(e);
          return `<label class="doublon-ligne ${e.id === choix ? 'garde' : ''}"><input type="radio" name="dbl-${esc(k)}" style="width:auto" data-on-change="choixDoublon" data-k="${esc(k)}" data-id="${e.id}" ${e.id === choix ? 'checked' : ''}>
            <span><b>${esc(eleveNom(e))}</b> ${agenceBadge(a)} ${e.statut !== 'en_cours' ? `<span class="badge">${esc(STATUTS_ELEVE[e.statut] || e.statut)}</span>` : ''}<br>
            <span class="small muted">${esc(e.tel || 'sans téléphone')}${e.email ? ' · ' + esc(e.email) : ''}${e.inscription ? ' · inscrit le ' + fmtDate(e.inscription) : ''} · ${w.lecons} leçon${w.lecons > 1 ? 's' : ''} · ${w.paiements} paiement${w.paiements > 1 ? 's' : ''}${w.factures ? ` · ${w.factures} facture${w.factures > 1 ? 's' : ''}` : ''}${w.contrats ? ` · ${w.contrats} contrat${w.contrats > 1 ? 's' : ''}` : ''}</span></span>
            ${e.id === choix ? '<span class="badge ok">gardée</span>' : ''}</label>`; }).join('')}
        <div class="row" style="margin-top:6px"><button class="btn small primary" data-action="fusionnerGroupe" data-k="${esc(k)}">Fusionner</button></div>
      </div>`;
    }).join('')}`;
}

function openDoublons() {
  openModal({
    title: '🧹 Élèves en double',
    wide: true,
    body: `<div id="dbl-contenu">${contenuDoublons()}</div>`,
    foot: '<button class="btn primary" data-action="doublonsFin">Terminé</button>',
  });
}
const rafraichirDoublons = () => { const c = $('#dbl-contenu'); if (c) c.innerHTML = contenuDoublons(); };

function fusionnerGroupeCle(k) {
  const g = groupesDoublons().find((x) => cleGroupe(x) === k); if (!g) return 0;
  const garde = g.some((e) => e.id === CHOIX_DOUBLON[k]) ? CHOIX_DOUBLON[k] : g[0].id;
  fusionnerEleves(garde, g.map((e) => e.id));
  delete CHOIX_DOUBLON[k];
  return g.length - 1;
}

const DOUBLONS_ACTIONS = {
  openDoublons() { openDoublons(); },
  choixDoublon(d) { CHOIX_DOUBLON[d.k] = d.id; rafraichirDoublons(); },
  fusionnerGroupe(d) {
    const n = fusionnerGroupeCle(d.k);
    if (!n) return;
    save(); rafraichirDoublons(); toast(`✅ Fiches fusionnées (${n} doublon${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''})`);
  },
  fusionnerTout() {
    const groupes = groupesDoublons().filter(sur);
    if (!groupes.length) return toast('Il ne reste que des cas à vérifier : fusionnez-les un par un.', true);
    if (!confirm(`Fusionner les ${groupes.length} élèves en double ? Leurs leçons, paiements, factures et contrats sont regroupés sur la fiche gardée, puis les fiches en trop sont supprimées.`)) return;
    let n = 0;
    for (const g of groupes) n += fusionnerGroupeCle(cleGroupe(g));
    save(); rafraichirDoublons(); toast(`✅ ${n} doublon${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}, tout est regroupé`);
  },
  doublonsFin() { closeModal(); render(); },
};
