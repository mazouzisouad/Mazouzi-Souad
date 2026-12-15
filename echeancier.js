/* =====================================================================
   PAIEMENT EN PLUSIEURS FOIS (3x / 4x) + RÈGLE « PAYÉ AVANT L'EXAMEN »
   • On choisit 3x ou 4x : l'appli crée les échéances (une par mois).
   • Les échéances qui arrivent (ou en retard) s'affichent en haut du planning,
     avec « Encaisser » et « Prévenir l'élève ».
   • Avant l'examen plateau, une partie (réglable, 50 % par défaut) doit être payée ;
     avant l'examen circulation, la totalité. Sinon l'appli prévient et demande
     confirmation avant de le placer à l'examen (il ne part pas sans payer).
   ===================================================================== */
'use strict';

const regleExamen = () => Object.assign({ pctPlateau: 50, bloquer: true }, DB.settings.paiementExamen || {});

// Ce que l'élève doit avoir payé avant un examen (plateau : X % du total, circulation : tout)
function paiementAvantExamen(eid, typeExam) {
  const c = compteEleve(eid);
  const base = baseDe(typeExam);
  const pct = base === 'plateau' ? Math.min(100, Math.max(0, Number(regleExamen().pctPlateau) || 0)) : 100;
  const requis = round2((c.total * pct) / 100);
  const manque = round2(Math.max(0, requis - c.paye));
  return { base, pct, requis, paye: c.paye, total: c.total, manque, ok: manque < 0.01 };
}
function alertePaiementExamen(eid, typeExam) {
  const r = paiementAvantExamen(eid, typeExam);
  if (r.ok) return '';
  return `<span class="badge bad alerte-paie" title="Avant l'examen ${r.base} : ${r.pct === 100 ? 'la totalité' : r.pct + ' %'} doit être payée (${eur(r.requis)}). Payé : ${eur(r.paye)}.">💶 manque ${eur(r.manque)}</span>`;
}
// Avant de placer un élève à un examen : true si on peut continuer
function verifierPaiementExamen(eid, typeExam) {
  const r = paiementAvantExamen(eid, typeExam);
  if (r.ok || !regleExamen().bloquer) return true;
  return confirm(`💶 ${eleveNom(byId('eleves', eid))} n'a pas assez payé pour l'examen ${r.base}.\n\n`
    + `À payer avant cet examen : ${r.pct === 100 ? 'la totalité' : r.pct + ' %'} = ${eur(r.requis)}\nDéjà payé : ${eur(r.paye)}\nManque : ${eur(r.manque)}\n\nLe placer quand même ?`);
}

/* ---------- Échéancier ---------- */
const MOIS_PLUS = (iso, n) => { const d = parseISO(iso); const j = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); const fin = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(j, fin)); return toISODate(d); };

function proposerEcheances(eid, montant, nb, debut) {
  const m = round2(montant);
  const part = Math.floor((m / nb) * 100) / 100;
  const out = [];
  for (let i = 0; i < nb; i++) out.push({ date: MOIS_PLUS(debut, i), montant: i === nb - 1 ? round2(m - part * (nb - 1)) : part });
  // l'examen circulation est déjà connu : tout doit être réglé la veille au plus tard
  const exC = prochainExamen(eid, 'circulation');
  if (exC) { const lim = addDays(exC.date, -1); out.forEach((x) => { if (x.date > lim) x.date = lim < debut ? debut : lim; }); }
  return out;
}

// État de chaque échéance : les paiements faits depuis la création couvrent les échéances dans l'ordre
function etatEcheancier(e) {
  const ech = e && e.echeancier;
  if (!ech || !ech.echeances?.length) return null;
  const c = compteEleve(e.id);
  let dispo = Math.max(0, round2(c.paye - (Number(ech.dejaPaye) || 0)));
  const auj = todayISO();
  const lignes = ech.echeances.map((x, i) => {
    const couvert = Math.min(dispo, Number(x.montant) || 0); dispo = round2(dispo - couvert);
    const reste = round2((Number(x.montant) || 0) - couvert);
    const etat = reste < 0.01 ? 'payee' : x.date < auj ? 'retard' : x.date <= addDays(auj, 3) ? 'bientot' : 'avenir';
    return { ...x, i, n: ech.echeances.length, reste, couvert: round2(couvert), etat };
  });
  return { ech, lignes, aPayer: lignes.filter((l) => l.etat === 'retard' || l.etat === 'bientot'), finie: lignes.every((l) => l.etat === 'payee') };
}

const LIB_ETAT_ECH = { payee: '✅ payée', retard: '⚠️ en retard', bientot: '🔔 bientôt', avenir: 'à venir' };

