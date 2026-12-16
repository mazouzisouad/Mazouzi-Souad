/* =====================================================================
   FÉLICITATIONS + AVIS GOOGLE — quand un élève est admis à l'examen circulation
   L'appli propose tout de suite d'envoyer un message de félicitations avec le lien
   « laisser un avis » de son auto-école (réglé dans Paramètres → l'auto-école).
   ===================================================================== */
'use strict';

const lienAvis = (e) => { const a = agenceDe(e); return (a && a.avisGoogle) || DB.entreprise.avisGoogle || ''; };

function texteFelicitations(e) {
  const ec = ecoleDe(agenceDe(e)); const lien = lienAvis(e);
  return `Félicitations ${e.prenom} pour votre permis moto ! 🏍️🎉\n\nToute l'équipe de ${ec.nom} est fière de vous.`
    + (lien ? `\n\nSi vous avez aimé votre formation, laissez-nous un petit avis, ça nous aide beaucoup (1 minute) :\n${lien}` : '')
    + '\n\nBonne route, et roulez prudemment !';
}

// Admis à la circulation : permis obtenu + proposition de félicitations
function apresAdmisCirculation(eleveIds) {
  const recus = eleveIds.map((id) => byId('eleves', id)).filter(Boolean);
  if (!recus.length) return;
  if (estMoniteur()) return toast(`🎉 Permis obtenu : ${recus.map(eleveNom).join(', ')}`);
  for (const e of recus) e.statut = 'obtenu';
  save();
  setTimeout(() => openFelicitations(recus.map((e) => e.id)), 350);
}

function ligneFelicitation(e) {
  const fait = e.avisDemande;
  return `<div class="feli-l ${fait ? 'fait' : ''}" data-eid="${e.id}">
    <div class="feli-nom"><b>🎉 ${esc(eleveNom(e))}</b>${fait ? `<span class="small txt-ok">✔ envoyé le ${fmtDate(fait.le)} (${esc(fait.via)})</span>` : ''}</div>
    <div class="feli-btns">
      ${e.tel ? `<button class="btn small" data-action="feliEnvoyer" data-id="${e.id}" data-via="sms">💬 SMS</button><button class="btn small" data-action="feliEnvoyer" data-id="${e.id}" data-via="wa">🟢 WhatsApp</button>` : ''}
      ${e.email ? `<button class="btn small" data-action="feliEnvoyer" data-id="${e.id}" data-via="mail">✉️ E-mail</button>` : ''}
      ${!e.tel && !e.email ? '<span class="small muted">pas de téléphone ni d\'e-mail</span>' : ''}
    </div></div>`;
}

function openFelicitations(ids) {
  const eleves = ids.map((id) => byId('eleves', id)).filter(Boolean);
  if (!eleves.length) return;
  const sansLien = [...new Set(eleves.filter((e) => !lienAvis(e)).map((e) => agenceDe(e)).filter(Boolean))];
  openModal({
    title: `🎉 Permis obtenu${eleves.length > 1 ? ` (${eleves.length})` : ''} !`,
    body: `<div class="feli-ban">🏆</div>
      <p style="margin-top:0">Envoyez-lui vos félicitations, avec le lien pour <b>laisser un avis Google</b>. C'est le meilleur moment : il est content !</p>
      ${sansLien.map((a) => `<div class="alert warn feli-lien"><b>⭐ Lien d'avis Google de ${esc(a.nom)}</b> (à coller une seule fois) :
        <div class="row" style="margin-top:6px;gap:6px"><input type="url" id="avis-${a.id}" placeholder="https://g.page/r/…/review" style="flex:1"><button class="btn small primary" data-action="feliLien" data-id="${a.id}">OK</button></div>
        <span class="small">Dans Google Maps ou votre fiche Google : « Demander des avis » → copier le lien.</span></div>`).join('')}
      <div id="feli-liste">${eleves.map(ligneFelicitation).join('')}</div>
      <details class="small" style="margin-top:8px"><summary class="muted">Voir le message</summary><div class="feli-apercu">${esc(texteFelicitations(eleves[0])).replace(/\n/g, '<br>')}</div></details>`,
    foot: `<button class="btn" data-action="closeModal">Plus tard</button>`,
  });
  UI_FELI.ids = ids;
}
const UI_FELI = { ids: [] };

const FELICITATIONS_ACTIONS = {
  feliLien(d) {
    const a = byId('agences', d.id); const v = ($(`#avis-${d.id}`)?.value || '').trim();
    if (!/^https?:\/\//i.test(v)) return toast('Collez le lien complet (il commence par https://)', true);
    a.avisGoogle = v; save(); toast('⭐ Lien enregistré pour ' + a.nom);
    openFelicitations(UI_FELI.ids);
  },
  async feliEnvoyer(d) {
    const e = byId('eleves', d.id); if (!e) return;
    const msg = texteFelicitations(e);
    const noter = (via) => { e.avisDemande = { le: todayISO(), via }; save(); const l = $(`.feli-l[data-eid="${e.id}"]`); if (l) l.outerHTML = ligneFelicitation(e); };
    if (d.via === 'sms') { noter('SMS'); window.location.href = `sms:${encodeURIComponent(e.tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(msg)}`; return; }
    if (d.via === 'wa') { noter('WhatsApp'); window.open(`https://wa.me/${phoneIntl(e.tel)}?text=${encodeURIComponent(msg)}`, '_blank'); return; }
    const ec = ecoleDe(agenceDe(e));
    const sujet = `🎉 Félicitations pour votre permis moto ! - ${ec.nom}`;
    if (typeof emailAutoPret === 'function' && emailAutoPret()) {
      toast('Envoi…');
      const r = await envoyerEmailAuto({ to: e.email, subject: sujet, text: msg, ecole: ec });
      if (r.etat === 'erreur') return toast('E-mail non envoyé : ' + r.erreur, true);
      noter('e-mail'); toast('✉️ Félicitations envoyées');
    } else {
      noter('e-mail');
      window.location.href = `mailto:${encodeURIComponent(e.email)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(msg)}`;
    }
  },
  feliOuvrir(d) { openFelicitations([d.id]); },
};
