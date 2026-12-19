/* =====================================================================
   DOSSIER DE L'ÉLÈVE : la liste des pièces à fournir, cochées une à une,
   avec la photo prise à l'iPad. ✅ quand tout est là.
   Les photos ne sont PAS dans la base principale (trop lourdes) :
   - en ligne : collection Firestore « pieces » (direction seulement)
   - sur cet appareil seulement : IndexedDB
   ===================================================================== */

function agePieces(e) {
  if (!e.naissance) return null;
  const n = parseISO(e.naissance), t = new Date();
  return t.getFullYear() - n.getFullYear() - ((t.getMonth() < n.getMonth() || (t.getMonth() === n.getMonth() && t.getDate() < n.getDate())) ? 1 : 0);
}

// Pièces demandées pour CET élève (selon âge et formation)
function piecesDossier(e) {
  const age = agePieces(e);
  const f = String(e.formation || '');
  const l = [
    { cle: 'identite', ico: '🪪', nom: 'Pièce d\'identité', aide: 'Carte d\'identité ou passeport (recto / verso)' },
    { cle: 'ephoto', ico: '📸', nom: 'E-photo (code ANTS)', aide: 'Photo d\'identité avec code numérique', auto: !!e.ephotoCode, autoTxt: e.ephotoCode ? 'code ' + e.ephotoCode : '' },
    { cle: 'domicile', ico: '🏠', nom: 'Justificatif de domicile', aide: 'De moins de 6 mois' },
  ];
  if (!e.naissance || e.naissance >= '1988-01-01') l.push({ cle: 'assr', ico: '🎓', nom: 'ASSR 2 ou ASR', aide: 'Pour les élèves nés à partir de 1988' });
  if (age === null || (age >= 17 && age <= 25)) l.push({ cle: 'jdc', ico: '🎖️', nom: 'Attestation JDC / recensement', aide: 'Pour les 17 – 25 ans' });
  if (/passerelle/i.test(f)) l.push({ cle: 'permisA2', ico: '🏍️', nom: 'Permis A2 (depuis 2 ans)', aide: 'Copie du permis' });
  if (/125/.test(f)) l.push({ cle: 'permisB', ico: '🚗', nom: 'Permis B (depuis 2 ans)', aide: 'Copie du permis' });
  l.push({ cle: 'code', ico: '📝', nom: 'Code de la route (ETM)', aide: 'Se remplit seul avec la date « Code obtenu le »', auto: !!e.code, autoTxt: e.code ? 'obtenu le ' + fmtDate(e.code) : '' });
  l.push({ cle: 'neph', ico: '🔢', nom: 'Numéro NEPH', aide: 'Se remplit seul avec le N° NEPH de la fiche', auto: !!e.neph, autoTxt: e.neph || '', sansPhoto: true });
  return l;
}

const pieceOk = (e, p) => !!(p.auto || (e.dossier && e.dossier[p.cle]));

function etatDossier(e) {
  const l = piecesDossier(e);
  const ok = l.filter((p) => pieceOk(e, p)).length;
  return { ok, total: l.length, complet: ok === l.length, manque: l.filter((p) => !pieceOk(e, p)) };
}

// Tuile dans les mini-stats de la fiche
function tuileDossier(e) {
  const d = etatDossier(e);
  return `<div class="clickable" data-action="ongletFiche" data-o="dossier" title="${d.complet ? 'Toutes les pièces sont là' : 'Manque : ' + esc(d.manque.map((p) => p.nom).join(', '))}"><span>📁 Dossier</span><strong style="color:${d.complet ? 'var(--ok)' : 'var(--warn)'}">${d.complet ? 'Complet ✅' : `${d.ok} / ${d.total}`}</strong></div>`;
}