// Bloc dans l'onglet Compte de la fiche
function blocEcheancier(eid) {
  const e = byId('eleves', eid);
  const admis = (b) => eleveSeances(eid).some((s) => s.type === 'exam_' + b && statutDe(s, eid) === 'admis');
  const regle = ['plateau', 'circulation'].filter((b) => !admis(b)).map((b) => {
    const r = paiementAvantExamen(eid, 'exam_' + b);
    const ex = prochainExamen(eid, b);
    return `<div class="ech-regle ${r.ok ? 'ok' : 'bad'}"><span>${b === 'plateau' ? '🅿️' : '🛣️'} Avant l'examen ${b}${ex ? ` (${fmtDate(ex.date)})` : ''}</span>
      <b>${r.pct === 100 ? 'tout' : r.pct + ' %'} = ${eur(r.requis)}</b><span>${r.ok ? '✅ payé' : `💶 manque ${eur(r.manque)}`}</span></div>`;
  }).join('');
  const et = etatEcheancier(e);
  if (!et) return `<div class="ech">${regle}</div>`;
  return `<div class="ech">
    <div class="ech-tete"><b>📅 Paiement en ${et.lignes.length} fois</b> · ${eur(et.lignes.reduce((t, l) => t + Number(l.montant), 0))}${et.finie ? ' <span class="badge ok">terminé ✅</span>' : ''}
      <span class="spacer"></span><button class="btn small ghost" data-action="ouvrirEcheancier" data-id="${eid}">✏️ Modifier</button></div>
    <div class="ech-liste">${et.lignes.map((l) => `<div class="ech-l ${l.etat}"><span class="ech-n">${l.i + 1}/${l.n}</span><span>${fmtDate(l.date)}</span><b>${eur(l.montant)}</b><span class="ech-etat">${LIB_ETAT_ECH[l.etat]}${l.etat !== 'payee' && l.couvert > 0 ? ` (reste ${eur(l.reste)})` : ''}</span></div>`).join('')}</div>
    ${regle}
  </div>`;
}

function openEcheancier(eid) {
  const e = byId('eleves', eid);
  const c = compteEleve(eid);
  const ech = e.echeancier;
  const nb = ech ? ech.echeances.length : 3;
  const montant = ech ? ech.echeances.reduce((t, x) => t + Number(x.montant), 0) : Math.max(0, c.reste);
  const debut = ech ? ech.echeances[0].date : todayISO();
  openModal({
    title: `📅 Paiement en plusieurs fois — ${esc(eleveNom(e))}`,
    body: `
      <div class="seg" id="ech-nb" style="margin-bottom:10px">${[2, 3, 4].map((n) => `<button type="button" class="${n === nb ? 'on' : ''}" data-action="echNb" data-n="${n}">${n}x</button>`).join('')}</div>
      <div class="form-grid">
        <label class="field"><span>Montant à étaler (€)</span><input id="ech-montant" type="number" step="0.01" min="0" value="${round2(montant)}"></label>
        <label class="field"><span>1re échéance le</span><input id="ech-debut" type="date" value="${debut}"></label>
      </div>
      <div id="ech-apercu"></div>
      <p class="muted small">Reste à payer aujourd'hui : <b>${eur(Math.max(0, c.reste))}</b>. Règle : avant l'examen plateau, ${regleExamen().pctPlateau} % du total doit être payé ; avant l'examen circulation, la totalité (réglable dans Paramètres).</p>`,
    foot: `${ech ? `<div class="left"><button class="btn danger" data-action="supprimerEcheancier" data-id="${eid}">Supprimer</button></div>` : ''}
      <button class="btn" data-action="closeModal">Annuler</button>
      <button class="btn primary" data-action="enregistrerEcheancier" data-id="${eid}">Enregistrer</button>`,
    onMount: (m) => {
      ECH.eid = eid; ECH.nb = nb; ECH.lignes = ech ? ech.echeances.map((x) => ({ ...x })) : null;
      $('#ech-montant', m).addEventListener('input', () => { ECH.lignes = null; apercuEcheancier(); });
      $('#ech-debut', m).addEventListener('change', () => { ECH.lignes = null; apercuEcheancier(); });
      apercuEcheancier();
    },
  });
}
const ECH = { eid: null, nb: 3, lignes: null };

