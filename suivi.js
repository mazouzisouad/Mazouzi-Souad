/* =====================================================================
   FICHE DE SUIVI — commentaires pédagogiques par élève
   Après une leçon : un avis en 1 clic (😊 / 😐 / 😟), les points travaillés
   (cases à cocher) et un commentaire libre. Historique sur la fiche élève,
   visible par la direction et les moniteurs.
   ===================================================================== */
'use strict';

const AVIS = {
  bien: { label: 'Bien', emoji: '😊', cls: 'ok' },
  moyen: { label: 'Moyen', emoji: '😐', cls: 'warn' },
  arevoir: { label: 'À revoir', emoji: '😟', cls: 'bad' },
};
const POINTS_TRAVAILLES = {
  plateau: ['Équipement / vérifications', 'Déplacement sans moteur', 'Maniabilité lente', 'Maniabilité rapide', 'Freinage', 'Évitement', 'Slalom', 'Huit'],
  circulation: ['Installation / départ', 'Regards / contrôles', 'Positionnement', 'Intersections / priorités', 'Insertion', 'Dépassement', 'Virages', 'Autonomie / itinéraire'],
};
// Où l'élève a raté l'examen (à cocher)
const POINTS_ECHEC = {
  plateau: ['Interrogation orale / fiche', 'Équipement', 'Maniabilité moteur arrêté', 'Parcours lent (slalom, huit)', 'Parcours rapide (freinage)', 'Parcours rapide (évitement)', 'Chute / pied à terre', 'Stress', 'Autre'],
  circulation: ['Interrogation orale', 'Intersections / priorités', 'Feu / stop / signalisation', 'Vitesse', 'Positionnement / ligne franchie', 'Contrôles / regards', 'Insertion / changement de direction', 'Dépassement', "Intervention de l'inspecteur", 'Stress', 'Autre'],
};
const RES_EXAM = {
  prevu: ['📅 Prévu', ''], admis: ['✅ Admis', 'ok'], ajourne: ['❌ Ajourné', 'bad'], absent: ['🚷 Absent', 'bad'], nonexam: ['⛔ Non examinable', 'bad'], annule: ['🚫 Annulé (préfecture)', 'warn'],
};
// Tous les passages de l'élève, avec le résultat et où il a raté
function examensSuivi(eid) {
  const list = eleveSeances(eid).filter((s) => isExam(s.type));
  if (!list.length) return '';
  const nPassage = { plateau: 0, circulation: 0 };
  const lignes = list.map((s) => {
    const p = s.eleves.find((x) => x.eleveId === eid);
    const base = baseDe(s.type);
    const res = s.annule && p.statut === 'prevu' ? 'annule' : p.statut;
    if (!s.annule && res !== 'prevu') nPassage[base]++;
    const num = !s.annule && res !== 'prevu' ? nPassage[base] : null;
    const rate = ['ajourne', 'absent', 'nonexam'].includes(res);
    const ec = p.echec || {};
    const peut = !estMoniteur() || seanceAMoi(s);
    return { s, p, base, res, num, rate, ec, peut };
  }).reverse();
  return `<div class="ex-suivi">
    <h3 style="margin:0 0 6px">🎓 Examens</h3>
    ${lignes.map((l) => `<div class="ex-l ${RES_EXAM[l.res]?.[1] || ''}">
      <div class="ex-tete"><span class="badge exam_${l.base}">${l.base === 'plateau' ? 'Plateau' : 'Circulation'}</span>
        <b>${esc(fmtDayLong(l.s.date))}</b> à ${l.s.debut}
        <span class="badge ${RES_EXAM[l.res]?.[1] || ''}">${RES_EXAM[l.res]?.[0] || esc(l.res)}</span>
        ${l.num ? `<span class="muted small">${ordinal(l.num)} passage</span>` : ''}</div>
      <div class="small muted">${l.s.lieu ? `📍 ${esc(l.s.lieu)} · ` : ''}🏍️ ${esc(moniteurNom(byId('moniteurs', l.s.moniteurId)))}${l.s.annule ? ` · annulé le ${fmtDate(l.s.annule.le || l.s.date)}` : ''}</div>
      ${l.rate ? `<div class="ex-echec">
        ${l.ec.points?.length || l.ec.texte ? `<div><b>Où il a raté :</b> ${(l.ec.points || []).map((x) => `<span class="badge bad">${esc(x)}</span>`).join(' ')}${l.ec.texte ? `<div class="suivi-texte-lu">${esc(l.ec.texte).replace(/\n/g, '<br>')}</div>` : ''}</div>` : '<span class="small txt-bad">Où a-t-il raté ? Pas encore noté.</span>'}
        ${l.peut ? `<button class="btn small" data-action="noterEchec" data-id="${l.s.id}" data-eleve="${eid}">✏️ ${l.ec.points?.length || l.ec.texte ? 'Modifier' : 'Noter où il a raté'}</button>` : ''}
      </div>` : ''}
    </div>`).join('')}
  </div>`;
}
function openEchec(seanceId, eleveId) {
  const s = byId('seances', seanceId); const p = s && s.eleves.find((x) => x.eleveId === eleveId);
  if (!p) return;
  const base = baseDe(s.type); const ec = p.echec || {}; const coches = new Set(ec.points || []);
  openModal({
    title: `❌ Examen ${base} du ${fmtDate(s.date)} — ${esc(eleveNom(byId('eleves', eleveId)))}`,
    body: `<div class="lbl" style="margin-top:0">Où a-t-il raté ?</div>
      <div class="tags-choix" id="echec-points">${POINTS_ECHEC[base].map((x) => `<button class="tag-btn ${coches.has(x) ? 'on' : ''}" data-action="suiviTag" data-p="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <textarea id="echec-texte" placeholder="Ce qui s'est passé : à quel moment, quelle faute, ce que l'inspecteur a dit, ce qu'il faut retravailler…">${esc(ec.texte || '')}</textarea>`,
    foot: `<button class="btn" data-action="echecRetour" data-eleve="${eleveId}">Annuler</button><button class="btn primary" data-action="enregistrerEchec" data-id="${seanceId}" data-eleve="${eleveId}">Enregistrer</button>`,
  });
}
// petit résumé pour les listes (repassage) : « ❌ Parcours lent · Stress »
function resumeEchec(s, eleveId) {
  if (!s) return '';
  const aEchec = (x) => { const p = x.eleves.find((y) => y.eleveId === eleveId); return p && p.echec && (p.echec.points?.length || p.echec.texte) ? p.echec : null; };
  // le dernier examen raté noté (même épreuve), au plus tard ce jour-là (ex : annulé après un échec)
  const src = [...eleveSeances(eleveId)].reverse().find((x) => x.type === s.type && x.date <= s.date && aEchec(x));
  if (!src) return '';
  const ec = aEchec(src);
  return `<div class="small txt-bad" title="${esc(ec.texte || '')}">❌ ${src !== s ? `${fmtDate(src.date)} : ` : ''}${esc((ec.points || []).join(' · ') || ec.texte.slice(0, 60))}</div>`;
}

