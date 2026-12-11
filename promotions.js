/* =====================================================================
   PROMOTIONS
   Une promo = une remise (en % ou en €) sur les forfaits, pour une ou
   plusieurs auto-écoles (ou toutes), entre deux dates.
   Elle s'applique quand on choisit le forfait d'un élève (fiche, ajout
   d'heures, nouvel élève). Le prix est alors figé sur l'élève : arrêter la
   promo ne change pas ce que les élèves déjà inscrits ont payé.
   ===================================================================== */
'use strict';

const promotions = () => DB.settings.promotions || (DB.settings.promotions = []);

function promoValable(pr, prestationId, agenceId, date = todayISO()) {
  if (!pr || pr.actif === false) return false;
  if (pr.du && date < pr.du) return false;
  if (pr.au && date > pr.au) return false;
  if ((pr.agences || []).length && !pr.agences.includes(agenceId)) return false;
  if ((pr.prestations || []).length && !pr.prestations.includes(prestationId)) return false;
  return true;
}
const remiseDe = (pr, prix) => round2(Math.min(prix, pr.type === 'eur' ? Number(pr.valeur) || 0 : prix * (Number(pr.valeur) || 0) / 100));
const libRemise = (pr) => (pr.type === 'eur' ? `-${eur(Number(pr.valeur) || 0)}` : `-${Number(pr.valeur) || 0} %`);

// Le prix d'un forfait pour un élève de cette auto-école, avec la meilleure promo du moment
function prixAvecPromo(p, agenceId, date) {
  const avant = prixPour(p, agenceId);
  let best = null, remise = 0;
  for (const pr of promotions()) {
    if (!promoValable(pr, p.id, agenceId, date)) continue;
    const r = remiseDe(pr, avant);
    if (r > remise) { remise = r; best = pr; }
  }
  return { prix: round2(avant - remise), avant, promo: best };
}
// Texte d'une option de liste : « Forfait A2 20h — 621,00 € 🏷️ Noël (-10 %, au lieu de 690,00 €) »
function libPrixPromo(p, agenceId) {
  const x = prixAvecPromo(p, agenceId);
  return x.promo ? `${eur(x.prix)} 🏷️ ${x.promo.nom} (${libRemise(x.promo)}, au lieu de ${eur(x.avant)})` : eur(x.avant);
}
const promoInfo = (x) => (x && x.promo ? { nom: x.promo.nom, avant: x.avant, id: x.promo.id } : undefined);

const forfaitsPromo = () => DB.prestations.filter((p) => heuresDuForfait(p) > 0 || /forfait|formation|passerelle|pack/i.test(p.libelle));

function viewParamPromos() {
  const auj = todayISO();
  const etat = (pr) => (pr.actif === false ? ['off', 'arrêtée'] : pr.au && pr.au < auj ? ['off', 'terminée'] : pr.du && pr.du > auj ? ['bientot', 'à venir'] : ['on', 'en cours']);
  const pour = (ids, liste, tous) => ((ids || []).length ? ids.map((id) => liste.find((x) => x.id === id)).filter(Boolean).map((x) => esc(x.nom || x.libelle)).join(', ') : tous);
  return `<div class="card">
    <h2>🏷️ Promotions</h2>
    <p class="muted small" style="margin-top:-4px">Une remise sur les forfaits, pour une auto-école (ou toutes), pendant une période. Elle s'applique toute seule quand vous choisissez le forfait d'un élève.</p>
    ${promotions().length ? `<div class="promos">${promotions().map((pr) => { const [c, l] = etat(pr); return `
      <button class="promo ${c}" data-action="editPromo" data-id="${pr.id}">
        <span class="promo-val">${esc(libRemise(pr))}</span>
        <span class="promo-txt"><b>${esc(pr.nom)}</b><small>${pour(pr.agences, DB.agences, 'Toutes les auto-écoles')} · ${pour(pr.prestations, DB.prestations, 'tous les forfaits')}</small>
          <small>${pr.du ? 'du ' + fmtDate(pr.du) : ''}${pr.au ? ' au ' + fmtDate(pr.au) : pr.du ? '' : 'sans date de fin'}</small></span>
        <span class="badge promo-etat ${c}">${l}</span></button>`; }).join('')}</div>` : '<div class="muted small" style="margin-bottom:8px">Aucune promotion pour l\'instant.</div>'}
    <button class="btn" data-action="editPromo">+ Nouvelle promotion</button>
  </div>`;
}