/* ---------- Rangement des photos ---------- */
const Pieces = {
  cache: new Map(), // eleveId → [{id, eleveId, cle, image, le}]
  enCours: new Set(),
  _idb: null,
  idb() {
    if (this._idb) return this._idb;
    this._idb = new Promise((ok, ko) => {
      const r = indexedDB.open('gomoto_pieces', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('pieces', { keyPath: 'id' }).createIndex('eleveId', 'eleveId');
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    });
    return this._idb;
  },
  async tx(mode, fn) {
    const db = await this.idb();
    return new Promise((ok, ko) => { const t = db.transaction('pieces', mode); const res = fn(t.objectStore('pieces')); t.oncomplete = () => ok(res && res.result); t.onerror = () => ko(t.error); });
  },
  enLigne: () => Cloud.actif && !estMoniteur(),
  async charger(eleveId) {
    let l;
    if (this.enLigne()) l = (await Cloud.fs.collection('pieces').where('eleveId', '==', eleveId).get()).docs.map((d) => Object.assign({ id: d.id }, d.data()));
    else l = await this.tx('readonly', (s) => s.index('eleveId').getAll(eleveId));
    this.cache.set(eleveId, (l || []).sort((a, b) => String(a.le).localeCompare(String(b.le))));
    return this.cache.get(eleveId);
  },
  async ajouter(doc) {
    doc.id = doc.id || `${doc.eleveId}_${doc.cle}_${uid()}`;
    if (this.enLigne()) { const { id, ...data } = doc; await Cloud.fs.collection('pieces').doc(id).set(data); }
    else await this.tx('readwrite', (s) => s.put(doc));
    const l = this.cache.get(doc.eleveId) || []; l.push(doc); this.cache.set(doc.eleveId, l);
  },
  async supprimer(eleveId, id) {
    if (this.enLigne()) await Cloud.fs.collection('pieces').doc(id).delete();
    else await this.tx('readwrite', (s) => s.delete(id));
    this.cache.set(eleveId, (this.cache.get(eleveId) || []).filter((x) => x.id !== id));
  },
};

/* ---------- Onglet « Dossier » de la fiche ---------- */
function viewDossierEleve(id) {
  const e = byId('eleves', id);
  const d = etatDossier(e);
  const photos = Pieces.cache.get(id);
  if (!photos && !Pieces.enCours.has(id)) {
    Pieces.enCours.add(id);
    recupererDepot(e).catch(() => 0).then(() => Pieces.charger(id)).catch(() => Pieces.cache.set(id, [])).finally(() => { Pieces.enCours.delete(id); render(); });
  }
  const l = piecesDossier(e);
  return `
    <div class="dos-tete ${d.complet ? 'ok' : ''}">
      <div class="dos-jauge"><i style="width:${Math.round(100 * d.ok / d.total)}%"></i></div>
      <strong>${d.complet ? '✅ Dossier complet' : `📁 ${d.ok} pièce${d.ok > 1 ? 's' : ''} sur ${d.total}`}</strong>
      ${d.complet ? '' : `<span class="muted small">Manque : ${esc(d.manque.map((p) => p.nom).join(' · '))}</span>`}
      <span class="dos-btns">${d.complet ? '' : `<button class="btn" data-action="depotLien" data-id="${id}" title="L'élève envoie lui-même ses photos depuis son téléphone">📤 Lien pour l'élève</button>`}<button class="btn dos-ants" data-action="antsPreparer" data-id="${id}">🏛️ Préparer pour l'ANTS</button></span>
    </div>
    <div class="dos-grille">
    ${l.map((p) => {
      const ok = pieceOk(e, p);
      const info = e.dossier && e.dossier[p.cle];
      const ph = (photos || []).filter((x) => x.cle === p.cle);
      return `<div class="dos-piece ${ok ? 'ok' : ''}">
        <div class="dos-haut">
          <span class="dos-ico">${p.ico}</span>
          <div class="dos-nom"><strong>${esc(p.nom)}</strong><span class="muted small">${ok ? (p.auto ? esc(p.autoTxt) : `${info.parEleve ? '📤 envoyé par l\'élève' : 'reçu'} le ${fmtDate(info.le)}`) : esc(p.aide)}</span></div>
          ${p.auto ? '<span class="dos-coche on" title="Rempli depuis la fiche">✓</span>'
            : `<button class="dos-coche ${ok ? 'on' : ''}" data-action="dosCocher" data-id="${id}" data-cle="${p.cle}" title="${ok ? 'Décocher' : 'Reçu'}" aria-label="${ok ? 'Décocher' : 'Marquer comme reçu'} : ${esc(p.nom)}">${ok ? '✓' : ''}</button>`}
        </div>
        ${p.sansPhoto ? '' : `<div class="dos-photos">
          ${photos ? ph.map((x) => `<button class="dos-mini" data-action="dosVoir" data-id="${id}" data-pid="${esc(x.id)}" title="Agrandir"><img src="${x.image}" alt="${esc(p.nom)}"></button>`).join('') : '<span class="muted small">…</span>'}
          ${ph.length < 4 ? `<label class="dos-ajout" title="Prendre en photo"><input type="file" accept="image/*" capture="environment" data-on-change="dosPhoto" data-id="${id}" data-cle="${p.cle}" hidden>📷${ph.length ? '' : ' Photo'}</label>` : ''}
        </div>`}
      </div>`;
    }).join('')}
    </div>
    <p class="small muted" style="margin-top:10px">📷 Les photos restent dans l'appli (direction seulement). ${Pieces.enLigne() ? '' : 'Mode « cet appareil » : elles sont seulement sur cet appareil.'}</p>`;
}

/* ---------- Lien pour que l'élève envoie lui-même ses documents ---------- */
const lienDepot = (jeton) => new URL('depot.html?t=' + jeton, location.href).href;

async function lienDepotEleve(id) {
  const e = byId('eleves', id);
  const a = agenceDe(e) || {};
  if (!(Cloud.actif && !Cloud.moniteur)) { toast("Le lien demande que l'appli soit connectée en ligne (compte direction).", true); return null; }
  if (e.depot && new Date(e.depot.expireLe) > new Date(Date.now() + 3 * 86400000)) return e.depot;
  const pieces = piecesDossier(e).filter((p) => !p.auto && !p.sansPhoto).map(({ cle, ico, nom, aide }) => ({ cle, ico, nom, aide: cle === 'code' ? 'Attestation de réussite à l\'examen du code' : aide }));
  try {
    if (e.depot) Cloud.supprimerDepot(e.depot.jeton).catch(() => {});
    const r = await Cloud.creerDepot({ eleveId: e.id, prenom: e.prenom || '', pieces, ecole: { nom: a.nom || '', logo: a.logo || '', couleur: a.couleur || '' } });
    e.depot = { jeton: r.jeton, expireLe: r.expireLe };
    save();
    return e.depot;
  } catch (err) {
    toast('Le lien n\'a pas pu être créé : ' + (/permission/i.test(err.message) ? 'ajoutez la règle « Documents envoyés par les élèves » dans Firebase (voir FIREBASE.md).' : err.message), true);
    return null;
  }
}

function texteDepot(e, url) {
  const a = agenceDe(e) || {};
  const manque = etatDossier(e).manque.filter((p) => !p.auto && !p.sansPhoto);
  return `Bonjour ${e.prenom || ''},\n\nPour compléter votre dossier, envoyez-nous la photo de vos documents directement depuis votre téléphone :\n${url}\n\n${manque.map((p) => `${p.ico} ${p.nom}`).join('\n')}\n\nMerci !\n${a.nom || ''}${a.tel ? ' - ' + a.tel : ''}`;
}

function ouvrirDepot(id) {
  const e = byId('eleves', id);
  const url = lienDepot(e.depot.jeton);
  const texte = texteDepot(e, url);
  const tel = e.tel || '', email = e.email || '';
  openModal({
    title: '📤 Documents : lien pour l\'élève',
    body: `
      <p><strong>${esc(eleveNom(e))}</strong> ouvre le lien sur son téléphone et prend ses documents en photo. Ils arrivent tout seuls dans son dossier ici.</p>
      <div class="lien-signature"><input id="dp-url" readonly value="${esc(url)}" aria-label="Lien d'envoi des documents"><button class="btn" data-dp="copier">📋 Copier</button></div>
      <div class="send-options" style="margin-top:10px">
        <button class="btn primary" data-dp="wa" ${tel ? '' : 'disabled title="Pas de téléphone sur la fiche"'}>🟢 Par WhatsApp</button>
        <button class="btn" data-dp="sms" ${tel ? '' : 'disabled title="Pas de téléphone sur la fiche"'}>💬 Par SMS</button>
        <button class="btn" data-dp="mail" ${email ? '' : 'disabled title="Pas d\'e-mail sur la fiche"'}>✉️ Par e-mail</button>
      </div>
      <p class="muted small" style="margin-top:10px">Valable jusqu'au ${fmtDate(e.depot.expireLe.slice(0, 10))}. L'élève ne peut que déposer : il ne voit rien d'autre.</p>`,
    foot: '<button class="btn" data-action="closeModal">Fermer</button>',
    onMount: (m) => {
      m.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-dp]'); if (!b) return;
        const k = b.dataset.dp;
        if (k === 'copier') { try { await navigator.clipboard.writeText(url); toast('Lien copié'); } catch (err) { $('#dp-url').select(); } return; }
        if (k === 'wa') window.open(`https://wa.me/${phoneIntl(tel)}?text=${encodeURIComponent(texte)}`, '_blank');
        else if (k === 'sms') window.location.href = `sms:${encodeURIComponent(tel)}${/iPhone|iPad|Mac/i.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(texte)}`;
        else if (k === 'mail') window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Vos documents - ' + ((agenceDe(e) || {}).nom || ''))}&body=${encodeURIComponent(texte)}`;
        e.depot.envoyeLe = new Date().toISOString(); save();
      });
    },
  });
}

