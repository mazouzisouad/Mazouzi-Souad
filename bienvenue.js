/* =====================================================================
   BIENVENUE + PARRAINAGE
   - Nouvel élève : un message de bienvenue prêt à envoyer (adresse, équipement,
     documents à envoyer en photo, lien de parrainage).
   - Parrainage : l'élève envoie son lien à un ami ; quand l'ami s'inscrit,
     le parrain gagne 1 h de moto offerte, comptée toute seule dans son compte.
   ===================================================================== */
'use strict';

const PARRAINAGE_HEURES = 1;

// Filleuls d'un élève (élèves inscrits grâce à lui)
const filleulsDe = (eid) => DB.eleves.filter((x) => x.parrainId === eid && x.id !== eid);
// parrainage + heures offertes à la main (fiche élève › Modifier › 🎁 Heures offertes)
const heuresOffertesDe = (eid) => filleulsDe(eid).length * PARRAINAGE_HEURES + (Number(byId('eleves', eid)?.heuresCadeau) || 0);

function lienParrainage(e) {
  const ag = agenceDe(e) || DB.agences[0];
  if (!ag) return '';
  const u = new URL(lienInscription(ag));
  u.searchParams.set('p', e.id);
  u.searchParams.set('pn', `${e.prenom || ''} ${(e.nom || '').slice(0, 1)}.`.trim());
  return u.href;
}

// Pré-inscription venue d'un lien de parrainage : « … [id] » à la fin du message
const parrainDuMessage = (msg) => { const m = /\[([\w-]{2,40})\]\s*$/.exec(String(msg || '')); return m && byId('eleves', m[1]) ? m[1] : ''; };

function texteBienvenue(e, urlDocs) {
  const ec = ecoleDe(agenceDe(e));
  const adresse = [ec.adresse, [ec.cp, ec.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const docs = etatDossier(e).manque.filter((p) => !p.auto && !p.sansPhoto);
  const lp = lienParrainage(e);
  return `Bienvenue chez ${ec.nom}, ${e.prenom || ''} ! 🏍️

${adresse ? `📍 Où nous trouver : ${adresse}\n` : ''}${ec.tel ? `📞 ${ec.tel}\n` : ''}
🧥 Équipement obligatoire à chaque leçon :
${liste(rappelCfg().equipement)}
${docs.length ? `
📄 Documents à nous envoyer :
${docs.map((p) => `- ${p.nom}`).join('\n')}${urlDocs ? `\n👉 En photo, directement ici : ${urlDocs}` : ''}
` : ''}${lp ? `
🤝 Un ami veut passer son permis moto ? Envoyez-lui ce lien : ${lp}
Quand il s'inscrit, vous gagnez ${PARRAINAGE_HEURES} h de moto offerte !
` : ''}
À très vite sur la piste !
${ec.nom}`;
}

async function proposerBienvenue(eid) {
  const e = byId('eleves', eid);
  if (!e || estMoniteur() || (!e.tel && !e.email)) return;
  let urlDocs = '';
  if (Cloud.actif && !Cloud.moniteur && etatDossier(e).manque.some((p) => !p.auto && !p.sansPhoto)) {
    try {
      const pieces = piecesDossier(e).filter((p) => !p.auto && !p.sansPhoto).map(({ cle, ico, nom, aide }) => ({ cle, ico, nom, aide: cle === 'code' ? 'Attestation de réussite à l\'examen du code' : aide }));
      if (!(e.depot && new Date(e.depot.expireLe) > new Date())) {
        const a = agenceDe(e) || {};
        const r = await Cloud.creerDepot({ eleveId: e.id, prenom: e.prenom || '', pieces, ecole: { nom: a.nom || '', logo: a.logo || '', couleur: a.couleur || '' } });
        e.depot = { jeton: r.jeton, expireLe: r.expireLe }; save();
      }
      urlDocs = lienDepot(e.depot.jeton);
    } catch (err) { /* règle Firebase pas encore ajoutée : message sans le lien */ }
  }
  const texte = texteBienvenue(e, urlDocs);
  const tel = e.tel || '', email = e.email || '';
  const ec = ecoleDe(agenceDe(e));
  openModal({
    title: `👋 Bienvenue à ${esc(e.prenom || eleveNom(e))} !`,
    body: `
      <p style="margin-top:0">Envoyez-lui le message de bienvenue : adresse, équipement${urlDocs ? ', lien pour envoyer ses documents' : ', documents'} et lien de parrainage.</p>
      <div class="send-options">
        <button class="btn primary" data-bv="wa" ${tel ? '' : 'disabled'}>🟢 WhatsApp</button>
        <button class="btn" data-bv="sms" ${tel ? '' : 'disabled'}>💬 SMS</button>
        <button class="btn" data-bv="mail" ${email ? '' : 'disabled'}>✉️ E-mail</button>
      </div>
      <details class="small" style="margin-top:8px"><summary class="muted">Voir le message</summary><div class="feli-apercu">${esc(texte).replace(/\n/g, '<br>')}</div></details>`,
    foot: '<button class="btn" data-action="closeModal">Plus tard</button>',
    onMount: (m) => {
      m.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-bv]'); if (!b) return;
        const k = b.dataset.bv;
        e.bienvenue = { le: todayISO(), via: k }; save();
        if (k === 'wa') window.open(`https://wa.me/${phoneIntl(tel)}?text=${encodeURIComponent(texte)}`, '_blank');
        else if (k === 'sms') window.location.href = `sms:${encodeURIComponent(tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(texte)}`;
        else if (k === 'mail') {
          const sujet = `Bienvenue chez ${ec.nom} !`;
          if (typeof emailAutoPret === 'function' && emailAutoPret()) {
            toast('Envoi…');
            const r = await envoyerEmailAuto({ to: email, subject: sujet, text: texte, ecole: ec });
            if (r.etat === 'erreur') return toast('E-mail non envoyé : ' + r.erreur, true);
            toast('✉️ Message de bienvenue envoyé');
          } else window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`;
        }
        closeModal();
      });
    },
  });
}

// Nouvel élève parrainé : on le dit tout de suite
function annoncerParrainage(e) {
  const p = e && e.parrainId && byId('eleves', e.parrainId);
  if (p) toast(`🎁 ${PARRAINAGE_HEURES} h offerte à ${eleveNom(p)} (parrainage)`);
}