function openPromo(id) {
  const pr = id ? promotions().find((x) => x.id === id) : null;
  const p = pr || { nom: '', type: 'pct', valeur: '', du: todayISO(), au: '', agences: [], prestations: [], actif: true };
  const coche = (name, val, on, lib) => `<label class="promo-coche"><input type="checkbox" name="${name}" value="${val}" ${on ? 'checked' : ''}> ${lib}</label>`;
  openModal({
    title: pr ? '🏷️ Modifier la promotion' : '🏷️ Nouvelle promotion',
    body: `<form id="promo-form" class="form-grid" onsubmit="return false">
      <label class="field full"><span>Nom</span><input name="nom" required value="${esc(p.nom)}" placeholder="ex : Promo de Noël"></label>
      <label class="field"><span>Remise</span><input name="valeur" type="number" step="0.01" min="0" required value="${esc(p.valeur)}" placeholder="ex : 10"></label>
      <label class="field"><span>En</span><select name="type"><option value="pct" ${p.type !== 'eur' ? 'selected' : ''}>% du prix</option><option value="eur" ${p.type === 'eur' ? 'selected' : ''}>€ de moins</option></select></label>
      <label class="field"><span>Du</span><input name="du" type="date" value="${esc(p.du || '')}"></label>
      <label class="field"><span>Au (vide = sans fin)</span><input name="au" type="date" value="${esc(p.au || '')}"></label>
      <div class="field full"><span>Auto-écoles <small class="muted">(rien de coché = toutes)</small></span>
        <div class="promo-coches">${DB.agences.map((a) => coche('ag', a.id, (p.agences || []).includes(a.id), `<span class="dot" style="background:${esc(a.couleur || '#94a3b8')}"></span>${esc(a.nom)}`)).join('')}</div></div>
      <div class="field full"><span>Forfaits <small class="muted">(rien de coché = tous)</small></span>
        <div class="promo-coches">${forfaitsPromo().map((f) => coche('pf', f.id, (p.prestations || []).includes(f.id), esc(f.libelle))).join('') || '<span class="muted small">Aucun forfait dans les prestations.</span>'}</div></div>
      ${pr ? `<label class="promo-coche full"><input type="checkbox" name="actif" ${p.actif !== false ? 'checked' : ''}> Promotion active</label>` : ''}
    </form>
    <p class="muted small">Les élèves déjà inscrits gardent leur prix : la promo ne s'applique qu'aux forfaits choisis pendant la période.</p>`,
    foot: `${pr ? `<div class="left"><button class="btn danger" data-action="supprimerPromo" data-id="${pr.id}">Supprimer</button></div>` : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" data-action="enregistrerPromo" data-id="${pr ? pr.id : ''}">Enregistrer</button>`,
  });
}

const PROMO_ACTIONS = {
  editPromo(d) { openPromo(d.id); },
  enregistrerPromo(d) {
    const form = $('#promo-form'); if (!form.reportValidity()) return;
    const v = (n) => form.elements[n] ? form.elements[n].value : '';
    const coches = (n) => $$(`#promo-form input[name=${n}]:checked`).map((x) => x.value);
    const data = { nom: v('nom').trim(), type: v('type'), valeur: Number(v('valeur')) || 0, du: v('du'), au: v('au'), agences: coches('ag'), prestations: coches('pf') };
    if (data.type === 'pct' && data.valeur > 100) return toast('Une remise en % ne peut pas dépasser 100', true);
    if (data.du && data.au && data.au < data.du) return toast('La date de fin est avant la date de début', true);
    const pr = d.id ? promotions().find((x) => x.id === d.id) : null;
    if (pr) Object.assign(pr, data, { actif: !!(form.elements.actif && form.elements.actif.checked) });
    else promotions().push({ id: uid(), actif: true, ...data });
    save(); closeModal(); render(); toast(`🏷️ Promotion « ${data.nom} » enregistrée`);
  },
  supprimerPromo(d) {
    if (!confirm('Supprimer cette promotion ? Les élèves qui en ont profité gardent leur prix.')) return;
    DB.settings.promotions = promotions().filter((x) => x.id !== d.id); save(); closeModal(); render();
  },
};
