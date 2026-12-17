/* =====================================================================
   MESSAGE À TOUS LES ÉLÈVES
   Une info pour tout le monde (fermeture, piste fermée, météo…) :
   on choisit qui, on écrit une fois, et chaque élève reçoit SON message
   (« Bonjour Lina, … »). Jamais de SMS groupé : personne ne voit le
   numéro des autres.
   ===================================================================== */

const UI_ANN = { agence: '', qui: 'cours', date: '', texte: '' };

const MODELES_ANN = {
  fermeture: { lbl: '🔒 Fermeture', txt: 'L\'auto-école sera fermée le [date]. Les leçons reprendront normalement le [date].\nBonne journée !' },
  piste: { lbl: '🚧 Piste fermée', txt: 'La piste sera fermée le [date] : les leçons plateau de ce jour-là sont décalées. Nous vous recontactons pour trouver un nouveau créneau.' },
  meteo: { lbl: '🌧️ Météo', txt: 'En raison de la météo, les leçons du [date] sont annulées par sécurité. Nous vous recontactons pour les replacer.' },
  libre: { lbl: '✏️ Libre', txt: '' },
};

function destinatairesAnn() {
  const auj = todayISO();
  return DB.eleves.filter((e) => e.statut === 'en_cours' && (!UI_ANN.agence || e.agenceId === UI_ANN.agence) && (typeof actifDepuis !== 'function' || actifDepuis(e)))
    .filter((e) => {
      if (UI_ANN.qui === 'avenir') return DB.seances.some((s) => s.date >= auj && !s.annule && s.eleves.some((q) => q.eleveId === e.id && q.statut === 'prevu'));
      if (UI_ANN.qui === 'jour') return !!UI_ANN.date && DB.seances.some((s) => s.date === UI_ANN.date && !s.annule && s.eleves.some((q) => q.eleveId === e.id && q.statut !== 'excuse'));
      return true;
    })
    .sort(triNom);
}

const texteAnnPour = (e, texte) => `Bonjour ${e.prenom || ''},\n\n${texte.trim()}\n\n${ecoleDe(agenceDe(e)).nom || ''}`.replace(/\n{3,}/g, '\n\n').trim();

function openAnnonce() {
  const l = destinatairesAnn();
  const sansContact = l.filter((e) => !e.tel && !e.email).length;
  openModal({
    title: '📢 Message à tous les élèves',
    wide: true,
    body: `
      <div class="ann-etape"><b>1. Qui ?</b>
        ${DB.agences.length > 1 ? `<div class="seg">${[{ id: '', nom: 'Toutes les auto-écoles' }, ...DB.agences].map((a) => `<button class="${UI_ANN.agence === a.id ? 'on' : ''}" data-action="annChoix" data-k="agence" data-v="${a.id}">${esc(a.nom)}</button>`).join('')}</div>` : ''}
        <div class="seg">${[['cours', 'Tous les élèves en cours'], ['avenir', 'Ceux qui ont une leçon prévue'], ['jour', 'Ceux qui ont une leçon le…']].map(([k, t]) => `<button class="${UI_ANN.qui === k ? 'on' : ''}" data-action="annChoix" data-k="qui" data-v="${k}">${t}</button>`).join('')}</div>
        ${UI_ANN.qui === 'jour' ? `<input type="date" value="${UI_ANN.date}" data-on-change="annDate" style="width:auto">` : ''}
        <div class="ann-qui"><b>${l.length}</b> élève${l.length > 1 ? 's' : ''}${sansContact ? ` · <span class="txt-bad">${sansContact} sans téléphone ni e-mail</span>` : ''}
          ${l.length ? `<details><summary class="small muted">Voir la liste</summary><div class="small">${l.map((e) => esc(eleveNom(e))).join(' · ')}</div></details>` : ''}</div>
      </div>
      <div class="ann-etape"><b>2. Le message</b>
        <div class="ann-modeles">${Object.entries(MODELES_ANN).map(([k, m]) => `<button class="btn small" data-action="annModele" data-k="${k}">${m.lbl}</button>`).join('')}</div>
        <textarea id="ann-texte" placeholder="Écrivez votre message…" style="min-height:120px" data-on-input="annTexte">${esc(UI_ANN.texte)}</textarea>
        <div class="small muted">Chaque élève reçoit : « Bonjour <i>son prénom</i>, … » et le nom de l'auto-école à la fin.</div>
      </div>`,
    foot: `<button class="btn" data-action="closeModal">Annuler</button><span class="spacer"></span><button class="btn primary" data-action="annEnvoyer" ${l.length ? '' : 'disabled'}>📣 Envoyer à ${l.length} élève${l.length > 1 ? 's' : ''}</button>`,
  });
}

/* ---------- Envoi : e-mails tout seuls, puis SMS un par un ---------- */
const FILE_ANN = { items: [], i: 0, mails: 0, sans: [], texte: '' };

