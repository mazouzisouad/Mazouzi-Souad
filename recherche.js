/* =====================================================================
   RECHERCHE RAPIDE — une barre en haut, sur tous les écrans
   Nom, prénom, téléphone, n° NEPH, e-mail → la fiche de l'élève en un clic.
   Aussi : moniteurs, motos (nom ou plaque). Raccourci : touche « / » ou Ctrl+K.
   ===================================================================== */
'use strict';

const RG = { sel: 0, res: [] };
const rgChiffres = (t) => String(t || '').replace(/\D/g, '');

function chercherPartout(q) {
  const n = nrmTxt(q); const c = rgChiffres(q);
  if (n.length < 2 && c.length < 3) return [];
  const mots = n.split(/\s+/).filter(Boolean);
  const out = [];
  for (const e of DB.eleves) {
    const nom = nrmTxt(`${e.prenom} ${e.nom}`);
    const okNom = mots.every((m) => nom.includes(m));
    const okTel = c.length >= 3 && (rgChiffres(e.tel).includes(c) || rgChiffres(e.tel).replace(/^33/, '0').includes(c));
    const okNeph = c.length >= 4 && rgChiffres(e.neph).includes(c);
    const okMail = n.includes('@') || n.length >= 4 ? nrmTxt(e.email).includes(n) : false;
    if (okNom || okTel || okNeph || okMail) {
      const debut = mots.length && nrmTxt(e.nom).startsWith(mots[0]) || nrmTxt(e.prenom).startsWith(mots[0] || '¤');
      out.push({ k: 'eleve', id: e.id, score: (okNom ? 2 : 1) + (debut ? 2 : 0) + (e.statut === 'en_cours' ? 1 : 0), e, pourquoi: okTel && !okNom ? '📞' : okNeph && !okNom ? 'NEPH' : okMail && !okNom ? '✉️' : '' });
    }
  }
  for (const m of DB.moniteurs) if (mots.length && mots.every((x) => nrmTxt(moniteurNom(m)).includes(x))) out.push({ k: 'moniteur', id: m.id, score: 1, m });
  for (const m of (DB.motos || [])) if (n.length >= 2 && (nrmTxt(nomMoto(m)).includes(n) || nrmTxt(m.plaque).replace(/[^a-z0-9]/g, '').includes(n.replace(/[^a-z0-9]/g, '')))) out.push({ k: 'moto', id: m.id, score: 1, m });
  return out.sort((a, b) => b.score - a.score || (a.e && b.e ? eleveNom(a.e).localeCompare(eleveNom(b.e)) : 0)).slice(0, 10);
}

function ligneResultat(r, i) {
  const on = i === RG.sel ? 'on' : '';
  if (r.k === 'eleve') {
    const e = r.e; const a = agenceDe(e);
    const proch = rdvAVenir(e.id)[0];
    // raccourcis : planifier, appeler, WhatsApp
    const act = `<span class="rg-act"><button type="button" data-rgplan="${e.id}" title="Planifier ${esc(e.prenom || '')}">📅</button>${e.tel ? `<a href="tel:${esc(e.tel)}" data-rgact title="Appeler">📞</a><a href="https://wa.me/${phoneIntl(e.tel)}" target="_blank" rel="noopener" data-rgact title="WhatsApp">🟢</a>` : ''}</span>`;
    return `<div class="rg-ligne ${on}"><button class="rg-l ${on}" data-rg="${i}"><span class="rg-ico">👤</span><span class="rg-t"><b>${esc(e.prenom)} ${esc((e.nom || '').toUpperCase())}</b>
      <small>${a ? esc(a.nom) : ''}${e.tel ? ' · ' + esc(e.tel) : ''}${e.statut === 'obtenu' ? ' · 🏆 permis' : e.statut !== 'en_cours' ? ' · ' + esc(STATUTS_ELEVE[e.statut] || '') : ''}${proch ? ` · prochain RDV ${fmtDate(proch.date)}` : ''}</small></span>${r.pourquoi ? `<span class="rg-p">${r.pourquoi}</span>` : ''}</button>${act}</div>`;
  }
  if (r.k === 'moniteur') return `<button class="rg-l ${on}" data-rg="${i}"><span class="rg-ico">🧑‍🏫</span><span class="rg-t"><b>${esc(moniteurNom(r.m))}</b><small>moniteur</small></span></button>`;
  return `<button class="rg-l ${on}" data-rg="${i}"><span class="rg-ico">🏍️</span><span class="rg-t"><b>${esc(nomMoto(r.m))}</b><small>${esc(fmtPlaque(r.m.plaque))}</small></span></button>`;
}

