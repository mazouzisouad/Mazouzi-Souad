/* =====================================================================
   REPRISE DES PAIEMENTS — ce que les élèves ont déjà payé avant Go Moto (AGX…)
   Une seule page par auto-école : un appui sur « ✅ Tout payé » pour un élève
   à jour, ou le montant déjà réglé puis Entrée (on passe tout seul au suivant).
   Chaque élève a au plus UN paiement « Reprise AGX » : le retaper le remplace.
   ===================================================================== */
'use strict';

const REPRISE = { agence: '', enCours: true, date: '' };
const repriseDe = (eid) => DB.paiements.find((p) => p.eleveId === eid && p.reprise);

// Ce que l'élève doit selon l'appli, sans compter la reprise déjà saisie
function dutSansReprise(eid) {
  const c = compteEleve(eid);
  const r = repriseDe(eid);
  return round2(Math.max(0, c.total - (c.paye - (r ? Number(r.montant) || 0 : 0))));
}

function enregistrerReprise(eid, montant) {
  const r = repriseDe(eid);
  montant = round2(Number(montant) || 0);
  if (montant <= 0) { if (r) DB.paiements = DB.paiements.filter((p) => p !== r); }
  else if (r) Object.assign(r, { montant, date: REPRISE.date || r.date });
  else DB.paiements.push({ id: uid(), eleveId: eid, montant, date: REPRISE.date || todayISO(), mode: 'Autre', reference: 'Reprise AGX', reprise: true });
  save();
}

function ligneReprise(e) {
  const c = compteEleve(e.id);
  const r = repriseDe(e.id);
  const f = c.forfait;
  const du = dutSansReprise(e.id);
  return `<tr data-eid="${e.id}" class="${r ? 'reprise-ok' : ''}">
    <td><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</td>
    <td class="small">${f ? `📦 ${esc(f.libelle || 'Forfait')} · ${eur(f.prix)}` : '<span class="muted">sans forfait</span>'}</td>
    <td class="num small">${fmtH(c.heuresFaites)}${c.heuresPrevues ? ` <span class="muted">+ ${fmtH(c.heuresPrevues)}</span>` : ''}</td>
    <td class="num"><strong>${eur(du)}</strong></td>
    <td class="num"><input type="number" step="0.01" min="0" inputmode="decimal" class="rp-montant" value="${r ? r.montant : ''}" placeholder="déjà payé" aria-label="Déjà payé par ${esc(eleveNom(e))}"></td>
    <td><button class="btn small ${r && Math.abs(r.montant - du) < 0.01 ? 'primary' : ''}" data-rp="tout" ${du > 0 ? '' : 'disabled'} title="L'élève a déjà tout payé : ${eur(du)}">✅ Tout payé</button></td>
    <td class="small rp-etat">${r ? `✔ ${eur(r.montant)}${Math.abs(r.montant - du) < 0.01 ? ' · à jour' : r.montant > du ? ` · avance ${eur(r.montant - du)}` : ` · reste ${eur(du - r.montant)}`}` : ''}</td>
  </tr>`;
}

function contenuReprise() {
  const liste = DB.eleves.filter((e) => (!REPRISE.agence || e.agenceId === REPRISE.agence) && (!REPRISE.enCours || e.statut === 'en_cours')).sort(triNom);
  const faits = liste.filter((e) => repriseDe(e.id)).length;
  return `<p class="small muted" style="margin:0 0 8px">${liste.length} élève${liste.length > 1 ? 's' : ''} · <strong id="rp-faits">${faits}</strong> déjà fait${faits > 1 ? 's' : ''}. « Doit à ce jour » : le prix du forfait, ou les leçons déjà faites s'il n'a pas de forfait, + les frais (évaluation, examens…).</p>
    <div class="table-wrap reprise-table"><table>
      <thead><tr><th>Élève</th><th>Forfait</th><th class="num">Heures</th><th class="num" title="Forfait, ou leçons déjà faites, + frais">Doit à ce jour</th><th class="num">Déjà payé (€)</th><th></th><th></th></tr></thead>
      <tbody>${liste.map(ligneReprise).join('') || '<tr><td colspan="7" class="muted">Aucun élève.</td></tr>'}</tbody></table></div>`;
}

function openReprise() {
  REPRISE.date = REPRISE.date || todayISO();
  openModal({
    title: '🧾 Reprise des paiements (avant Go Moto)',
    wide: true,
    body: `
      <p class="small" style="margin-top:0">Pour chaque élève : <strong>✅ Tout payé</strong> s'il est à jour, sinon tapez ce qu'il a <strong>déjà payé</strong> (total, dans AGX) puis <strong>Entrée</strong>. Retaper un montant remplace le précédent ; mettre 0 l'efface.</p>
      <div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <label class="field" style="margin:0"><span>Auto-école</span><select id="rp-ag"><option value="">Toutes</option>${DB.agences.map((a) => `<option value="${a.id}" ${REPRISE.agence === a.id ? 'selected' : ''}>${esc(a.nom)}</option>`).join('')}</select></label>
        <label class="field" style="margin:0"><span>Date des paiements repris</span><input type="date" id="rp-date" value="${REPRISE.date}"></label>
        <label class="row" style="gap:6px;align-self:flex-end"><input type="checkbox" id="rp-encours" style="width:auto" ${REPRISE.enCours ? 'checked' : ''}> Seulement les élèves en cours</label>
      </div>
      <div id="rp-contenu">${contenuReprise()}</div>`,
    foot: '<button class="btn primary" data-action="repriseFin">Terminé</button>',
    onMount: (m) => {
      const recharger = () => { $('#rp-contenu').innerHTML = contenuReprise(); };
      $('#rp-ag', m).addEventListener('change', (ev) => { REPRISE.agence = ev.target.value; recharger(); });
      $('#rp-encours', m).addEventListener('change', (ev) => { REPRISE.enCours = ev.target.checked; recharger(); });
      $('#rp-date', m).addEventListener('change', (ev) => { REPRISE.date = ev.target.value || todayISO(); });
      const majLigne = (tr, focusSuivant) => {
        const eid = tr.dataset.eid;
        const neuf = document.createElement('tbody'); neuf.innerHTML = ligneReprise(byId('eleves', eid));
        const nv = neuf.firstElementChild; tr.replaceWith(nv);
        nv.classList.add('rp-flash');
        if (focusSuivant) nv.nextElementSibling?.querySelector('.rp-montant')?.focus();
        const nb = $('#rp-faits'); if (nb) nb.textContent = $$('#rp-contenu tbody tr.reprise-ok').length;
        etiqueterTableaux(m);
      };
      m.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-rp=tout]'); if (!b) return;
        const tr = b.closest('tr'); enregistrerReprise(tr.dataset.eid, dutSansReprise(tr.dataset.eid)); majLigne(tr, false);
      });
      m.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' || !ev.target.classList.contains('rp-montant')) return;
        ev.preventDefault();
        const tr = ev.target.closest('tr'); enregistrerReprise(tr.dataset.eid, ev.target.value); majLigne(tr, true);
      });
      m.addEventListener('change', (ev) => {
        if (!ev.target.classList.contains('rp-montant')) return;
        const tr = ev.target.closest('tr'); if (!tr.isConnected) return;
        const r = repriseDe(tr.dataset.eid);
        if (Number(ev.target.value || 0) !== Number(r ? r.montant : 0)) { enregistrerReprise(tr.dataset.eid, ev.target.value); majLigne(tr, false); }
      });
    },
  });
}

const REPRISE_ACTIONS = { openReprise() { openReprise(); }, repriseFin() { closeModal(); render(); } };
