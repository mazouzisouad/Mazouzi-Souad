/* =====================================================================
   ENTRETIEN DES MOTOS — kilométrage et alertes (vidange, pneus, révision…)
   - Le moniteur note les km en fin de journée (bouton 🛣️ sur la moto).
   - La direction note ce qui a été fait (✅ Fait) : l'appli calcule le prochain.
   - Une alerte apparaît quand un entretien approche (500 km / 30 jours) ou est dépassé.
   Données : m.entretiens = [{ id, type, date, km, montant, note }]
             DB.settings.entretien = { vidange: { km, mois, actif }, … } (intervalles)
   ===================================================================== */
'use strict';

const TYPES_ENTRETIEN = {
  vidange: { ico: '🛢️', lib: 'Vidange', km: 6000, mois: 12 },
  pneuAv: { ico: '🛞', lib: 'Pneu avant', km: 10000, mois: 0 },
  pneuAr: { ico: '🛞', lib: 'Pneu arrière', km: 8000, mois: 0 },
  chaine: { ico: '⛓️', lib: 'Kit chaîne', km: 15000, mois: 0 },
  freins: { ico: '🛑', lib: 'Plaquettes', km: 10000, mois: 0 },
  revision: { ico: '🔧', lib: 'Révision', km: 12000, mois: 12 },
};
const ENT_PROCHE_KM = 500, ENT_PROCHE_JOURS = 30;

function reglesEntretien() {
  const r = (DB.settings && DB.settings.entretien) || {};
  const out = {};
  for (const [k, t] of Object.entries(TYPES_ENTRETIEN)) {
    const x = r[k] || {};
    out[k] = { ...t, km: x.km ?? t.km, mois: x.mois ?? t.mois, actif: x.actif !== false };
  }
  return out;
}

const dernierEntretien = (m, type) => (m.entretiens || []).filter((x) => x.type === type)
  .sort((a, b) => (a.date + (a.km || 0)).localeCompare(b.date + (b.km || 0))).pop() || null;

// état d'un entretien pour une moto : ok / bientot / depasse / inconnu
function etatEntretien(m, type) {
  const r = reglesEntretien()[type];
  const der = dernierEntretien(m, type);
  const km = Number(m.km) || 0;
  if (!der) return { etat: 'inconnu', der: null, r, txt: 'jamais noté' };
  let resteKm = null, resteJ = null;
  if (r.km && der.km) resteKm = Number(der.km) + r.km - km;
  if (r.mois && der.date) {
    const d = parseISO(der.date); d.setMonth(d.getMonth() + r.mois);
    resteJ = Math.round((d - parseISO(todayISO())) / 86400000);
  }
  const depasse = (resteKm != null && resteKm < 0) || (resteJ != null && resteJ < 0);
  const bientot = (resteKm != null && resteKm <= ENT_PROCHE_KM) || (resteJ != null && resteJ <= ENT_PROCHE_JOURS);
  const morceaux = [];
  if (resteKm != null) morceaux.push(resteKm < 0 ? `dépassé de ${fmtNombre(-resteKm, 0)} km` : `dans ${fmtNombre(resteKm, 0)} km`);
  if (resteJ != null && (resteKm == null || resteJ <= ENT_PROCHE_JOURS)) morceaux.push(resteJ < 0 ? `en retard de ${-resteJ} j` : `avant le ${fmtDate(toISODate(new Date(Date.now() + resteJ * 86400000)))}`);
  return { etat: depasse ? 'depasse' : bientot ? 'bientot' : 'ok', der, r, resteKm, resteJ, txt: morceaux.join(' · ') || 'à jour' };
}

// entretiens à faire (bientôt ou dépassés) sur toute la flotte
function alertesEntretien() {
  const regles = reglesEntretien(); const out = [];
  for (const m of motosActives()) for (const k of Object.keys(regles)) {
    if (!regles[k].actif) continue;
    const e = etatEntretien(m, k);
    if (e.etat === 'depasse' || e.etat === 'bientot') out.push({ m, k, e });
  }
  return out.sort((a, b) => (a.e.etat === 'depasse' ? 0 : 1) - (b.e.etat === 'depasse' ? 0 : 1));
}