function afficherRecherche() {
  const box = $('#rg-res'); const q = $('#rg').value;
  RG.res = chercherPartout(q); RG.sel = 0;
  if (!q.trim()) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = RG.res.length ? RG.res.map(ligneResultat).join('') : `<div class="rg-vide">Rien trouvé pour « ${esc(q)} »</div>`;
  placerRecherche(box);
}

// la liste reste toujours entière à l'écran (iPad : la barre est à gauche)
function placerRecherche(box) {
  box.style.transform = '';
  const r = box.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  const dx = r.left < 8 ? 8 - r.left : r.right > vw - 8 ? vw - 8 - r.right : 0;
  if (dx) box.style.transform = `translateX(${Math.round(dx)}px)`;
}

function ouvrirResultat(r) {
  if (!r) return;
  fermerRecherche(true);
  if (typeof closeModal === 'function' && $('#modal-root').innerHTML) closeModal();
  if (r.k === 'eleve') go('eleves', { eleveOuvert: r.id, ongletFiche: 'lecons' });
  else if (r.k === 'moniteur') { go('moniteurs'); if (ACTIONS.editMoniteur) ACTIONS.editMoniteur({ id: r.id }); }
  else { go('motos'); ACTIONS.ficheMoto({ id: r.id }); }
}

function fermerRecherche(vider) {
  const box = $('#rg-res'); if (box) { box.hidden = true; box.innerHTML = ''; }
  const i = $('#rg'); if (i && vider) { i.value = ''; i.blur(); }
  document.body.classList.remove('rg-ouverte');
}

function initRecherche() {
  const bar = document.querySelector('.topbar'); if (!bar || $('#rg')) return;
  const w = document.createElement('div');
  w.className = 'rg';
  w.innerHTML = `<button class="rg-loupe" type="button" aria-label="Rechercher">🔍</button><input id="rg" type="search" autocomplete="off" placeholder="Rechercher un élève, tél, NEPH…  ( / )" aria-label="Rechercher"><div id="rg-res" class="rg-res" hidden></div>`;
  bar.insertBefore(w, $('#user-chip'));
  const inp = $('#rg', w);
  inp.addEventListener('input', afficherRecherche);
  inp.addEventListener('focus', () => { document.body.classList.add('rg-ouverte'); if (inp.value) afficherRecherche(); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!RG.res.length) return;
      RG.sel = (RG.sel + (e.key === 'ArrowDown' ? 1 : -1) + RG.res.length) % RG.res.length;
      $('#rg-res').innerHTML = RG.res.map(ligneResultat).join('');
    } else if (e.key === 'Enter') { e.preventDefault(); ouvrirResultat(RG.res[RG.sel]); } else if (e.key === 'Escape') fermerRecherche(true);
  });
  $('#rg-res', w).addEventListener('mousedown', (e) => e.preventDefault()); // garder le focus
  $('#rg-res', w).addEventListener('click', (e) => {
    const pl = e.target.closest('[data-rgplan]');
    if (pl) { fermerRecherche(true); if (typeof closeModal === 'function' && $('#modal-root').innerHTML) closeModal(); ACTIONS.planifierEleve({ id: pl.dataset.rgplan }); return; }
    if (e.target.closest('[data-rgact]')) { setTimeout(() => fermerRecherche(true), 50); return; } // appel / WhatsApp : le lien s'ouvre
    const b = e.target.closest('[data-rg]'); if (b) ouvrirResultat(RG.res[+b.dataset.rg]);
  });
  $('.rg-loupe', w).addEventListener('click', () => { document.body.classList.add('rg-ouverte'); inp.focus(); });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) fermerRecherche(false); }, 150));
  document.addEventListener('keydown', (e) => {
    const t = e.target; const tape = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (((e.key === '/' && !tape) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && !estMoniteur()) { e.preventDefault(); document.body.classList.add('rg-ouverte'); inp.focus(); inp.select(); }
  });
}
// visible pour la direction seulement (les moniteurs n'ont pas l'onglet Élèves)
function majRecherche() { const w = $('.topbar .rg'); if (w) w.hidden = estMoniteur(); }
