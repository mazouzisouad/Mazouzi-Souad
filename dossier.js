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
    { cle: 'ephoto', ico: '📸', nom: 'E-photo (code ANTS)', aide: 'Photo d\'identité avec code numérique' },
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
    Pieces.charger(id).catch(() => Pieces.cache.set(id, [])).finally(() => { Pieces.enCours.delete(id); render(); });
  }
  const l = piecesDossier(e);
  return `
    <div class="dos-tete ${d.complet ? 'ok' : ''}">
      <div class="dos-jauge"><i style="width:${Math.round(100 * d.ok / d.total)}%"></i></div>
      <strong>${d.complet ? '✅ Dossier complet' : `📁 ${d.ok} pièce${d.ok > 1 ? 's' : ''} sur ${d.total}`}</strong>
      ${d.complet ? '' : `<span class="muted small">Manque : ${esc(d.manque.map((p) => p.nom).join(' · '))}</span>`}
    </div>
    <div class="dos-grille">
    ${l.map((p) => {
      const ok = pieceOk(e, p);
      const info = e.dossier && e.dossier[p.cle];
      const ph = (photos || []).filter((x) => x.cle === p.cle);
      return `<div class="dos-piece ${ok ? 'ok' : ''}">
        <div class="dos-haut">
          <span class="dos-ico">${p.ico}</span>
          <div class="dos-nom"><strong>${esc(p.nom)}</strong><span class="muted small">${ok ? (p.auto ? esc(p.autoTxt) : `reçu le ${fmtDate(info.le)}`) : esc(p.aide)}</span></div>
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
