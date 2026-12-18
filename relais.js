// Passage de relais : quand un moniteur a un élève pour la 1re fois,
// un résumé en 3 lignes (livret, post-it, dernier commentaire du suivi).

// 1re leçon de cet élève avec ce moniteur, alors qu'il a déjà roulé avec un autre
function premiereAvec(s, eid) {
  if (!s || isExam(s.type) || s.annule) return false;
  const avant = eleveSeances(eid).filter((x) => !x.annule && !isExam(x.type) && debutDe(x) < debutDe(s)
    && x.eleves.some((q) => q.eleveId === eid && q.statut !== 'excuse'));
  return avant.length > 0 && !avant.some((x) => x.moniteurId === s.moniteurId);
}

function relaisHtml(s, eid, { postit = true } = {}) {
  if (!premiereAvec(s, eid)) return '';
  const e = byId('eleves', eid);
  const base = baseDe(s.type), etat = trameEtat(eid), av = avancementTrame(eid, base, etat);
  const enCours = itemsTrame(base).filter((k) => etat[k] === 1 || etat[k] === 2).map((k) => ITEM_TRAME[k].t);
  const heures = eleveSeances(eid).filter((x) => !x.annule && !isExam(x.type) && baseDe(x.type) === base && debutDe(x) < debutDe(s))
    .reduce((t, x) => { const p = x.eleves.find((q) => q.eleveId === eid); return t + (p && !['absent', 'excuse'].includes(p.statut) ? durP(x, p) : 0); }, 0);
  const dernier = suiviOrdonne(eid).filter((x) => x.texte || x.avis).pop();
  const lignes = [
    `📘 ${av.note ? `Livret ${base} <b>${av.pct} %</b>${enCours.length ? ` · en cours : ${esc(enCours.slice(0, 3).join(', '))}` : ''}` : `${fmtH(heures)} de ${base} déjà faite${heures > 1 ? 's' : ''} · livret pas encore noté`}`,
    postit && e?.postit ? `📌 ${esc(e.postit)}` : '',
    dernier ? `💬 <span class="muted">${fmtDate(dernier.date)} · ${esc(nomAuteur(dernier))} :</span> ${dernier.avis && AVIS[dernier.avis] ? AVIS[dernier.avis].emoji + ' ' : ''}${esc((dernier.texte || AVIS[dernier.avis]?.label || '').slice(0, 110))}${(dernier.texte || '').length > 110 ? '…' : ''}` : '',
  ].filter(Boolean);
  return `<div class="relais"><div class="relais-t">🔄 1re leçon avec ${esc(moniteurNom(byId('moniteurs', s.moniteurId)))}</div>${lignes.map((l) => `<div>${l}</div>`).join('')}</div>`;
}
