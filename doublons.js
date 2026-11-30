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
  const lecons = DB.seances.filter((s) => s.eleves.some((p) => p.eleveId === id)).length;
  const paiements = DB.paiements.filter((p) => p.eleveId === id).length;
  const factures = DB.factures.filter((f) => f.eleveId === id).length;
  const contrats = (DB.contrats || []).filter((c) => c.eleveId === id).length;
  return { lecons, paiements, factures, contrats, total: lecons + paiements * 3 + factures * 3 + contrats * 3 };
}
const champsRemplis = (e) => Object.values(e).filter((v) => v !== '' && v != null).length;

function groupesDoublons() {
  const parCle = new Map();
  for (const e of DB.eleves) {
    const k = cleDoublon(e); if (!k) continue;
    if (!parCle.has(k)) parCle.set(k, []);
    parCle.get(k).push(e);
  }
  // fiche proposée : la plus complète (infos AGX : NEPH, adresse…) et la plus utilisée (leçons, paiements)
  const score = (e) => poidsEleve(e.id).total + champsRemplis(e);
  return [...parCle.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) =>
    (score(b) - score(a)) || String(a.inscription || '').localeCompare(String(b.inscription || ''))))
    .sort((a, b) => triNom(a[0], b[0]));
}
// Deux numéros de téléphone différents : peut-être deux personnes qui ont le même nom (homonymes)
const telsDifferents = (g) => new Set(g.map((e) => String(e.tel || '').replace(/\D/g, '').slice(-9)).filter(Boolean)).size > 1;
const nbDoublons = () => groupesDoublons().reduce((n, g) => n + g.length - 1, 0);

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
  if (!groupes.length) return '<div class="card empty">✅ Aucun doublon : chaque élève n\'a qu\'une fiche.</div>';
  return `<p class="small" style="margin-top:0"><strong>${groupes.length}</strong> élève${groupes.length > 1 ? 's' : ''} en double. Pour chacun, cochez la fiche à <strong>garder</strong> (proposée : celle qui a le plus de leçons et de paiements), puis <strong>Fusionner</strong> : tout ce qui est sur les autres fiches passe sur celle-ci.</p>
    <div class="row" style="margin-bottom:10px"><button class="btn primary" data-action="fusionnerTout">🧹 Tout fusionner (${groupes.filter((g) => !telsDifferents(g)).length})</button></div>
    ${groupes.map((g) => {
      const k = cleDoublon(g[0]);
      const choix = g.some((e) => e.id === CHOIX_DOUBLON[k]) ? CHOIX_DOUBLON[k] : g[0].id;
      return `<div class="card doublon">
        <div class="row" style="justify-content:space-between;margin-bottom:6px"><strong>${esc(eleveNom(g[0]))}</strong> <span class="muted small">${g.length} fiches</span></div>
        ${telsDifferents(g) ? '<div class="alert warn small" style="margin-bottom:6px">⚠️ Téléphones différents : vérifiez que c\'est bien la même personne (pas un homonyme). Non compris dans « Tout fusionner ».</div>' : ''}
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
  const g = groupesDoublons().find((x) => cleDoublon(x[0]) === k); if (!g) return 0;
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
    const groupes = groupesDoublons().filter((g) => !telsDifferents(g));
    if (!groupes.length) return toast('Il ne reste que des cas à vérifier (téléphones différents) : fusionnez-les un par un.', true);
    if (!confirm(`Fusionner les ${groupes.length} élèves en double ? Leurs leçons, paiements, factures et contrats sont regroupés sur la fiche gardée, puis les fiches en trop sont supprimées.`)) return;
    let n = 0;
    for (const g of groupes) n += fusionnerGroupeCle(cleDoublon(g[0]));
    save(); rafraichirDoublons(); toast(`✅ ${n} doublon${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}, tout est regroupé`);
  },
  doublonsFin() { closeModal(); render(); },
};
