// Reçu de paiement (comme la carte de RDV d'AGX) : un PDF A5 prêt à envoyer
// par e-mail, SMS, WhatsApp, juste après « Encaisser ».

function buildRecuPdfModerne(p) {
  const { jsPDF } = window.jspdf;
  const e = byId('eleves', p.eleveId);
  const ec = ecoleDe(agenceDe(e));
  const pl = palette();
  const c = compteEleve(p.eleveId);
  const doc = new jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait' });
  const f = polices(doc);
  const W = 148, H = 210, M = 11, w = W - 2 * M;
  doc.setFillColor(248, 250, 252); doc.rect(0, 0, W, H, 'F');
  bandeau(doc, f, pl, ec, { W, h: 34, M });
  pastille(doc, f, W - M, 30, 'REÇU DE PAIEMENT', pl.accent, surAccent(), { taille: 7, droite: true });

  doc.setTextColor(...(pl.encre || pl.fonce)); f.bold(); doc.setFontSize(18);
  doc.text(f.t(`Merci ${e?.prenom || ''} !`), M, 50);
  f.reg(); doc.setFontSize(9); doc.setTextColor(...GRIS);
  doc.text(f.t(`Nous avons bien reçu votre paiement${e?.formation ? '  ·  ' + e.formation : ''}`), M, 56);

  // Montant
  let y = 63;
  transparent(doc, 0.08, () => { doc.setFillColor(15, 23, 42); doc.roundedRect(M + 0.4, y + 0.8, w, 34, 4, 4, 'F'); });
  doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORD); doc.roundedRect(M, y, w, 34, 4, 4, 'FD');
  doc.setFillColor(...pl.accent); doc.roundedRect(M, y, 5, 34, 2, 2, 'F'); doc.rect(M + 2.5, y, 2.5, 34, 'F');
  f.semi(); doc.setFontSize(8); doc.setTextColor(...GRIS); doc.text('MONTANT REÇU', M + 11, y + 9);
  f.bold(); doc.setFontSize(26); doc.setTextColor(...ENCRE); doc.text(f.t(eur(p.montant)), M + 11, y + 22);
  f.reg(); doc.setFontSize(8.5); doc.setTextColor(...GRIS);
  doc.text(f.t(`le ${fmtDate(p.date)}  ·  ${p.mode || ''}${p.reference ? '  ·  réf. ' + p.reference : ''}`), M + 11, y + 29);
  y += 42;

  // Pour quoi
  if (p.pour) {
    f.semi(); doc.setFontSize(8); doc.setTextColor(...GRIS); doc.text('POUR', M, y); y += 5;
    f.reg(); doc.setFontSize(9.5); doc.setTextColor(...ENCRE);
    const l = doc.splitTextToSize(f.t(p.pour), w); doc.text(l.slice(0, 5), M, y); y += Math.min(5, l.length) * 4.6 + 4;
  }

  // Le compte de l'élève
  const reste = Math.max(0, c.reste || 0, c.montantNonPaye || 0); // y compris les leçons déjà posées pas encore payées
  const lignes = [
    ...(c.forfait ? [[f.t(c.forfait.libelle || 'Forfait'), eur(c.forfait.prix)]] : []),
    ['Total déjà payé', eur(c.paye)],
  ];
  const hb = 10 + lignes.length * 6 + 12;
  doc.setFillColor(255, 255, 255); doc.setDrawColor(...BORD); doc.roundedRect(M, y, w, hb, 4, 4, 'FD');
  f.semi(); doc.setFontSize(8); doc.setTextColor(...GRIS); doc.text('VOTRE COMPTE', M + 5, y + 7);
  let yy = y + 13.5;
  f.reg(); doc.setFontSize(9.5);
  for (const [a, b] of lignes) { doc.setTextColor(...ENCRE); doc.text(a, M + 5, yy); doc.text(b, M + w - 5, yy, { align: 'right' }); yy += 6; }
  doc.setDrawColor(...BORD); doc.line(M + 5, yy - 2.5, M + w - 5, yy - 2.5);
  f.bold(); doc.setFontSize(11);
  if (reste > 0.005) { doc.setTextColor(...(pl.encre || pl.fonce)); doc.text('Reste à payer', M + 5, yy + 3.5); doc.text(f.t(eur(reste)), M + w - 5, yy + 3.5, { align: 'right' }); }
  else { doc.setTextColor(21, 128, 61); doc.text(f.t('Tout est réglé, merci !'), M + 5, yy + 3.5); }
  y += hb + 8;

  // Pied
  f.reg(); doc.setFontSize(7); doc.setTextColor(...GRIS);
  doc.text(f.t(`Reçu n° ${String(p.id).slice(-6).toUpperCase()}  ·  ${eleveNom(e)}${e?.neph ? '  ·  NEPH ' + e.neph : ''}`), M, H - 14);
  doc.text(f.t(`Établi le ${fmtDate(todayISO())} par ${ec.nom}${ec.siret ? '  ·  SIRET ' + ec.siret : ''}`), M, H - 10);
  return doc;
}
const buildRecuPdf = (p) => pourAgence(agenceDe(byId('eleves', p.eleveId)), () => buildRecuPdfModerne(p));

function openRecu(pid) {
  const p = byId('paiements', pid); if (!p) return;
  const e = byId('eleves', p.eleveId); if (!e) return;
  const ec = ecoleDe(agenceDe(e));
  const cpt = compteEleve(e.id), reste = Math.max(0, cpt.reste || 0, cpt.montantNonPaye || 0);
  const text = `Bonjour ${e.prenom || ''},\n\nNous avons bien reçu votre paiement de ${eur(p.montant)} le ${fmtDate(p.date)} (${(p.mode || '').toLowerCase()}).\n${reste > 0.005 ? `Reste à payer : ${eur(reste)}.` : 'Tout est réglé, merci !'}\n\n${ec.nom}${ec.tel ? '\n' + ec.tel : ''}`;
  openSendDialog({
    title: '🧾 Reçu de paiement',
    doc: buildRecuPdf(p),
    filename: `Recu-${fichierNom(eleveNom(e))}-${p.date}.pdf`,
    eleve: e,
    subject: `Reçu de paiement - ${ec.nom}`,
    text,
    onEnvoi: () => { p.recuEnvoye = todayISO(); save(); },
  });
}
const fichierNom = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '');

const RECU_ACTIONS = {
  recu(d) { openRecu(d.id); },
};