// pastilles sur la carte d'une moto
function blocEntretienMoto(m) {
  const regles = reglesEntretien();
  const ks = Object.keys(regles).filter((k) => regles[k].actif);
  return `<div class="ent-moto">
    <div class="ent-tete"><b>🔧 Entretien</b>${m.km ? `<span class="small muted">${Number(m.km).toLocaleString('fr-FR')} km${m.majLe ? ' · noté ' + ilYa(m.majLe.slice(0, 10)) : ''}</span>` : '<span class="small muted">km pas encore notés</span>'}
      <button class="btn small" data-action="noterKm" data-id="${m.id}">🛣️ Noter les km</button></div>
    <div class="ent-pastilles">${ks.map((k) => { const e = etatEntretien(m, k); return `<button class="ent-p ${e.etat}" ${estMoniteur() ? 'disabled' : `data-action="entretienFait" data-id="${m.id}" data-t="${k}"`} title="${esc(regles[k].lib)} : ${esc(e.txt)}${e.der ? ` (fait le ${fmtDate(e.der.date)}${e.der.km ? ' à ' + fmtNombre(e.der.km, 0) + ' km' : ''})` : ''}">
      <span class="ent-ico">${regles[k].ico}</span><span class="ent-lib">${esc(regles[k].lib)}</span><small>${esc(e.txt)}</small></button>`; }).join('')}</div>
    ${(m.entretiens || []).length ? `<details class="ent-hist"><summary class="small muted">Historique (${m.entretiens.length})</summary>${m.entretiens.slice().sort((a, b) => b.date.localeCompare(a.date)).map((x) => `<div class="ent-h"><span>${fmtDate(x.date)}</span><span>${regles[x.type]?.ico || '🔧'} ${esc(regles[x.type]?.lib || x.type)}</span><span>${x.km ? fmtNombre(x.km, 0) + ' km' : ''}</span><span>${x.montant ? eur(x.montant) : ''}</span>${estMoniteur() ? '' : `<button class="cl-x" data-action="supprEntretien" data-id="${m.id}" data-e="${esc(x.id)}" title="Supprimer">✕</button>`}${x.note ? `<em class="small muted">${esc(x.note)}</em>` : ''}</div>`).join('')}</details>` : ''}
  </div>`;
}

// tableau de la flotte sur la page Motos
function cardEntretien() {
  const motos = motosActives(); if (!motos.length) return '';
  const regles = reglesEntretien(); const ks = Object.keys(regles).filter((k) => regles[k].actif);
  const al = alertesEntretien();
  return `<div class="card ent-card">
    <div class="row between"><h2 style="margin:0">🔧 Entretien ${al.length ? `<span class="count">${al.length}</span>` : '<span class="small" style="color:var(--ok)">✅ tout est à jour</span>'}</h2>
      ${estMoniteur() ? '' : '<button class="btn small ghost" data-action="regleEntretien">⚙️ Intervalles</button>'}</div>
    <div class="table-wrap"><table class="ent-table">
      <thead><tr><th>Moto</th><th class="num">Compteur</th>${ks.map((k) => `<th title="${esc(regles[k].lib)} : tous les ${fmtNombre(regles[k].km, 0)} km${regles[k].mois ? ' ou ' + regles[k].mois + ' mois' : ''}">${regles[k].ico}<br><span class="small">${esc(regles[k].lib)}</span></th>`).join('')}</tr></thead>
      <tbody>${motos.map((m) => `<tr>
        <td><span class="dot" style="background:${esc(m.couleur || '#94a3b8')}"></span><b>${esc(nomMoto(m))}</b></td>
        <td class="num"><button class="btn small ghost" data-action="noterKm" data-id="${m.id}" title="Noter les km">${m.km ? Number(m.km).toLocaleString('fr-FR') : '—'} 🛣️</button></td>
        ${ks.map((k) => { const e = etatEntretien(m, k); return `<td><button class="ent-c ${e.etat}" ${estMoniteur() ? 'disabled' : `data-action="entretienFait" data-id="${m.id}" data-t="${k}"`} title="${esc(e.txt)}">${{ ok: '✅', bientot: '🟠', depasse: '🔴', inconnu: '＋' }[e.etat]}<small>${e.etat === 'inconnu' ? 'noter' : esc(e.resteKm != null ? (e.resteKm < 0 ? '−' : '') + fmtNombre(Math.abs(e.resteKm), 0) + ' km' : e.resteJ != null ? e.resteJ + ' j' : '')}</small></button></td>`; }).join('')}
      </tr>`).join('')}</tbody></table></div>
    <p class="small muted" style="margin:6px 0 0">🛣️ Les moniteurs notent les km en fin de journée · touchez une case pour noter qu'un entretien est fait · ✅ à jour · 🟠 bientôt (moins de ${ENT_PROCHE_KM} km ou ${ENT_PROCHE_JOURS} jours) · 🔴 à faire · ＋ jamais noté (touchez pour noter la dernière fois)</p>
  </div>`;
}

