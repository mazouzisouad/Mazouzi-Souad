/* =====================================================================
   PRÉ-INSCRIPTION PAR QR CODE
   Un QR code par agence, affiché à l'accueil. Le futur élève le scanne,
   remplit ses infos sur son téléphone (inscription.html) et la demande
   arrive ici : un clic et la fiche élève est créée.
   ===================================================================== */

const lienInscription = (ag) => {
  const u = new URL('inscription.html', location.href.split('#')[0].split('?')[0]);
  u.searchParams.set('ae', ag.id);
  u.searchParams.set('n', ecoleDe(ag).nom || ag.nom);
  return u.href;
};

// QR code (vendor/qrcode.js) → tableau de cases noires
function qrCases(texte) {
  const qr = qrcode(0, 'M');
  qr.addData(unescape(encodeURIComponent(texte))); // UTF-8
  qr.make();
  const n = qr.getModuleCount();
  return { n, noir: (l, c) => qr.isDark(l, c) };
}

function qrSvg(texte, taille = 220) {
  const { n, noir } = qrCases(texte);
  const m = 4; // marge blanche obligatoire
  let d = '';
  for (let l = 0; l < n; l++) for (let c = 0; c < n; c++) if (noir(l, c)) d += `M${c + m} ${l + m}h1v1h-1z`;
  return `<svg class="qr-svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" width="${taille}" height="${taille}" shape-rendering="crispEdges" role="img" aria-label="QR code de pré-inscription"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

const preinscriptions = () => (Cloud.actif && !estMoniteur() && Cloud.remote && Cloud.remote.preinscriptions) || [];

function bandeauPreinscriptions() {
  const l = preinscriptions();
  if (!l.length) return '';
  return `<div class="alert info row between" style="margin-bottom:10px"><span>📝 <b>${l.length} pré-inscription${l.length > 1 ? 's' : ''}</b> reçue${l.length > 1 ? 's' : ''} par QR code : ${l.slice(0, 3).map((p) => esc(`${p.prenom} ${p.nom}`)).join(', ')}${l.length > 3 ? '…' : ''}</span>
    <button class="btn small primary" data-action="voirPreinscriptions">Voir</button></div>`;
}

const dateDepot = (p) => {
  const t = p.creeLe && p.creeLe.toDate ? p.creeLe.toDate() : null;
  return t ? `${t.toLocaleDateString('fr-FR')} à ${String(t.getHours()).padStart(2, '0')}h${String(t.getMinutes()).padStart(2, '0')}` : '';
};

function dejaEleve(p) {
  const tel = String(p.tel || '').replace(/\D/g, '').slice(-9);
  return DB.eleves.find((e) => (tel && String(e.tel || '').replace(/\D/g, '').slice(-9) === tel)
    || (nrmTxt(e.nom) === nrmTxt(p.nom) && nrmTxt(e.prenom) === nrmTxt(p.prenom)));
}

function openPreinscriptions() {
  const l = [...preinscriptions()].sort((a, b) => ((b.creeLe && b.creeLe.seconds) || 0) - ((a.creeLe && a.creeLe.seconds) || 0));
  openModal({
    title: '📝 Pré-inscriptions reçues',
    wide: true,
    body: l.length ? `<div class="pi-liste">${l.map((p) => {
      const ag = DB.agences.find((a) => a.id === p.agenceId);
      const deja = dejaEleve(p);
      return `<div class="pi-carte">
        <div class="pi-tete"><strong>${esc(String(p.nom || '').toUpperCase())} ${esc(p.prenom)}</strong>${ag ? agenceBadge(ag) : ''}${p.formation ? `<span class="badge">${esc(p.formation)}</span>` : ''}<span class="muted small">${dateDepot(p)}</span></div>
        <div class="pi-infos">
          ${p.tel ? `<a href="tel:${esc(p.tel)}">📞 ${esc(p.tel)}</a>` : ''}
          ${p.email ? `<span>✉️ ${esc(p.email)}</span>` : ''}
          ${p.naissance ? `<span>🎂 ${fmtDate(p.naissance)}</span>` : ''}
          ${p.ville ? `<span>📍 ${esc([p.cp, p.ville].filter(Boolean).join(' '))}</span>` : ''}
          ${p.neph ? `<span>🪪 NEPH ${esc(p.neph)}</span>` : ''}
        </div>
        ${p.dispo ? `<div class="small">🕒 <b>Dispos :</b> ${esc(p.dispo)}</div>` : ''}
        ${p.message ? `<div class="small">💬 ${esc(p.message)}</div>` : ''}
        ${deja ? `<div class="alert warn small" style="margin:6px 0 0">⚠️ Ressemble à <b>${esc(deja.prenom)} ${esc(deja.nom)}</b>, déjà dans vos élèves.</div>` : ''}
        <div class="row" style="gap:6px;margin-top:8px">
          <button class="btn small primary" data-action="piCreer" data-id="${esc(p.id)}">✅ Créer la fiche</button>
          <button class="btn small ghost" data-action="piSuppr" data-id="${esc(p.id)}">🗑️ Supprimer</button>
        </div>
      </div>`;
    }).join('')}</div>` : '<p class="muted">Aucune pré-inscription en attente.</p>',
    foot: '<button class="btn" data-action="qrInscription">📱 QR code d\'inscription</button><span class="spacer"></span><button class="btn" data-action="closeModal">Fermer</button>',
  });
}

function openQrInscription(agenceId) {
  if (!Cloud.enabled) {
    openModal({ title: '📱 QR code d\'inscription', body: '<p>La pré-inscription par QR code a besoin de la synchronisation en ligne (Firebase). Elle n\'est pas disponible en mode « sur cet appareil seulement ».</p>', foot: '<button class="btn" data-action="closeModal">OK</button>' });
    return;
  }
  const ag = DB.agences.find((a) => a.id === agenceId) || DB.agences[0];
  const lien = lienInscription(ag);
  openModal({
    title: '📱 QR code d\'inscription',
    body: `
      ${DB.agences.length > 1 ? `<div class="seg pi-ag">${DB.agences.map((a) => `<button class="${a.id === ag.id ? 'on' : ''}" data-action="qrInscription" data-ag="${a.id}">${esc(a.nom)}</button>`).join('')}</div>` : ''}
      <div class="pi-qr">${qrSvg(lien, 240)}
        <p><b>Scannez-moi</b> pour vous pré-inscrire à <b>${esc(ecoleDe(ag).nom || ag.nom)}</b>.</p>
        <p class="small muted">Les demandes arrivent dans l'appli (bandeau « 📝 pré-inscription » sur le planning). Vous créez la fiche en un clic.</p>
        <input readonly value="${esc(lien)}" onclick="this.select()" class="pi-lien">
      </div>`,
    foot: `<button class="btn" data-action="qrCopier" data-lien="${esc(lien)}">🔗 Copier le lien</button><span class="spacer"></span><button class="btn" data-action="qrMontrer" data-ag="${ag.id}">📱 Montrer à l'élève</button><button class="btn primary" data-action="qrImprimer" data-ag="${ag.id}">🖨️ Imprimer</button>`,
  });
}

