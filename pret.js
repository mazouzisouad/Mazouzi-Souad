// « Prêt dans combien de temps ? »
// 1) D'abord le livret d'apprentissage (trame Sécurité routière) noté au suivi des leçons :
//    ce qui reste à assimiler, à la vitesse où l'élève progresse (points gagnés par heure).
// 2) Sans livret rempli : les heures minimum (Paramètres) à son rythme de leçons.
const RYTHME_JOURS = 28;

// Épreuves déjà prises en charge ailleurs (prêts, repassage) : clés « eleveId|base »
function epreuvesSuivies() {
  const k = new Set();
  for (const r of pretsPourExamen()) k.add(r.eleve.id + '|' + r.base);
  for (const r of repassages()) k.add(r.eleve.id + '|' + baseDe(r.type));
  return k;
}

function estimationPret(eid, suivies = epreuvesSuivies()) {
  const e = byId('eleves', eid);
  if (!e || e.statut !== 'en_cours') return null;
  const admis = (b) => eleveSeances(eid).some((s) => s.type === 'exam_' + b && statutDe(s, eid) === 'admis');
  // plateau considéré comme acquis s'il est admis, ou si l'élève en est déjà à l'examen circulation
  // (blanc validé, inscrit, repassage) : cas d'un plateau passé avant Go Moto
  const enCirculation = suivies.has(eid + '|circulation') || eleveSeances(eid).some((s) => s.type === 'exam_circulation' && !s.annule);
  const base = !admis('plateau') && !enCirculation ? 'plateau' : !admis('circulation') ? 'circulation' : null;
  if (!base) return null;
  const ex = prochainExamen(eid, base);
  if (ex) return { base, etat: 'inscrit', exam: ex };
  if (suivies.has(eid + '|' + base)) return { base, etat: 'pret' };
  const auj = todayISO(), depuis = addDays(auj, -RYTHME_JOURS), jusqua = addDays(auj, RYTHME_JOURS);
  let faites = 0, prevues = 0, derniere = '', recentes = 0, avenir = 0;
  for (const s of eleveSeances(eid)) {
    if (s.annule || isExam(s.type)) continue;
    const p = s.eleves.find((q) => q.eleveId === eid);
    if (!p || ['absent', 'excuse'].includes(p.statut)) continue;
    const h = durP(s, p), futur = p.statut === 'prevu' && s.date >= auj;
    if (futur) { avenir += s.date <= jusqua ? h : 0; if (s.date > derniere) derniere = s.date; } else if (s.date >= depuis) recentes += h;
    if (baseDe(s.type) !== base) continue;
    if (futur) prevues += h; else faites += h;
  }
  const min = Number((DB.settings.heuresMinExamen || {})[base]) || 0;
  const reste = Math.max(0, min - faites - prevues);
  const rythme = Math.max(recentes, avenir) * 7 / RYTHME_JOURS; // heures par semaine
  const r = { base, etat: 'estime', faites, prevues, min, reste, rythme, source: 'heures' };
  const point = derniere > auj ? derniere : auj;
  const av = avancementTrame(eid, base);
  let besoin = reste;
  if (av.note) {
    Object.assign(r, { source: 'livret', pct: av.pct });
    if (av.acquis) return Object.assign(r, { etat: 'livret', date: auj });
    // ce qui reste à assimiler, à la vitesse où il progresse (les leçons déjà prévues comptent)
    const parHeure = vitesseTrame(eid, base, faites);
    if (parHeure > 0) besoin = Math.max(0, (av.max - av.pts) / parHeure - prevues);
    r.besoin = besoin;
  }
  if (besoin < 0.01) return Object.assign(r, { date: point });
  if (rythme < 0.25) return Object.assign(r, { etat: 'pause' });
  return Object.assign(r, { date: addDays(point, Math.ceil((besoin / rythme) * 7)) });
}

