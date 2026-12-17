/* =====================================================================
   BILAN DU MOIS PAR E-MAIL
   Le 1er du mois (et les jours suivants), un bandeau propose le bilan
   du mois écoulé, prêt à envoyer à la direction en un clic.
   Aussi depuis Récap → « 📧 Bilan par e-mail » pour n'importe quel mois.
   ===================================================================== */

const moisPrecedent = (mois) => { const x = parseISO(mois + '-01'); x.setMonth(x.getMonth() - 1); return toISODate(x).slice(0, 7); };
const nomDuMois = (mois) => parseISO(mois + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

function chiffresBilan(mois) {
  const { moniteurs, agences } = recapMois(mois);
  const dans = (d) => String(d || '').slice(0, 7) === mois;
  const ex = { plateau: { pres: 0, admis: 0 }, circulation: { pres: 0, admis: 0 } };
  for (const s of DB.seances) {
    if (!dans(s.date) || !isExam(s.type) || s.annule) continue;
    for (const p of s.eleves) {
      if (!['admis', 'ajourne'].includes(p.statut)) continue;
      const b = ex[baseDe(s.type)]; b.pres++; if (p.statut === 'admis') b.admis++;
    }
  }
  const nouveaux = DB.eleves.filter((e) => dans(e.inscription));
  return {
    mois, nom: nomDuMois(mois),
    heures: moniteurs.reduce((t, r) => t + r.faites, 0),
    parMoniteur: moniteurs.filter((r) => r.faites > 0).sort((a, b) => b.faites - a.faites),
    encaisse: round2(agences.reduce((t, A) => t + A.encaisse, 0)),
    parAgence: agences.filter((A) => A.encaisse > 0.005),
    aPayer: round2(moniteurs.reduce((t, r) => t + r.du, 0)),
    ex, permis: ex.circulation.admis,
    nouveaux: nouveaux.length,
    hPrec: recapMois(moisPrecedent(mois)).moniteurs.reduce((t, r) => t + r.faites, 0),
  };
}

const pctBilan = (b) => (b.pres ? Math.round((100 * b.admis) / b.pres) + ' %' : '—');

function texteBilan(c) {
  const evol = c.hPrec ? Math.round(((c.heures - c.hPrec) / c.hPrec) * 100) : null;
  const l = [
    `Bilan de ${c.nom}`,
    '',
    `⏱️ Heures de conduite : ${fmtH(c.heures)}${evol == null ? '' : ` (${evol >= 0 ? '+' : ''}${evol} % par rapport au mois d'avant)`}`,
    ...c.parMoniteur.map((r) => `   • ${moniteurNom(r.m)} : ${fmtH(r.faites)}`),
    `💶 Encaissé : ${eur(c.encaisse)}`,
    ...(c.parAgence.length > 1 ? c.parAgence.map((A) => `   • ${A.a.nom} : ${eur(A.encaisse)}`) : []),
    ...(c.aPayer > 0.005 ? [`🧑‍🏫 À payer aux moniteurs : ${eur(c.aPayer)}`] : []),
    `🎓 Permis obtenus : ${c.permis}`,
    `   • Plateau : ${c.ex.plateau.admis} admis sur ${c.ex.plateau.pres} (${pctBilan(c.ex.plateau)})`,
    `   • Circulation : ${c.ex.circulation.admis} admis sur ${c.ex.circulation.pres} (${pctBilan(c.ex.circulation)})`,
    `🆕 Nouveaux élèves : ${c.nouveaux}`,
    '',
    'Envoyé depuis Go Moto',
  ];
  return l.join('\n');
}

const cleBilanVu = () => 'gomoto_bilan_vu_' + moisPrecedent(todayISO().slice(0, 7));

function bandeauBilan() {
  if (estMoniteur() || Number(todayISO().slice(8, 10)) > 7) return '';
  try { if (localStorage.getItem(cleBilanVu())) return ''; } catch (e) { /* */ }
  const mois = moisPrecedent(todayISO().slice(0, 7));
  return `<div class="alert info row between" style="margin-bottom:10px"><span>📧 <b>Le bilan de ${esc(nomDuMois(mois))}</b> est prêt : heures, encaissements, permis, nouveaux élèves.</span>
    <span class="row" style="gap:6px"><button class="btn small primary" data-action="bilanOuvrir" data-mois="${mois}">Voir et envoyer</button><button class="btn small ghost" data-action="bilanVu" title="Masquer">✕</button></span></div>`;
}

function openBilan(mois) {
  const c = chiffresBilan(mois);
  const dest = DB.settings.bilanEmail || DB.entreprise.email || '';
  openModal({
    title: `📧 Bilan de ${esc(c.nom)}`,
    wide: true,
    body: `
      <div class="bil-heros">
        <div><b>${fmtH(c.heures)}</b><span>de conduite</span></div>
        <div><b>${eur(c.encaisse)}</b><span>encaissés</span></div>
        <div><b>${c.permis}</b><span>permis obtenu${c.permis > 1 ? 's' : ''}</span></div>
        <div><b>${c.nouveaux}</b><span>nouveau${c.nouveaux > 1 ? 'x' : ''} élève${c.nouveaux > 1 ? 's' : ''}</span></div>
      </div>
      <label class="field" style="margin-top:12px"><span>Envoyer à</span><input id="bil-dest" type="email" value="${esc(dest)}" placeholder="adresse e-mail de la direction"></label>
      <details style="margin-top:8px"><summary class="small muted">Voir / modifier le message</summary>
        <textarea id="bil-texte" style="min-height:300px;margin-top:6px">${esc(texteBilan(c))}</textarea></details>`,
    foot: `<button class="btn" data-action="bilanCopier">📋 Copier</button><button class="btn" data-action="bilanWa">🟢 WhatsApp</button><span class="spacer"></span><button class="btn primary" data-action="bilanEnvoyer" data-mois="${mois}">📧 Envoyer par e-mail</button>`,
  });
}

const BILAN_ACTIONS = {
  bilanOuvrir(d) { openBilan(d.mois || moisPrecedent(todayISO().slice(0, 7))); },
  bilanRecap() { openBilan(UI_RECAP.mois || todayISO().slice(0, 7)); },
  bilanVu() { try { localStorage.setItem(cleBilanVu(), '1'); } catch (e) { /* */ } render(); },
  async bilanCopier() {
    try { await navigator.clipboard.writeText($('#bil-texte').value); toast('📋 Bilan copié'); } catch (e) { toast('Copie impossible', true); }
  },
  bilanWa() { window.open(`https://wa.me/?text=${encodeURIComponent($('#bil-texte').value)}`, '_blank'); },
  async bilanEnvoyer(d) {
    const to = $('#bil-dest').value.trim();
    const texte = $('#bil-texte').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return toast('Indiquez l\'adresse e-mail', true);
    if (DB.settings.bilanEmail !== to) { DB.settings.bilanEmail = to; save(); }
    const sujet = `Go Moto · bilan de ${nomDuMois(d.mois)}`;
    if (typeof emailAutoPret === 'function' && emailAutoPret()) {
      toast('Envoi en cours…');
      const res = await envoyerEmailAuto({ to, subject: sujet, text: texte, ecole: { nom: DB.entreprise.nom || 'Go Moto', email: DB.entreprise.email } });
      const m = messageResultat(res, to);
      toast(m.txt, !m.ok);
      if (!m.ok) return;
    } else {
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`;
    }
    if (d.mois === moisPrecedent(todayISO().slice(0, 7))) { try { localStorage.setItem(cleBilanVu(), '1'); } catch (e) { /* */ } }
    closeModal(); render();
  },
};