const typeBase = (type) => (String(type || '').includes('plateau') ? 'plateau' : 'circulation');

function suiviDe(eleveId) {
  return (DB.suivi || []).filter((x) => x.eleveId === eleveId).sort((a, b) => (b.date + (b.creeLe || '')).localeCompare(a.date + (a.creeLe || '')));
}
function auteurActuel() {
  if (Cloud.user) return (Cloud.user.email || '').toLowerCase();
  return 'local';
}
function nomAuteur(x) {
  if (x.moniteurId && byId('moniteurs', x.moniteurId)) return moniteurNom(byId('moniteurs', x.moniteurId));
  return x.auteurNom || 'Direction';
}
const peutModifier = (x) => !Cloud.enabled || Cloud.role === 'admin' || x.auteur === auteurActuel();

// Formulaire (nouvel avis ou modification)
function formSuivi({ eleveId, seance, existant }) {
  const type = typeBase(existant?.type || seance?.type || baseEnCours(eleveId));
  const etatBase = trameEtat(eleveId, existant?.id);
  const choix = Object.assign({}, etatBase, existant?.trame || {});
  return `
    <div class="suivi-form" data-eleve="${eleveId}" data-seance="${seance?.id || existant?.seanceId || ''}" data-id="${existant?.id || ''}" data-type="${type}">
      <div class="lbl" style="margin-top:0">Comment ça s'est passé ?</div>
      <div class="avis-choix">
        ${Object.entries(AVIS).map(([k, a]) => `<button class="avis-btn ${existant?.avis === k ? 'on' : ''}" data-action="suiviAvis" data-k="${k}">${a.emoji}<span>${a.label}</span></button>`).join('')}
      </div>
      <div class="row between" style="margin-top:10px">
        <div class="lbl" style="margin:0">📘 Livret : où en est-il ? <span class="muted small" style="font-weight:400">(un appui = abordé → traité → assimilé)</span></div>
        <div class="seg small-seg">
          <button class="${type === 'plateau' ? 'on' : ''}" data-action="suiviType" data-t="plateau">Plateau</button>
          <button class="${type === 'circulation' ? 'on' : ''}" data-action="suiviType" data-t="circulation">Circulation</button>
        </div>
      </div>
      <div class="trame-choix">${trameChoix(type, etatBase, choix)}</div>
      <textarea class="suivi-texte" placeholder="Commentaire (facultatif) : ce qui va bien, ce qu'il faut retravailler, objectif de la prochaine leçon…">${esc(existant?.texte || '')}</textarea>
      <div class="row" style="justify-content:flex-end;margin-top:8px">
        ${existant ? '<button class="btn" data-action="suiviAnnulerEdit">Annuler</button>' : ''}
        <button class="btn primary" data-action="suiviSave">${existant ? 'Enregistrer' : '＋ Ajouter au suivi'}</button>
      </div>
    </div>`;
}