function apercuEcheancier() {
  const eid = ECH.eid;
  const montant = Number($('#ech-montant').value) || 0;
  const debut = $('#ech-debut').value || todayISO();
  if (!ECH.lignes || ECH.lignes.length !== ECH.nb) ECH.lignes = proposerEcheances(eid, montant, ECH.nb, debut);
  const exP = prochainExamen(eid, 'plateau'), exC = prochainExamen(eid, 'circulation');
  const c = compteEleve(eid);
  const reqP = round2((c.total * regleExamen().pctPlateau) / 100);
  let cumul = c.paye;
  const lignes = ECH.lignes.map((x, i) => {
    cumul += Number(x.montant) || 0;
    const apresC = exC && x.date >= exC.date;
    return `<div class="ech-l ${apresC ? 'retard' : ''}"><span class="ech-n">${i + 1}/${ECH.lignes.length}</span>
      <input type="date" value="${x.date}" data-ech-i="${i}" data-k="date"><input type="number" step="0.01" min="0" value="${x.montant}" data-ech-i="${i}" data-k="montant"><span class="ech-etat">${apresC ? "⚠️ après l'examen circulation" : ''}</span></div>`;
  }).join('');
  const total = round2(ECH.lignes.reduce((t, x) => t + (Number(x.montant) || 0), 0));
  const avantP = exP ? round2(c.paye + ECH.lignes.filter((x) => x.date < exP.date).reduce((t, x) => t + (Number(x.montant) || 0), 0)) : null;
  $('#ech-apercu').innerHTML = `<div class="ech-liste">${lignes}</div>
    ${Math.abs(total - montant) > 0.01 ? `<div class="alert warn small">Le total des échéances (${eur(total)}) ne fait pas ${eur(montant)}.</div>` : ''}
    ${exP && avantP < reqP - 0.01 ? `<div class="alert bad small">⚠️ Examen plateau le ${fmtDate(exP.date)} : il faut ${eur(reqP)} payés avant, l'échéancier n'en prévoit que ${eur(avantP)}. Avancez une date.</div>` : ''}
    ${exC && ECH.lignes.some((x) => x.date >= exC.date) ? `<div class="alert bad small">⚠️ Examen circulation le ${fmtDate(exC.date)} : tout doit être payé avant.</div>` : ''}`;
  $$('#ech-apercu [data-ech-i]').forEach((inp) => inp.addEventListener('change', () => {
    const l = ECH.lignes[+inp.dataset.echI];
    if (inp.dataset.k === 'date') l.date = inp.value || l.date; else l.montant = round2(inp.value);
    apercuEcheancier();
  }));
}

/* ---------- Bandeau du planning : échéances à encaisser ---------- */
function echeancesAEncaisser() {
  const out = [];
  for (const e of DB.eleves) {
    const et = etatEcheancier(e);
    if (et) for (const l of et.aPayer) out.push({ e, l });
  }
  return out.sort((a, b) => a.l.date.localeCompare(b.l.date));
}
function bandeauEcheances() {
  const l = echeancesAEncaisser();
  if (!l.length) return '';
  const retard = l.filter((x) => x.l.etat === 'retard').length;
  return `<div class="alert ${retard ? 'bad' : 'warn'} row between" style="margin-bottom:10px"><span>💶 <strong>${l.length} échéance${l.length > 1 ? 's' : ''} à encaisser</strong>${retard ? ` dont ${retard} en retard` : ''} (${eur(l.reduce((t, x) => t + x.l.reste, 0))}).</span>
    <button class="btn primary" data-action="voirEcheances">Voir</button></div>`;
}
function texteEcheance(e, l) {
  const ec = ecoleDe(agenceDe(e));
  return `Bonjour ${e.prenom},\n\nPetit rappel : votre échéance n°${l.i + 1}/${l.n} de ${eur(l.reste)} ${l.etat === 'retard' ? `était prévue le ${fmtDate(l.date)}` : `est prévue le ${fmtDate(l.date)}`}.\nVous pouvez la régler à l'auto-école (CB, espèces, chèque) ou par virement.\n\nMerci !\n${ec.nom}${ec.tel ? ' - ' + ec.tel : ''}`;
}
function openEcheances() {
  const l = echeancesAEncaisser();
  openModal({
    title: '💶 Échéances à encaisser',
    wide: true,
    body: l.length ? l.map((x, k) => `<div class="card ech-a ${x.l.etat}" style="margin-bottom:8px">
        <div class="row between"><div><strong class="pa-lien" data-action="openFicheCompte" data-id="${x.e.id}">${esc(eleveNom(x.e))}</strong> ${agenceBadge(agenceDe(x.e))}
          <div class="small muted">Échéance ${x.l.i + 1}/${x.l.n} · ${fmtDate(x.l.date)} · ${LIB_ETAT_ECH[x.l.etat]}</div></div><b style="font-size:18px">${eur(x.l.reste)}</b></div>
        <div class="row" style="margin-top:8px">
          <button class="btn small primary" data-action="encaisserEcheance" data-id="${x.e.id}" data-m="${x.l.reste}">💶 Encaisser</button>
          <button class="btn small" data-action="prevenirEcheance" data-k="${k}" data-via="sms" ${x.e.tel ? '' : 'disabled'}>💬 SMS</button>
          <button class="btn small" data-action="prevenirEcheance" data-k="${k}" data-via="mail" ${x.e.email ? '' : 'disabled'}>✉️ E-mail</button>
          ${x.l.prevenu ? `<span class="badge ok">prévenu le ${fmtDate(x.l.prevenu)}</span>` : ''}
        </div></div>`).join('') : '<div class="empty">Aucune échéance à encaisser 👍</div>',
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
  });
  openEcheances.list = l;
}