// bandeau sur le planning (direction)
function bandeauEntretien() {
  if (estMoniteur()) return '';
  const al = alertesEntretien(); if (!al.length) return '';
  const dep = al.filter((x) => x.e.etat === 'depasse').length;
  return `<div class="alert ${dep ? 'bad' : 'warn'} row between ent-bandeau" style="margin-bottom:10px"><span>🔧 <b>Entretien moto :</b> ${al.slice(0, 3).map((x) => `${esc(nomMoto(x.m))} ${x.e.r.ico} ${esc(x.e.r.lib.toLowerCase())} (${esc(x.e.txt)})`).join(' · ')}${al.length > 3 ? ` · +${al.length - 3}` : ''}</span><button class="btn small" data-action="voirEntretien">Voir</button></div>`;
}

function openNoterKm(m) {
  openModal({
    title: `🛣️ ${esc(nomMoto(m))} : compteur`,
    body: `<label class="field"><span>Kilométrage affiché sur le compteur</span><input id="km-val" type="number" inputmode="numeric" min="0" value="${esc(m.km || '')}" style="font-size:24px;font-weight:700"></label>
      ${m.km ? `<p class="small muted">Dernier relevé : ${Number(m.km).toLocaleString('fr-FR')} km${m.majPar ? ' par ' + esc(m.majPar) : ''}${m.majLe ? ' · ' + ilYa(m.majLe.slice(0, 10)) : ''}</p>` : ''}`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" data-action="enregistrerKm" data-id="${m.id}">Enregistrer</button>`,
    onMount: () => { const i = $('#km-val'); i.focus(); i.select(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') ACTIONS.enregistrerKm({ id: m.id }); }); },
  });
}

function openEntretienFait(m, type) {
  const r = reglesEntretien()[type]; const e = etatEntretien(m, type);
  openModal({
    title: `${r.ico} ${esc(r.lib)} — ${esc(nomMoto(m))}`,
    body: `<p class="small" style="margin-top:0">${e.der ? `Dernière fois : ${fmtDate(e.der.date)}${e.der.km ? ' à ' + fmtNombre(e.der.km, 0) + ' km' : ''} · ${esc(e.txt)}` : 'Jamais noté pour cette moto.'}</p>
      <form id="ent-form" class="form-grid" onsubmit="return false">
        <label class="field"><span>Fait le</span><input type="date" name="date" value="${todayISO()}"></label>
        <label class="field"><span>Au compteur (km)</span><input type="number" inputmode="numeric" min="0" name="km" value="${esc(m.km || '')}"></label>
        <label class="field"><span>Prix (€, facultatif)</span><input type="number" step="0.01" min="0" name="montant"></label>
        <label class="field"><span>Note (garage…)</span><input name="note"></label>
      </form>
      <p class="small muted">Prochaine : dans ${fmtNombre(r.km, 0)} km${r.mois ? ` ou ${r.mois} mois` : ''}.</p>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" data-action="enregistrerEntretien" data-id="${m.id}" data-t="${type}">✅ C'est fait</button>`,
  });
}

function openRegleEntretien() {
  const regles = reglesEntretien();
  openModal({
    title: '⚙️ Intervalles d\'entretien',
    body: `<p class="small muted" style="margin-top:0">Tous les combien ? Laissez « mois » à 0 si seuls les km comptent. Décochez ce que vous ne suivez pas.</p>
      <table class="ent-regles"><thead><tr><th></th><th>Tous les (km)</th><th>ou (mois)</th></tr></thead><tbody>
      ${Object.entries(regles).map(([k, r]) => `<tr data-k="${k}"><td><label><input type="checkbox" class="er-actif" ${r.actif ? 'checked' : ''} style="width:auto"> ${r.ico} ${esc(r.lib)}</label></td>
        <td><input type="number" min="0" step="500" class="er-km" value="${r.km}"></td><td><input type="number" min="0" class="er-mois" value="${r.mois}"></td></tr>`).join('')}
      </tbody></table>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><button class="btn primary" data-action="enregistrerRegleEntretien">Enregistrer</button>`,
  });
}

const ENTRETIEN_ACTIONS = {
  noterKm(d) { const m = byId('motos', d.id); if (m) openNoterKm(m); },
  enregistrerKm(d) {
    const m = byId('motos', d.id); const v = Number($('#km-val')?.value);
    if (!m || !(v > 0)) return toast('Tapez le kilométrage', true);
    if (m.km && v < Number(m.km) && !confirm(`${v.toLocaleString('fr-FR')} km, c'est moins que le dernier relevé (${Number(m.km).toLocaleString('fr-FR')} km). Enregistrer quand même ?`)) return;
    m.km = v; m.majLe = new Date().toISOString(); m.majPar = nomAuteurMoi();
    save(); closeModal(); render();
    const al = alertesEntretien().filter((x) => x.m === m);
    toast(al.length ? `🛣️ Noté · 🔧 ${al.map((x) => x.e.r.lib.toLowerCase()).join(', ')} à prévoir` : '🛣️ Kilométrage noté');
  },
  entretienFait(d) { const m = byId('motos', d.id); if (m && !estMoniteur()) openEntretienFait(m, d.t); },
  enregistrerEntretien(d) {
    const m = byId('motos', d.id); if (!m) return;
    const f = formData($('#ent-form'));
    const km = Number(f.km) || null;
    m.entretiens = (m.entretiens || []).concat({ id: uid(), type: d.t, date: f.date || todayISO(), km, montant: Number(f.montant) || 0, note: f.note || '' });
    if (km && (!m.km || km > Number(m.km))) { m.km = km; m.majLe = new Date().toISOString(); m.majPar = nomAuteurMoi(); }
    save(); closeModal(); render(); toast(`${reglesEntretien()[d.t].ico} ${reglesEntretien()[d.t].lib} noté ✅`);
  },
  supprEntretien(d) {
    const m = byId('motos', d.id); if (!m) return;
    if (!confirm('Supprimer cette ligne d\'entretien ?')) return;
    m.entretiens = (m.entretiens || []).filter((x) => x.id !== d.e); save(); closeModal(); render();
  },
  regleEntretien() { openRegleEntretien(); },
  enregistrerRegleEntretien() {
    const out = {};
    for (const tr of $$('.ent-regles tr[data-k]')) out[tr.dataset.k] = { km: Number($('.er-km', tr).value) || 0, mois: Number($('.er-mois', tr).value) || 0, actif: $('.er-actif', tr).checked };
    DB.settings.entretien = out; save(); closeModal(); render(); toast('Intervalles enregistrés');
  },
  voirEntretien() { go('motos'); setTimeout(() => $('.ent-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); },
};