// Range dans le dossier les photos que l'élève a envoyées par son lien
async function recupererDepot(e) {
  if (!e || !e.depot || !(Cloud.actif && !Cloud.moniteur)) return 0;
  const l = await Cloud.fichiersDepot(e.depot.jeton);
  let n = 0;
  for (const f of l) {
    if (!f.image || !f.cle) continue;
    const le = f.le && f.le.toDate ? f.le.toDate().toISOString() : new Date().toISOString();
    await Pieces.ajouter({ eleveId: e.id, cle: f.cle, image: f.image, le, parEleve: true });
    e.dossier = Object.assign({}, e.dossier);
    if (!e.dossier[f.cle]) e.dossier[f.cle] = { le: le.slice(0, 10), parEleve: true };
    await Cloud.supprimerFichierDepot(e.depot.jeton, f.id).catch(() => {});
    n++;
  }
  if (n) {
    if (new Date(e.depot.expireLe) < new Date() || etatDossier(e).complet) { Cloud.supprimerDepot(e.depot.jeton).catch(() => {}); delete e.depot; }
    save();
    toast(`📥 ${n} document${n > 1 ? 's' : ''} reçu${n > 1 ? 's' : ''} de ${e.prenom || eleveNom(e)}`);
  }
  return n;
}

// Au démarrage et quand on revient sur l'appli : on regarde les liens en cours
let DEPOTS_VU = 0;
async function recupererTousDepots() {
  if (!(Cloud.actif && !Cloud.moniteur) || Date.now() - DEPOTS_VU < 60000) return;
  DEPOTS_VU = Date.now();
  let total = 0;
  for (const e of DB.eleves.filter((x) => x.depot)) {
    try { const n = await recupererDepot(e); if (n) { total += n; Pieces.cache.delete(e.id); } } catch (err) { /* lien supprimé ou règles pas à jour */ }
  }
  if (total) render();
}
setTimeout(recupererTousDepots, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) recupererTousDepots(); });