const ECHEANCIER_ACTIONS = {
  ouvrirEcheancier(d) { openEcheancier(d.id); },
  echNb(d) { ECH.nb = +d.n; ECH.lignes = null; $$('#ech-nb button').forEach((b) => b.classList.toggle('on', b.dataset.n === d.n)); apercuEcheancier(); },
  enregistrerEcheancier(d) {
    const e = byId('eleves', d.id); if (!e || !ECH.lignes) return;
    const lignes = ECH.lignes.filter((x) => Number(x.montant) > 0).sort((a, b) => a.date.localeCompare(b.date));
    if (!lignes.length) return toast('Indiquez le montant à étaler.', true);
    const avant = e.echeancier;
    e.echeancier = { cree: avant ? avant.cree : todayISO(), dejaPaye: avant ? avant.dejaPaye : compteEleve(e.id).paye, echeances: lignes.map((x) => ({ date: x.date, montant: round2(x.montant), ...(x.prevenu ? { prevenu: x.prevenu } : {}) })) };
    save(); closeModal(); render(); toast(`📅 Paiement en ${lignes.length} fois enregistré`);
  },
  supprimerEcheancier(d) {
    if (!confirm('Supprimer le paiement en plusieurs fois ? (Les paiements déjà faits restent.)')) return;
    delete byId('eleves', d.id).echeancier; save(); closeModal(); render();
  },
  voirEcheances() { openEcheances(); },
  encaisserEcheance(d) { closeModal(); openPaiement({ eleveId: d.id, mode: 'CB', montant: round2(d.m) }, true); },
  async prevenirEcheance(d) {
    const x = openEcheances.list[+d.k]; if (!x) return;
    const msg = texteEcheance(x.e, x.l);
    const sujet = `Rappel de paiement - échéance ${x.l.i + 1}/${x.l.n}`;
    if (d.via === 'sms') window.location.href = `sms:${encodeURIComponent(x.e.tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(msg)}`;
    else if (emailAutoPret()) {
      const res = await envoyerEmailAuto({ to: x.e.email, subject: sujet, text: msg, ecole: ecoleDe(agenceDe(x.e)) });
      const m = messageResultat(res, x.e.email); toast(m.txt, !m.ok); if (!m.ok) return;
    } else window.location.href = `mailto:${encodeURIComponent(x.e.email)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(msg)}`;
    const ech = x.e.echeancier.echeances[x.l.i]; if (ech) { ech.prevenu = todayISO(); save(); }
    setTimeout(() => openEcheances(), 400);
  },
  saveRegleExamen() {
    DB.settings.paiementExamen = { pctPlateau: Math.min(100, Math.max(0, Number($('#rx-pct').value) || 0)), bloquer: $('#rx-bloquer').checked };
    save(); render(); toast('Règle enregistrée');
  },
};

function viewParamRegleExamen() {
  const r = regleExamen();
  return `<div class="card">
    <h2>💶 Payé avant l'examen</h2>
    <p class="muted small">Pour qu'un élève ne parte pas sans payer : avant l'examen plateau il doit avoir payé une partie, avant l'examen circulation la totalité. Sinon l'appli le signale (💶 sur le planning) et demande confirmation avant de le placer.</p>
    <div class="form-grid">
      <label class="field"><span>Avant l'examen plateau : % du total à payer</span><input id="rx-pct" type="number" min="0" max="100" step="5" value="${r.pctPlateau}"></label>
      <label class="field"><span>Avant l'examen circulation</span><input value="100 % (tout)" disabled></label>
      <label class="field full row" style="gap:8px;flex-direction:row;align-items:center"><input id="rx-bloquer" type="checkbox" style="width:auto" ${r.bloquer ? 'checked' : ''}> Demander confirmation avant de placer à l'examen un élève qui n'a pas assez payé</label>
    </div>
    <div class="row" style="margin-top:10px;justify-content:flex-end"><button class="btn primary" data-action="saveRegleExamen">Enregistrer</button></div>
  </div>`;
}