function afficherFileAnn() {
  const F = FILE_ANN, it = F.items[F.i];
  if (!it) {
    return openModal({
      title: '✅ Message envoyé',
      body: `<p style="font-size:16px">${F.mails ? `📧 <b>${F.mails}</b> e-mail${F.mails > 1 ? 's' : ''} envoyé${F.mails > 1 ? 's' : ''}<br>` : ''}${F.items.length ? `💬 <b>${F.items.length}</b> SMS préparé${F.items.length > 1 ? 's' : ''}` : ''}</p>
        ${F.sans.length ? `<div class="alert warn">Sans téléphone ni e-mail (à prévenir autrement) : ${F.sans.map((e) => `<b>${esc(eleveNom(e))}</b>`).join(', ')}</div>` : ''}`,
      foot: '<button class="btn primary" data-action="closeModal">Terminé</button>',
    });
  }
  const e = it.e;
  openModal({
    title: `💬 SMS ${F.i + 1} / ${F.items.length}`,
    body: `${F.mails ? `<div class="alert info small">📧 ${F.mails} e-mail${F.mails > 1 ? 's' : ''} déjà envoyé${F.mails > 1 ? 's' : ''} automatiquement.</div>` : ''}
      <div class="file-sms">
        <div class="file-sms-qui"><strong>${esc(eleveNom(e))}</strong> ${agenceBadge(agenceDe(e))}<div class="small muted">${esc(e.tel)}</div></div>
        <textarea id="ann-file-msg" style="min-height:150px">${esc(texteAnnPour(e, F.texte))}</textarea>
        <div class="row" style="gap:6px">
          <button class="btn primary file-sms-go" style="flex:1" data-action="annFileEnvoyer" data-via="sms">💬 Ouvrir le SMS → puis élève suivant</button>
          <button class="btn file-sms-go" data-action="annFileEnvoyer" data-via="wa">🟢 WhatsApp</button>
        </div>
        <div class="row between" style="margin-top:6px"><button class="btn small ghost" data-action="annFilePasser">Passer cet élève</button><span class="small muted">Après l'envoi, revenez sur Go Moto : le suivant est prêt.</span></div>
      </div>`,
    foot: '<button class="btn" data-action="closeModal">Arrêter</button>',
  });
}

const ANNONCE_ACTIONS = {
  annonce() { openAnnonce(); },
  annChoix(d) { UI_ANN.texte = $('#ann-texte')?.value ?? UI_ANN.texte; UI_ANN[d.k] = d.v; if (d.k === 'qui' && d.v === 'jour' && !UI_ANN.date) UI_ANN.date = addDays(todayISO(), 1); openAnnonce(); },
  annDate(d, el) { UI_ANN.texte = $('#ann-texte')?.value ?? UI_ANN.texte; UI_ANN.date = el.value; openAnnonce(); },
  annTexte(d, el) { UI_ANN.texte = el.value; },
  annModele(d) {
    const t = $('#ann-texte');
    UI_ANN.texte = MODELES_ANN[d.k].txt;
    t.value = UI_ANN.texte; t.focus();
    const m = /\[[^\]]*\]/.exec(t.value); if (m) t.setSelectionRange(m.index, m.index + m[0].length); // on se place sur le premier [date] à remplir
  },
  async annEnvoyer() {
    const texte = ($('#ann-texte')?.value || '').trim();
    if (!texte) return toast('Écrivez le message', true);
    if (/\[[^\]]*\]/.test(texte)) { if (!confirm('Il reste des [date] à compléter dans le message. Envoyer quand même ?')) return; }
    UI_ANN.texte = texte;
    const l = destinatairesAnn();
    const auto = typeof emailAutoPret === 'function' && emailAutoPret();
    const F = Object.assign(FILE_ANN, { items: [], i: 0, mails: 0, sans: [], texte });
    const parMail = auto ? l.filter((e) => e.email) : [];
    for (const e of l.filter((x) => !parMail.includes(x))) { if (e.tel) F.items.push({ e }); else F.sans.push(e); }
    if (!confirm(`Envoyer ce message à ${l.length} élève(s) ?${parMail.length ? `\n📧 ${parMail.length} par e-mail (envoyé tout seul)` : ''}${F.items.length ? `\n💬 ${F.items.length} par SMS ou WhatsApp (un appui par élève)` : ''}`)) return;
    if (parMail.length) {
      toast('📧 Envoi des e-mails…');
      for (const e of parMail) {
        const ec = ecoleDe(agenceDe(e));
        const res = await envoyerEmailAuto({ to: e.email, subject: `${ec.nom || 'Auto-école'} : information`, text: texteAnnPour(e, texte), ecole: ec });
        if (res.etat === 'erreur') { if (e.tel) F.items.push({ e }); else F.sans.push(e); continue; }
        F.mails++;
      }
    }
    afficherFileAnn();
  },
  annFileEnvoyer(d) {
    const F = FILE_ANN, it = F.items[F.i]; if (!it) return;
    const msg = $('#ann-file-msg').value;
    F.i++;
    if (d.via === 'wa') window.open(`https://wa.me/${phoneIntl(it.e.tel)}?text=${encodeURIComponent(msg)}`, '_blank');
    else window.location.href = `sms:${encodeURIComponent(it.e.tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(msg)}`;
    setTimeout(afficherFileAnn, 600);
  },
  annFilePasser() { FILE_ANN.i++; afficherFileAnn(); },
};