// Affiche A4 à poser sur le comptoir
function affichePdf(ag) {
  const { jsPDF } = window.jspdf;
  const pl = palette();
  const ec = ecoleDe(ag);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const f = polices(doc);
  const W = 210, H = 297;
  doc.setFillColor(...pl.fonce); doc.rect(0, 0, W, 62, 'F');
  doc.setFillColor(...pl.accent); doc.rect(0, 62, W, 3, 'F');
  if (ec.logo) logoPdf(doc, ec.logo, W / 2 - 25, 8, 50, 18, { fond: true });
  doc.setTextColor(255, 255, 255);
  f.bold(); doc.setFontSize(30); doc.text(f.t('Inscrivez-vous'), W / 2, ec.logo ? 40 : 32, { align: 'center' });
  f.reg(); doc.setFontSize(15); doc.text(f.t('au permis moto en 2 minutes'), W / 2, ec.logo ? 50 : 44, { align: 'center' });
  // QR
  const { n, noir } = qrCases(lienInscription(ag));
  const taille = 120, x0 = (W - taille) / 2, y0 = 84, c = taille / n;
  doc.setDrawColor(...pl.accent); doc.setLineWidth(1.2); doc.roundedRect(x0 - 8, y0 - 8, taille + 16, taille + 16, 6, 6, 'S');
  doc.setFillColor(0, 0, 0);
  for (let l = 0; l < n; l++) for (let k = 0; k < n; k++) if (noir(l, k)) doc.rect(x0 + k * c, y0 + l * c, c + 0.02, c + 0.02, 'F');
  doc.setTextColor(...ENCRE);
  f.bold(); doc.setFontSize(22); doc.text(f.t('Scannez avec votre téléphone'), W / 2, 232, { align: 'center' });
  f.reg(); doc.setFontSize(13); doc.setTextColor(...GRIS);
  doc.text(f.t('Ouvrez l\'appareil photo, visez le code, remplissez vos infos.'), W / 2, 242, { align: 'center' });
  doc.text(f.t('Nous vous rappelons très vite !'), W / 2, 249, { align: 'center' });
  doc.setFillColor(...GRIS_CLAIR); doc.rect(0, H - 26, W, 26, 'F');
  f.semi(); doc.setFontSize(13); doc.setTextColor(...ENCRE);
  doc.text(f.t(ec.nom || ag.nom), W / 2, H - 15, { align: 'center' });
  f.reg(); doc.setFontSize(10); doc.setTextColor(...GRIS);
  doc.text(f.t([[ec.adresse, [ec.cp, ec.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), ec.tel].filter(Boolean).join('  ·  ')), W / 2, H - 8, { align: 'center' });
  return doc;
}

const PREINSC_ACTIONS = {
  voirPreinscriptions() { openPreinscriptions(); },
  qrInscription(d) { openQrInscription(d.ag); },
  qrCopier(d) {
    (navigator.clipboard ? navigator.clipboard.writeText(d.lien) : Promise.reject())
      .then(() => toast('🔗 Lien copié'), () => toast('Copiez le lien affiché sous le QR code', true));
  },
  // Grand QR code à l'écran, pour que l'élève le scanne directement sur l'iPad
  qrMontrer(d) {
    const ag = DB.agences.find((a) => a.id === d.ag) || DB.agences[0];
    const ec = ecoleDe(ag);
    const div = document.createElement('div');
    div.className = 'qr-plein';
    div.innerHTML = `<div class="qr-plein-in">
        <h2>📱 Scannez avec votre téléphone</h2>
        <p>Ouvrez l'appareil photo et visez le code</p>
        ${qrSvg(lienInscription(ag), 600)}
        <p><b>${esc(ec.nom || ag.nom)}</b></p>
        <button class="btn" type="button">✕ Fermer</button></div>`;
    div.addEventListener('click', () => div.remove());
    document.body.appendChild(div);
  },
  // Impression directe (iPad : AirPrint) d'une affiche avec le QR code
  qrImprimer(d) {
    const ag = DB.agences.find((a) => a.id === d.ag) || DB.agences[0];
    const ec = ecoleDe(ag);
    document.getElementById('qr-print')?.remove();
    const div = document.createElement('div');
    div.id = 'qr-print';
    div.innerHTML = `<div class="qp-tete">${ec.logo ? `<img src="${ec.logo}" alt="">` : ''}<h1>Inscrivez-vous</h1><p>au permis moto en 2 minutes</p></div>
      <div class="qp-qr">${qrSvg(lienInscription(ag), 420)}</div>
      <h2>Scannez avec votre téléphone</h2>
      <p class="qp-aide">Ouvrez l'appareil photo, visez le code, remplissez vos infos.<br>Nous vous rappelons très vite !</p>
      <div class="qp-pied"><b>${esc(ec.nom || ag.nom)}</b><br>${esc([[ec.adresse, [ec.cp, ec.ville].filter(Boolean).join(' ')].filter(Boolean).join(', '), ec.tel].filter(Boolean).join(' · '))}</div>`;
    document.body.appendChild(div);
    document.body.classList.add('impression-qr');
    const fin = () => { document.body.classList.remove('impression-qr'); div.remove(); window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    setTimeout(() => window.print(), 50);
  },
  qrAffiche(d) {
    const ag = DB.agences.find((a) => a.id === d.ag) || DB.agences[0];
    window.open(URL.createObjectURL(affichePdf(ag).output('blob')), '_blank');
  },
  piCreer(d) {
    const p = preinscriptions().find((x) => x.id === d.id);
    if (!p) return;
    const notes = [p.dispo && `Dispos : ${p.dispo}`, p.message && `Message : ${p.message}`, `Pré-inscrit par QR code${dateDepot(p) ? ' le ' + dateDepot(p) : ''}`].filter(Boolean).join('\n');
    const brouillon = {
      nom: p.nom || '', prenom: p.prenom || '', tel: p.tel || '', email: p.email || '',
      adresse: p.adresse || '', cp: p.cp || '', ville: p.ville || '', naissance: p.naissance || '', neph: p.neph || '',
      agenceId: DB.agences.some((a) => a.id === p.agenceId) ? p.agenceId : DB.agences[0].id,
      formation: FORMATIONS.includes(p.formation) ? p.formation : undefined,
      parrainId: parrainDuMessage(p.message),
      notes,
    };
    closeModal();
    openEleve(brouillon, {
      onSaved: (e) => {
        Cloud.supprimerPreinscription(p.id).catch(() => toast('La demande n\'a pas pu être retirée de la liste', true));
        go('eleves', { eleveOuvert: e.id, ongletFiche: 'lecons' });
        setTimeout(() => proposerBienvenue(e.id), 400);
      },
    });
  },
  piSuppr(d) {
    const p = preinscriptions().find((x) => x.id === d.id);
    if (!p || !confirm(`Supprimer la pré-inscription de ${p.prenom} ${p.nom} ?`)) return;
    Cloud.supprimerPreinscription(p.id).then(() => { toast('Pré-inscription supprimée'); }, () => toast('Suppression impossible (connexion ?)', true));
  },
};

Cloud.onPreinscription = () => {
  render();
  if (document.querySelector('.pi-liste')) openPreinscriptions(); // liste ouverte : on la rafraîchit
};