function photoPiece(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1100 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.72, out = c.toDataURL('image/jpeg', q);
      while (out.length > 300000 && q > 0.35) { q -= 0.1; out = c.toDataURL('image/jpeg', q); } // < 300 Ko
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image illisible')); };
    img.src = url;
  });
}

const DOSSIER_ACTIONS = {
  async depotLien(d) {
    const dp = await lienDepotEleve(d.id);
    if (dp) ouvrirDepot(d.id);
  },
  dosCocher(d) {
    const e = byId('eleves', d.id);
    e.dossier = Object.assign({}, e.dossier);
    if (e.dossier[d.cle]) delete e.dossier[d.cle];
    else e.dossier[d.cle] = { le: todayISO() };
    save(); render();
  },
  async dosPhoto(d, el) {
    const f = el.files && el.files[0];
    if (!f) return;
    try {
      const image = await photoPiece(f);
      await Pieces.ajouter({ eleveId: d.id, cle: d.cle, image, le: new Date().toISOString() });
      const e = byId('eleves', d.id);
      if (!e.dossier || !e.dossier[d.cle]) { e.dossier = Object.assign({}, e.dossier, { [d.cle]: { le: todayISO() } }); save(); }
      toast('📷 Photo ajoutée');
    } catch (err) { toast('La photo n\'a pas pu être enregistrée', true); }
    render();
  },
  dosVoir(d) {
    const x = (Pieces.cache.get(d.id) || []).find((p) => p.id === d.pid);
    if (!x) return;
    const p = piecesDossier(byId('eleves', d.id)).find((q) => q.cle === x.cle);
    openModal({
      title: `${p ? p.ico + ' ' + p.nom : 'Pièce'}`,
      wide: true,
      body: `<img class="dos-grande" src="${x.image}" alt=""><p class="small muted">Ajoutée le ${new Date(x.le).toLocaleDateString('fr-FR')}</p>`,
      foot: `<button class="btn danger" data-action="dosSuppr" data-id="${d.id}" data-pid="${esc(x.id)}">🗑️ Supprimer la photo</button><span class="spacer"></span><a class="btn" href="${x.image}" download="${esc((p ? p.nom : 'piece') + '.jpg')}">⬇️ Enregistrer</a><button class="btn" data-action="closeModal">Fermer</button>`,
    });
  },
  async dosSuppr(d) {
    if (!confirm('Supprimer cette photo ?')) return;
    try { await Pieces.supprimer(d.id, d.pid); closeModal(); toast('Photo supprimée'); } catch (err) { toast('Suppression impossible (connexion ?)', true); }
    render();
  },
};

