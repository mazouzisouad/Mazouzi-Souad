// Élèves endormis : en formation, plus de leçon depuis 3 semaines et rien de prévu.
// Onglet de la page Élèves, message de relance prêt (SMS / WhatsApp, un par un).
const ENDORMI_JOURS = 21, RELANCE_PAUSE = 14;

const joursDepuis = (iso) => Math.round((new Date(todayISO() + 'T12:00') - new Date(iso + 'T12:00')) / 86400000);

function elevesEndormis() {
  const auj = todayISO();
  const attente = new Set(repassages().filter((r) => !r.programme).map((r) => r.eleve.id));
  const res = [];
  for (const e of DB.eleves) {
    if (e.statut !== 'en_cours' || !actifDepuis(e) || attente.has(e.id)) continue;
    if (UI.filtreAgence && e.agenceId !== UI.filtreAgence) continue;
    if (rdvAVenir(e.id).length) continue;
    const passees = eleveSeances(e.id).filter((s) => !s.annule && s.date < auj && s.eleves.some((q) => q.eleveId === e.id && q.statut !== 'excuse'));
    const derniere = passees.reduce((m, s) => (s.date > m ? s.date : m), '');
    const ref = derniere || e.inscription || '';
    if (!ref || joursDepuis(ref) < ENDORMI_JOURS) continue;
    const relance = e.relanceLe && joursDepuis(e.relanceLe) < RELANCE_PAUSE ? e.relanceLe : '';
    res.push({ e, derniere, jours: joursDepuis(ref), relance });
  }
  return res.sort((a, b) => (!!a.relance - !!b.relance) || b.jours - a.jours);
}
const nbEndormis = () => elevesEndormis().filter((x) => !x.relance).length;

const texteRelance = (e) => `Bonjour ${e.prenom || ''}, ça fait un moment qu'on ne vous a pas vu ! 🏍️ On vous réserve une leçon cette semaine ? Répondez-nous avec vos disponibilités.\n\n${ecoleDe(agenceDe(e)).nom || ''}`.trim();

function viewEndormis() {
  const list = elevesEndormis();
  if (!list.length) return `<div class="card empty">😊 Personne d'endormi : tous les élèves en formation ont une leçon prévue ou récente.</div>`;
  const ligne = ({ e, derniere, jours, relance }) => `<tr class="${relance ? 'endo-fait' : ''}">
      <td class="clickable" data-action="openFiche" data-id="${e.id}"><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</td>
      <td>${agenceBadge(agenceDe(e))}</td>
      <td><span class="badge ${jours >= 45 ? 'bad' : 'warn'}">😴 ${jours} j</span> <span class="muted small">${derniere ? 'dernière leçon le ' + fmtDate(derniere) : 'aucune leçon'}</span></td>
      <td class="endo-act">${relance
        ? `<span class="muted small">✓ relancé le ${fmtDate(relance)}</span>`
        : e.tel
          ? `<button class="btn small" data-action="endoRelancer" data-id="${e.id}" data-via="sms">💬 SMS</button><button class="btn small" data-action="endoRelancer" data-id="${e.id}" data-via="wa">🟢 WhatsApp</button>`
          : '<span class="muted small">pas de téléphone</span>'}
        <button class="btn small" data-action="planifierEleve" data-id="${e.id}" title="Lui poser une leçon">📅</button>
        <button class="btn small ghost" data-action="endoInactif" data-id="${e.id}" title="Il ne veut plus continuer : le passer en inactif">🚫</button></td>
    </tr>`;
  return `<div class="table-wrap"><table>
    <thead><tr><th>Élève</th><th>Agence</th><th>Sans leçon depuis</th><th></th></tr></thead>
    <tbody>${list.map(ligne).join('')}</tbody></table></div>
    <p class="muted small" style="margin-top:8px">En formation, sans leçon depuis ${ENDORMI_JOURS} jours et rien de prévu.</p>`;
}

const ENDORMIS_ACTIONS = {
  endoRelancer(d) {
    const e = byId('eleves', d.id); if (!e?.tel) return;
    const msg = texteRelance(e);
    if (d.via === 'wa') window.open(`https://wa.me/${phoneIntl(e.tel)}?text=${encodeURIComponent(msg)}`, '_blank');
    else window.location.href = `sms:${encodeURIComponent(e.tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(msg)}`;
    e.relanceLe = todayISO(); save(); render();
  },
  endoInactif(d) {
    const e = byId('eleves', d.id); if (!e) return;
    e.statut = 'inactif'; save(); render();
    toast(`${eleveNom(e)} passé en inactif`);
  },
};