function delaiTexte(date) {
  const j = Math.round((parseISO(date) - parseISO(todayISO())) / 86400000);
  return j <= 3 ? 'cette semaine' : j < 10 ? 'dans 1 sem.' : j < 60 ? `dans ${Math.round(j / 7)} sem.` : `dans ${Math.round(j / 30)} mois`;
}
const dateCourte = (d) => parseISO(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// Case de la fiche élève
function tuilePret(e) {
  const r = estimationPret(e.id);
  if (!r || r.etat === 'inscrit') return '';
  const nom = r.base === 'plateau' ? 'plateau' : 'circulation';
  if (r.etat === 'pret') return `<div><span>🎯 Prêt ${nom}</span><strong style="color:var(--ok)">Oui ✅</strong></div>`;
  if (r.etat === 'livret') return `<div class="clickable" data-action="ongletFiche" data-o="suivi" title="Tout le livret ${nom} est assimilé : place à l'examen blanc"><span>🎯 Prêt ${nom}</span><strong style="color:var(--ok)">Livret acquis ✅</strong></div>`;
  const detail = `${r.source === 'livret' ? `Livret ${r.pct} % · ` : 'Livret pas encore rempli : estimation sur les heures · '}${fmtH(r.faites)} faite${r.faites > 1 ? 's' : ''}${r.prevues ? ` + ${fmtH(r.prevues)} prévue${r.prevues > 1 ? 's' : ''}` : ''} (minimum ${r.min} h) · rythme ${fmtH(r.rythme)} / semaine`;
  if (r.etat === 'pause') return `<div title="${esc(detail)}"><span>🎯 Prêt ${nom}</span><strong style="color:var(--warn)">? pas de leçon récente</strong></div>`;
  return `<div class="clickable" data-action="ongletFiche" data-o="suivi" title="${esc(detail)}"><span>🎯 Prêt ${nom}${r.source === 'livret' ? ` · livret ${r.pct} %` : ''}</span><strong>≈ ${delaiTexte(r.date)} <span class="muted small">(${dateCourte(r.date)})</span></strong></div>`;
}

// Onglet « Prêts pour l'examen » : ceux qui le seront bientôt, pour réserver des places
function bientotPrets() {
  const suivies = epreuvesSuivies(), limite = addDays(todayISO(), 42);
  return DB.eleves
    .filter((e) => e.statut === 'en_cours' && (!UI.filtreAgence || e.agenceId === UI.filtreAgence))
    .map((e) => ({ e, r: estimationPret(e.id, suivies) }))
    .filter((x) => x.r && ['estime', 'livret'].includes(x.r.etat) && x.r.date <= limite)
    .sort((a, b) => a.r.date.localeCompare(b.r.date));
}
function sectionBientotPrets() {
  const l = bientotPrets();
  if (!l.length) return '';
  const nb = (b) => l.filter((x) => x.r.base === b).length;
  return `<h3 class="bp-titre">⏳ Bientôt prêts <span class="muted small">· 6 prochaines semaines · ${['plateau', 'circulation'].filter(nb).map((b) => `${nb(b)} ${b}`).join(' · ')}</span></h3>
  <div class="table-wrap"><table>
    <thead><tr><th>Élève</th><th>Auto-école</th><th>Épreuve</th><th>Livret</th><th>Heures</th><th>Prêt vers</th></tr></thead>
    <tbody>${l.map(({ e, r }) => `<tr class="clickable" data-action="openFiche" data-id="${e.id}">
      <td><strong>${esc(e.nom.toUpperCase())}</strong> ${esc(e.prenom)}</td>
      <td>${agenceBadge(agenceDe(e))}</td>
      <td><span class="badge exam_${r.base}">${r.base === 'plateau' ? 'Plateau' : 'Circulation'}</span></td>
      <td>${r.source === 'livret' ? `<span class="tr-barre"><i style="width:${r.pct}%"></i></span> ${r.pct} %` : '<span class="muted small">pas rempli</span>'}</td>
      <td>${fmtH(r.faites + r.prevues)} / ${r.min} h <span class="muted small">· ${fmtH(r.rythme)}/sem.</span></td>
      <td>${r.etat === 'livret' ? '<b>Livret acquis ✅</b> <span class="muted small">examen blanc</span>' : `<b>${dateCourte(r.date)}</b> <span class="muted small">${delaiTexte(r.date)}</span>`}</td>
    </tr>`).join('')}</tbody></table></div>
  <p class="muted small" style="margin-top:6px">Estimation d'après le livret d'apprentissage noté au suivi de chaque leçon (ce qui reste à assimiler, à la vitesse où l'élève progresse), sinon d'après les heures minimum. Rythme : ses leçons des 4 dernières semaines.</p>`;
}