/* ---------- Préparer pour l'ANTS : tout copier-coller + les photos d'un coup ---------- */
const fichierPropre = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '');

function categorieAnts(e) {
  const f = String(e.formation || '');
  if (/passerelle/i.test(f)) return 'A';
  if (/^A2$/i.test(f.trim())) return 'A2';
  if (/^A$/i.test(f.trim())) return 'A';
  return f || '';
}

function champsAnts(e) {
  const dateFr = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
  return [
    ['Nom de naissance', String(e.nom || '').toUpperCase()],
    ['Prénom(s)', e.prenom || ''],
    ['Date de naissance', dateFr(e.naissance)],
    ['Lieu de naissance', e.lieuNaissance || ''],
    ['Adresse', e.adresse || ''],
    ['Code postal', e.cp || ''],
    ['Ville', e.ville || ''],
    ['Téléphone', String(e.tel || '').replace(/\s/g, '')],
    ['E-mail', e.email || ''],
    [/passerelle/i.test(e.formation || '') ? 'Catégorie demandée (passerelle A2 → A)' : 'Catégorie demandée', categorieAnts(e)],
    ['Code e-photo', e.ephotoCode || ''],
    ['N° NEPH', e.neph || ''],
  ];
}

async function fichiersAnts(e) {
  const photos = Pieces.cache.get(e.id) || await Pieces.charger(e.id);
  const pieces = piecesDossier(e);
  const n = {};
  return photos.map((x) => {
    const p = pieces.find((q) => q.cle === x.cle);
    n[x.cle] = (n[x.cle] || 0) + 1;
    const total = photos.filter((y) => y.cle === x.cle).length;
    const nom = `${fichierPropre(e.nom).toUpperCase()}_${fichierPropre(e.prenom)}_${fichierPropre(p ? p.nom : x.cle)}${total > 1 ? '_' + n[x.cle] : ''}.jpg`;
    const bin = atob(x.image.split(',')[1]);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { nom, u8 };
  });
}

