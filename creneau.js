/* =====================================================================
   « TROUVE-MOI UN CRÉNEAU »
   On choisit un élève : l'appli propose les prochains créneaux libres
   (moniteurs, absences, places dans les leçons, maxi scooter, leçons de
   l'élève) et on le place en un clic.
   ===================================================================== */

const UI_CR = { eid: '', type: '', moment: 'tous', mon: '', poses: [] };
const MOMENTS_CR = { tous: 'Tous', matin: '🌅 Matin', aprem: '☀️ Après-midi', soir: '🌙 Soir', samedi: '📅 Samedi' };

function dansMoment(t, moment) {
  if (moment === 'matin') return t < 12 * 60;
  if (moment === 'aprem') return t >= 12 * 60 && t < 17 * 60;
  if (moment === 'soir') return t >= 17 * 60;
  return true;
}

function trouverCreneaux(eid, { type, moment = 'tous', mon = '', nb = 6, jours = 45 } = {}) {
  const duree = dureeDe(type);
  const hMin = toMin(DB.settings.heureMin), hMax = toMin(DB.settings.heureMax);
  const auj = todayISO();
  const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const veh = vehiculeHabituel(eid);
  const moniteurs = DB.moniteurs.filter((m) => !mon || m.id === mon);
  const res = [];
  for (let i = 0; i < jours && res.length < nb; i++) {
    const date = addDays(auj, i);
    const js = parseISO(date).getDay();
    if (js === 0 || (moment === 'samedi' && js !== 6) || fermetureLe(date)) continue;
    // une seule leçon par jour pour l'élève
    if (DB.seances.some((x) => x.date === date && !x.annule && x.eleves.some((q) => q.eleveId === eid && q.statut !== 'excuse'))) continue;
    const trop = (t) => date === auj && t < nowMin + 60;
    const cands = [];
    for (const m of moniteurs) {
      const duJour = DB.seances.filter((x) => x.date === date && x.moniteurId === m.id && !x.annule);
      // 1) une leçon qui a encore de la place : on remplit les groupes d'abord
      for (const l of duJour) {
        if (categorie(l.type) !== 'lecon' || baseDe(l.type) !== type || l.eleves.length >= capDe(l)) continue;
        const d0 = toMin(l.debut);
        if (trop(d0) || !dansMoment(d0, moment)) continue;
        if (absenceSur(m.id, date, d0, toMin(l.fin))) continue; // moniteur absent depuis
        const essai = Object.assign({}, l, { eleves: l.eleves.concat([{ eleveId: eid, statut: 'prevu', vehicule: veh }]) });
        if (seanceConflicts(essai).errors.length) continue;
        cands.push({ score: 0, date, debut: l.debut, fin: l.fin, mon: m.id, lecon: l, essai });
      }
      // 2) un créneau libre du moniteur, de préférence collé à ses autres leçons
      const occ = duJour.map((x) => [toMin(x.debut), toMin(x.fin)]);
      for (let t = hMin; t + duree <= hMax; t += 30) {
        if (trop(t) || !dansMoment(t, moment)) continue;
        if (occ.some(([a, b]) => t < b && a < t + duree)) continue;
        const essai = { type, date, debut: fromMin(t), fin: fromMin(t + duree), moniteurId: m.id, lieu: '', eleves: [{ eleveId: eid, statut: 'prevu', vehicule: veh }] };
        if (seanceConflicts(essai).errors.length) continue;
        const colle = occ.some(([a, b]) => b === t || a === t + duree);
        cands.push({ score: (colle ? 1 : occ.length ? 2 : 3) + (t < 8 * 60 ? 3 : 0), date, debut: essai.debut, fin: essai.fin, mon: m.id, essai });
      }
    }
    // 2 propositions par jour au plus, à des heures différentes
    cands.sort((a, b) => a.score - b.score || a.debut.localeCompare(b.debut));
    const pris = [];
    for (const c of cands) {
      if (pris.length >= 2 || res.length + pris.length >= nb) break;
      if (pris.some((x) => Math.abs(toMin(x.debut) - toMin(c.debut)) < 120)) continue;
      pris.push(c);
    }
    res.push(...pris.sort((a, b) => a.debut.localeCompare(b.debut)));
  }
  return res;
}