function historiqueSuivi(eleveId) {
  const list = suiviDe(eleveId);
  if (!list.length) return '<p class="muted small">Aucun commentaire pour l\'instant.</p>';
  return `<div class="suivi-liste">${list.map((x) => {
    const a = AVIS[x.avis];
    return `<div class="suivi-item ${a ? a.cls : ''}">
      <div class="row between">
        <div><strong>${a ? a.emoji + ' ' + a.label : '📝 Note'}</strong>
          <span class="muted small">· ${fmtDate(x.date)} · ${esc(nomAuteur(x))}${x.type ? ' · ' + (x.type === 'plateau' ? 'Plateau' : 'Circulation') : ''}</span></div>
        ${peutModifier(x) ? `<div class="row" style="gap:2px"><button class="btn small ghost" data-action="suiviEdit" data-id="${x.id}" title="Modifier">✏️</button><button class="btn small ghost" data-action="suiviDelete" data-id="${x.id}" title="Supprimer">🗑️</button></div>` : ''}
      </div>
      ${trameHistorique(x)}
      ${x.points?.length ? `<div class="suivi-tags">${x.points.map((p) => `<span class="badge">${esc(p)}</span>`).join('')}</div>` : ''}
      ${x.texte ? `<div class="suivi-texte-lu">${esc(x.texte).replace(/\n/g, '<br>')}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}

// Onglet « Suivi » de la fiche élève (direction)
function viewSuiviEleve(eid) {
  return `${trameEleve(eid)}${examensSuivi(eid)}<div class="card" style="background:#f8fafc;margin-bottom:12px">${formSuivi({ eleveId: eid })}</div>
    <div id="suivi-historique">${historiqueSuivi(eid)}</div>`;
}

// Fenêtre de suivi (depuis une séance du planning, pour la direction et les moniteurs)
let suiviRetour = null;
function openSuivi(eleveId, seanceId, retour) {
  suiviRetour = retour || null;
  const e = byId('eleves', eleveId);
  const s = seanceId ? byId('seances', seanceId) : null;
  const dejaFait = s ? (DB.suivi || []).find((x) => x.seanceId === s.id && x.eleveId === eleveId && x.auteur === auteurActuel()) : null;
  openModal({
    title: `📋 Suivi — ${esc(eleveNom(e))}`,
    wide: true,
    body: `
      ${s ? `<p class="muted small">Leçon du ${fmtDate(s.date)} à ${s.debut} · ${TYPES[s.type].label}</p>` : ''}
      ${formSuivi({ eleveId, seance: s, existant: dejaFait })}
      ${examensSuivi(eleveId) ? `<hr>${examensSuivi(eleveId)}` : ''}
      <hr>
      <h3>Historique</h3>
      <div id="suivi-historique">${historiqueSuivi(eleveId)}</div>`,
    foot: `${suiviRetour ? '<div class="left"><button class="btn" data-action="suiviRetour">◀ Retour à la leçon</button></div>' : ''}<button class="btn" data-action="closeModal">Fermer</button>`,
  });
}

function rafraichirSuivi(eleveId) {
  // Fenêtre de suivi ouverte : on la réaffiche ; sinon la fiche élève
  if ($('#modal-root').innerHTML && $('#modal-root .suivi-form')) {
    const f = $('#modal-root .suivi-form');
    openSuivi(eleveId, f.dataset.seance || null, suiviRetour);
  } else render();
}

const UI_ECHEC = { modal: false };
const SUIVI_ACTIONS = {
  openSuivi(d, el, ev) {
    ev.stopPropagation();
    const retour = d.seance ? () => { const s = byId('seances', d.seance); if (s) (estMoniteur() ? openSeanceMoniteur(s) : openSeance(s)); } : null;
    openSuivi(d.eleve, d.seance || null, retour);
  },
  noterEchec(d) { UI_ECHEC.modal = !!$('#modal-root .suivi-form'); openEchec(d.id, d.eleve); },
  echecRetour(d) { if (UI_ECHEC.modal) openSuivi(d.eleve, null, suiviRetour); else closeModal(); },
  enregistrerEchec(d) {
    const s = byId('seances', d.id); const p = s && s.eleves.find((x) => x.eleveId === d.eleve);
    if (!p) return closeModal();
    if (estMoniteur() && !seanceAMoi(s)) return closeModal();
    const points = $$('#echec-points .tag-btn.on').map((b) => b.dataset.p);
    const texte = $('#echec-texte').value.trim();
    if (points.length || texte) p.echec = { points, texte, le: todayISO() }; else delete p.echec;
    save(); toast('Noté ✅');
    if (UI_ECHEC.modal) openSuivi(d.eleve, null, suiviRetour); else { closeModal(); render(); }
  },
  suiviRetour() { const r = suiviRetour; suiviRetour = null; if (r) r(); else closeModal(); },
  suiviAvis(d, el) {
    const box = el.closest('.suivi-form');
    $$('.avis-btn', box).forEach((b) => b.classList.toggle('on', b === el && !el.classList.contains('on')));
  },
  suiviTag(d, el) { el.classList.toggle('on'); },
  suiviType(d, el) {
    const box = el.closest('.suivi-form');
    box.dataset.type = d.t;
    $$('.small-seg button', box).forEach((b) => b.classList.toggle('on', b === el));
    const choix = Object.assign(box._trame || {}, choixTrameDe(box)); box._trame = choix;
    $('.trame-choix', box).innerHTML = trameChoix(d.t, trameEtat(box.dataset.eleve, box.dataset.id || undefined), choix);
  },
  suiviSave(d, el) {
    const box = el.closest('.suivi-form');
    const avis = $('.avis-btn.on', box)?.dataset.k || '';
    const base = trameEtat(box.dataset.eleve, box.dataset.id || undefined);
    const tous = Object.assign({}, box._trame || {}, choixTrameDe(box));
    const trame = Object.fromEntries(Object.entries(tous).filter(([k, n]) => n !== (base[k] || 0)));
    const texte = $('.suivi-texte', box).value.trim();
    if (!avis && !Object.keys(trame).length && !texte) return toast('Choisissez un avis, avancez un point du livret ou écrivez un commentaire', true);
    const eleveId = box.dataset.eleve;
    const s = box.dataset.seance ? byId('seances', box.dataset.seance) : null;
    DB.suivi = DB.suivi || [];
    let x = box.dataset.id ? DB.suivi.find((y) => y.id === box.dataset.id) : null;
    if (!x) {
      x = {
        id: uid(), eleveId, seanceId: s?.id || '', date: s?.date || todayISO(),
        auteur: auteurActuel(), creeLe: new Date().toISOString(),
        moniteurId: estMoniteur() ? Cloud.monId : (s?.moniteurId && !Cloud.enabled ? s.moniteurId : ''),
        auteurNom: estMoniteur() ? '' : 'Direction',
      };
      DB.suivi.push(x);
    }
    Object.assign(x, { avis, texte, type: box.dataset.type });
    if (Object.keys(trame).length) x.trame = trame; else delete x.trame;
    save();
    toast('Ajouté au suivi ✅');
    rafraichirSuivi(eleveId);
  },
  suiviEdit(d) {
    const x = DB.suivi.find((y) => y.id === d.id);
    const box = $('.suivi-form');
    if (!x || !box) return;
    box.outerHTML = formSuivi({ eleveId: x.eleveId, existant: x });
    $('.suivi-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
  suiviAnnulerEdit(d, el) { rafraichirSuivi(el.closest('.suivi-form').dataset.eleve); },
  suiviDelete(d) {
    const x = DB.suivi.find((y) => y.id === d.id);
    if (!x || !confirm('Supprimer ce commentaire de suivi ?')) return;
    DB.suivi = DB.suivi.filter((y) => y.id !== d.id);
    save();
    rafraichirSuivi(x.eleveId);
  },
};