async function openAnts(eid) {
  const e = byId('eleves', eid); if (!e) return;
  let photos = [];
  try { photos = Pieces.cache.get(eid) || await Pieces.charger(eid); } catch (err) { /* hors ligne */ }
  const champs = champsAnts(e);
  const manquent = champs.filter(([, v]) => !v).map(([l]) => l).filter((l) => l !== 'N° NEPH');
  const d = etatDossier(e);
  const partage = !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], 'x.jpg', { type: 'image/jpeg' })] }));
  openModal({
    title: `🏛️ ANTS : ${esc(eleveNom(e))}`,
    wide: true,
    body: `
      <p class="small muted" style="margin-top:0">Ouvrez la demande sur le site de l'ANTS, puis copiez chaque info d'un clic et collez-la au bon endroit.</p>
      ${manquent.length ? `<div class="alert warn small">✏️ À compléter sur la fiche : <b>${esc(manquent.join(', '))}</b> <button class="btn small" data-action="editEleve" data-id="${eid}">Compléter</button></div>` : ''}
      <div class="ants-champs">${champs.map(([l, v]) => `<div class="ants-ligne ${v ? '' : 'vide'}"><span class="ants-lbl">${esc(l)}</span><span class="ants-val">${v ? esc(v) : '—'}</span>${v ? `<button class="btn small" data-action="antsCopier" data-v="${esc(v)}" aria-label="Copier ${esc(l)}">📋 Copier</button>` : '<span></span>'}</div>`).join('')}</div>
      <div class="ants-photos">
        <div class="lbl" style="margin:14px 0 6px">📷 Pièces justificatives : ${photos.length} photo${photos.length > 1 ? 's' : ''}${d.complet ? ' · ✅ dossier complet' : ` · manque ${esc(d.manque.map((p) => p.nom).join(', '))}`}</div>
        ${photos.length ? `<div class="dos-photos">${photos.map((x) => `<img class="ants-mini" src="${x.image}" alt="">`).join('')}</div>` : '<p class="small muted">Aucune photo : prenez-les dans l\'onglet Dossier.</p>'}
      </div>`,
    foot: `${photos.length ? `<button class="btn" data-action="antsZip" data-id="${eid}">⬇️ Télécharger les photos</button>${partage ? `<button class="btn" data-action="antsPartager" data-id="${eid}" title="Enregistrer dans Fichiers, AirDrop vers le Mac…">📤 Envoyer</button>` : ''}` : ''}<span class="spacer"></span><a class="btn primary" href="https://permisdeconduire.ants.gouv.fr/" target="_blank" rel="noopener">Ouvrir l'ANTS ›</a>`,
  });
}

Object.assign(DOSSIER_ACTIONS, {
  antsPreparer(d) { openAnts(d.id); },
  antsCopier(d, el) {
    const fait = () => { const t = el.textContent; el.textContent = '✅ Copié'; el.classList.add('ok'); setTimeout(() => { el.textContent = t; el.classList.remove('ok'); }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(d.v).then(fait, () => toast('Copie impossible : sélectionnez le texte', true));
  },
  async antsZip(d) {
    const e = byId('eleves', d.id);
    const f = await fichiersAnts(e);
    downloadBlob(xlsxZip(f.map((x) => [x.nom, x.u8]), 'application/zip'), `ANTS_${fichierPropre(e.nom).toUpperCase()}_${fichierPropre(e.prenom)}.zip`);
  },
  async antsPartager(d) {
    const e = byId('eleves', d.id);
    const files = (await fichiersAnts(e)).map((x) => new File([x.u8], x.nom, { type: 'image/jpeg' }));
    try { await navigator.share({ files, title: `Pièces ANTS ${eleveNom(e)}` }); } catch (err) { /* annulé */ }
  },
});