function openTrouverCreneau(eid) {
  const e = byId('eleves', eid); if (!e) return;
  if (UI_CR.eid !== eid) Object.assign(UI_CR, { eid, type: typePose(eid), moment: 'tous', mon: '', poses: [] });
  const liste = trouverCreneaux(eid, { type: UI_CR.type, moment: UI_CR.moment, mon: UI_CR.mon });
  UI_CR.liste = liste;
  const scoot = vehiculeHabituel(eid) === 'scooter';
  openModal({
    title: `✨ Un créneau pour ${esc(eleveNom(e))}`,
    wide: true,
    body: `
      <div class="cr-filtres">
        <div class="seg">${['plateau', 'circulation'].map((t) => `<button class="${UI_CR.type === t ? 'on' : ''}" data-action="crFiltre" data-k="type" data-v="${t}">${ICONE_TYPE[t]} ${TYPES[t].label}</button>`).join('')}</div>
        <div class="seg">${Object.entries(MOMENTS_CR).map(([k, l]) => `<button class="${UI_CR.moment === k ? 'on' : ''}" data-action="crFiltre" data-k="moment" data-v="${k}">${l}</button>`).join('')}</div>
        ${DB.moniteurs.length > 1 ? `<select data-on-change="crMoniteur" aria-label="Moniteur"><option value="">🧑‍🏫 Tous les moniteurs</option>${DB.moniteurs.map((m) => `<option value="${m.id}" ${UI_CR.mon === m.id ? 'selected' : ''}>${esc(moniteurNom(m))}</option>`).join('')}</select>` : ''}
      </div>
      ${UI_CR.poses.length ? `<div class="cr-poses">✅ Placé : ${UI_CR.poses.map((x) => `<b>${esc(x)}</b>`).join(' · ')}</div>` : ''}
      ${liste.length ? `<div class="cr-liste">${liste.map((c, i) => {
        const m = byId('moniteurs', c.mon);
        return `<button class="cr-carte" data-action="crPlacer" data-i="${i}">
          <span class="cr-date"><b>${esc(fmtDayHead(c.date))}</b><span>${c.debut} – ${c.fin}</span></span>
          <span class="cr-qui"><span class="dot" style="background:${esc(m?.couleur || '#94a3b8')}"></span>${esc(moniteurNom(m))}</span>
          <span class="cr-tag ${c.lecon ? 'groupe' : ''}">${c.lecon ? `👥 avec ${c.lecon.eleves.length} élève${c.lecon.eleves.length > 1 ? 's' : ''} (${c.lecon.eleves.length + 1}/${capDe(c.lecon)})` : '🆕 nouvelle leçon'}${scoot ? ' · 🛵' : ''}</span>
          <span class="cr-go">Placer ›</span>
        </button>`;
      }).join('')}</div>` : `<p class="muted" style="text-align:center;padding:20px 0">😕 Aucun créneau libre dans les 45 prochains jours avec ces choix.<br>Essayez un autre moment ou un autre moniteur.</p>`}`,
    foot: `<button class="btn" data-action="crPlanning" data-id="${eid}">📅 Voir le planning</button><span class="spacer"></span><button class="btn" data-action="closeModal">Fermer</button>`,
  });
}

const CRENEAU_ACTIONS = {
  trouverCreneau(d) { openTrouverCreneau(d.id || UI.eleveSel); },
  crFiltre(d) { UI_CR[d.k] = d.v; openTrouverCreneau(UI_CR.eid); },
  crMoniteur(d, el) { UI_CR.mon = el.value; openTrouverCreneau(UI_CR.eid); },
  crPlanning(d) { closeModal(); go('planning', { eleveSel: d.id, mode: UI.mode || 'semaine' }); memoEleveSel(); },
  crPlacer(d) {
    const c = (UI_CR.liste || [])[Number(d.i)]; if (!c) return;
    const e = byId('eleves', UI_CR.eid);
    // on revérifie : le planning a pu changer entre-temps
    const err = seanceConflicts(c.essai).errors[0];
    if (err) { toast(err, true); return openTrouverCreneau(UI_CR.eid); }
    const p = c.essai.eleves[c.essai.eleves.length - 1];
    let nouvelle = null; const avant = [];
    if (c.lecon) { avant.push({ id: c.lecon.id, eleves: c.lecon.eleves.map((q) => ({ ...q })) }); c.lecon.eleves = c.lecon.eleves.concat([p]); }
    else { nouvelle = Object.assign({ id: uid() }, c.essai); DB.seances.push(nouvelle); }
    GLISSE.annuler = { eleve: true, avant, nouvelle: nouvelle && nouvelle.id };
    save(); render();
    const txt = `${fmtDayHead(c.date)} ${c.debut} – ${c.fin}`;
    UI_CR.poses.push(txt);
    toastAnnuler(`✅ ${eleveNom(e)} : ${txt} · ${TYPES[c.essai.type].label}`, e.id);
    openTrouverCreneau(UI_CR.eid); // on continue : les créneaux suivants
  },
};
