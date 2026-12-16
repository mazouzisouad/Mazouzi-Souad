/* =====================================================================
   LE POINT DE LA SEMAINE — le tableau du lundi matin (onglet Récap)
   Heures de la semaine, argent encaissé, examens à venir, élèves à relancer, impayés.
   ===================================================================== */
'use strict';

const UI_SEM = { lundi: '' };
const JOURS_SANS_LECON = 15;

const segRecap = (v) => `<div class="seg rcp-vue"><button class="${v === 'semaine' ? 'on' : ''}" data-action="recapVue" data-v="semaine">📋 La semaine</button><button class="${v === 'mois' ? 'on' : ''}" data-action="recapVue" data-v="mois">📊 Le mois</button></div>`;

// élèves en formation qui ne conduisent plus : dernière leçon il y a plus de 15 jours et rien de prévu
function elevesARelancer() {
  const auj = todayISO(), lim = addDays(auj, -JOURS_SANS_LECON);
  const out = [];
  for (const e of DB.eleves) {
    if (e.statut !== 'en_cours' || !actifDepuis(e)) continue;
    const ss = eleveSeances(e.id).filter((s) => !s.annule && s.eleves.some((q) => q.eleveId === e.id && q.statut !== 'excuse'));
    if (ss.some((s) => s.date >= auj)) continue;
    const der = ss.filter((s) => s.date < auj).pop();
    if (der ? der.date > lim : (e.inscription || '') > lim) continue;
    out.push({ e, der, jours: Math.round((parseISO(auj) - parseISO(der ? der.date : (e.inscription || auj))) / 86400000) });
  }
  return out.sort((a, b) => a.jours - b.jours);
}

function viewSemaine() {
  const lundi = UI_SEM.lundi || mondayOf(todayISO());
  const dimanche = addDays(lundi, 6), auj = todayISO();
  const okAg = (e) => !UI.filtreAgence || (e && e.agenceId === UI.filtreAgence);
  const sem = DB.seances.filter((s) => s.date >= lundi && s.date <= dimanche && !s.annule && !isExam(s.type) && (!s.eleves.length || s.eleves.some((p) => p.statut !== 'excuse')));

  // heures par moniteur (leçons en même temps comptées une fois)
  const mons = DB.moniteurs.map((m) => {
    const ss = sem.filter((s) => s.moniteurId === m.id);
    const faites = heuresReelles(ss.filter((s) => s.date < auj || (s.date === auj && s.fin <= new Date().toTimeString().slice(0, 5))));
    const total = heuresReelles(ss);
    return { m, faites, total, prevues: Math.max(0, total - faites) };
  }).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
  const totH = mons.reduce((t, x) => t + x.total, 0), maxH = Math.max(1, ...mons.map((x) => x.total));
  const nbLecons = sem.reduce((t, s) => t + s.eleves.filter((p) => p.statut !== 'excuse').length, 0);

  // argent encaissé dans la semaine
  const pay = DB.paiements.filter((p) => p.date >= lundi && p.date <= dimanche && !p.reprise && okAg(byId('eleves', p.eleveId)));
  const enc = pay.reduce((t, p) => t + Number(p.montant || 0), 0);
  const parMode = {}; for (const p of pay) parMode[p.mode || 'Autre'] = (parMode[p.mode || 'Autre'] || 0) + Number(p.montant || 0);
  const encPrec = DB.paiements.filter((p) => p.date >= addDays(lundi, -7) && p.date < lundi && !p.reprise && okAg(byId('eleves', p.eleveId))).reduce((t, p) => t + Number(p.montant || 0), 0);

  // examens dans les 15 prochains jours
  const exams = DB.seances.filter((s) => isExam(s.type) && !s.annule && s.date >= auj && s.date <= addDays(auj, 14)).sort((a, b) => (a.date + a.debut).localeCompare(b.date + b.debut));

  const relancer = elevesARelancer().filter((x) => okAg(x.e));
  const impayes = DB.eleves.filter((e) => okAg(e) && actifDepuis(e)).map((e) => ({ e, c: compteEleve(e.id) })).filter((x) => x.c.nonPayeFait > 0.005).sort((a, b) => b.c.nonPayeFait - a.c.nonPayeFait);
  const totImp = impayes.reduce((t, x) => t + x.c.nonPayeFait, 0);
  const nouveaux = DB.eleves.filter((e) => okAg(e) && e.inscription >= lundi && e.inscription <= dimanche);
  const titre = `du ${parseISO(lundi).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} au ${parseISO(dimanche).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
  const tel = (e) => (e.tel ? `<a class="btn small" href="tel:${esc(e.tel.replace(/\s/g, ''))}" title="Appeler">📞</a>` : '');

  return `
  <div class="toolbar">
    <h1>📋 Le point de la semaine</h1>
    ${segRecap('semaine')}
    <div class="rcp-mois"><button data-action="semDecale" data-d="-7" aria-label="Semaine précédente">◀</button><span class="sem-titre">${esc(titre)}</span><button data-action="semDecale" data-d="7" aria-label="Semaine suivante">▶</button></div>
    ${lundi !== mondayOf(auj) ? '<button class="btn small" data-action="semDecale" data-d="0">Cette semaine</button>' : ''}
    <div class="spacer"></div>
    ${agenceSelect(UI.filtreAgence, 'filtreAgence')}
  </div>

  <div class="rcp-heros">
    <div class="rcp-hero h1"><div class="ic">⏱️</div><div class="v">${fmtH(totH)}</div><div class="l">de conduite</div><div class="s">${nbLecons} élève${nbLecons > 1 ? 's' : ''} en leçon</div></div>
    <div class="rcp-hero h3"><div class="ic">💰</div><div class="v">${eur(enc)}</div><div class="l">encaissés</div><div class="s">${encPrec ? `semaine d'avant : ${eur(encPrec)}` : Object.entries(parMode).map(([k, v]) => `${esc(k)} ${eur(v)}`).join(' · ') || 'aucun paiement'}</div></div>
    <div class="rcp-hero h4"><div class="ic">🎓</div><div class="v">${exams.reduce((t, s) => t + s.eleves.length, 0)}</div><div class="l">à l'examen (15 jours)</div><div class="s">${exams.length} examen${exams.length > 1 ? 's' : ''}</div></div>
    <div class="rcp-hero h2"><div class="ic">⚠️</div><div class="v">${eur(totImp)}</div><div class="l">de leçons faites non payées</div><div class="s">${impayes.length} élève${impayes.length > 1 ? 's' : ''}${nouveaux.length ? ` · ${nouveaux.length} nouvel inscrit${nouveaux.length > 1 ? 's' : ''}` : ''}</div></div>
  </div>

  <div class="grid cols-2 sem-grille">
    <div class="card"><h2>👨‍🏫 Heures par moniteur</h2>
      ${mons.length ? mons.map((x) => `<div class="sem-bar" style="--c:${esc(x.m.couleur || '#f97316')}">
        <span class="sem-nom">${esc(moniteurNom(x.m))}</span>
        <span class="sem-piste"><b style="width:${(x.faites / maxH) * 100}%"></b><i style="width:${(x.prevues / maxH) * 100}%"></i></span>
        <span class="sem-h">${fmtH(x.total)}</span></div>`).join('') + '<p class="small muted" style="margin:6px 0 0">Plein : faites · hachuré : à venir</p>' : '<p class="muted">Aucune leçon cette semaine.</p>'}
    </div>

    <div class="card"><h2>🎓 Examens à venir <span class="small muted">15 jours</span></h2>
      ${exams.length ? exams.map((s) => `<div class="sem-ex clickable" data-action="semExam" data-id="${s.id}">
        <div class="sem-ex-d"><b>${parseISO(s.date).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</b><span>${s.debut}</span></div>
        <div><span class="badge ${s.type}">${TYPES[s.type].short}</span>${s.lieu ? ` <span class="small muted">📍 ${esc(s.lieu)}</span>` : ''}
          <div class="sem-ex-el">${s.eleves.map((p) => { const e = byId('eleves', p.eleveId); return `<span>${esc(eleveCourt(e) || eleveNom(e))} ${alerteHeures(p.eleveId, s)} ${alertePaiementExamen(p.eleveId, s.type)}</span>`; }).join('') || '<span class="muted small">aucun élève placé</span>'}</div></div></div>`).join('') : '<p class="muted">Aucun examen dans les 15 jours.</p>'}
    </div>

    <div class="card"><h2>📵 À relancer <span class="small muted">plus de ${JOURS_SANS_LECON} jours sans leçon, rien de prévu</span> ${relancer.length ? `<span class="count">${relancer.length}</span>` : ''}</h2>
      ${relancer.length ? `<div class="sem-liste">${relancer.slice(0, 12).map((x) => `<div class="sem-l">
        <span class="clickable" data-action="openFiche" data-id="${x.e.id}"><b>${esc(eleveNom(x.e))}</b> ${agenceBadge(agenceDe(x.e))}</span>
        <span class="small muted">${x.der ? `dernière leçon il y a ${x.jours} j` : `inscrit il y a ${x.jours} j, jamais conduit`}</span>
        <span class="sem-act">${tel(x.e)}<button class="btn small" data-action="planifierEleve" data-id="${x.e.id}">📅</button></span></div>`).join('')}${relancer.length > 12 ? `<p class="small muted">+ ${relancer.length - 12} autres</p>` : ''}</div>` : '<p class="muted">Tout le monde conduit 👍</p>'}
    </div>

    <div class="card"><h2>💶 Leçons faites non payées ${impayes.length ? `<span class="count">${impayes.length}</span>` : ''}</h2>
      ${impayes.length ? `<div class="sem-liste">${impayes.slice(0, 12).map((x) => `<div class="sem-l">
        <span class="clickable" data-action="openFicheCompte" data-id="${x.e.id}"><b>${esc(eleveNom(x.e))}</b> ${agenceBadge(agenceDe(x.e))}</span>
        <b class="txt-bad">${eur(x.c.nonPayeFait)}</b>
        <span class="sem-act">${tel(x.e)}<button class="btn small" data-action="encaisserCompte" data-id="${x.e.id}" data-montant="${x.c.nonPayeFait}">💶</button></span></div>`).join('')}${impayes.length > 12 ? `<p class="small muted">+ ${impayes.length - 12} autres</p>` : ''}</div>` : '<p class="muted">Tout est payé 👍</p>'}
    </div>
  </div>`;
}

// bandeau du lundi sur le planning (direction)
function bandeauSemaine() {
  if (estMoniteur() || new Date().getDay() !== 1) return '';
  try { if (localStorage.getItem('gomoto_sem_vu') === todayISO()) return ''; } catch (e) { /* */ }
  return `<div class="alert info row between" style="margin-bottom:10px"><span>📋 <b>C'est lundi :</b> le point de la semaine est prêt (heures, encaissements, examens, élèves à relancer).</span>
    <span class="row" style="gap:6px"><button class="btn small primary" data-action="voirSemaine">Voir</button><button class="btn small ghost" data-action="semVu" title="Masquer pour aujourd'hui">✕</button></span></div>`;
}

const SEMAINE_ACTIONS = {
  recapVue(d) { UI_RECAP.vue = d.v; try { localStorage.setItem('gomoto_recap_vue', d.v); } catch (e) { /* */ } render(); },
  semDecale(d) { const n = Number(d.d); UI_SEM.lundi = n ? addDays(UI_SEM.lundi || mondayOf(todayISO()), n) : ''; render(); },
  semExam(d) { const s = byId('seances', d.id); if (s) openSeance(s); },
  voirSemaine() { try { localStorage.setItem('gomoto_sem_vu', todayISO()); } catch (e) { /* */ } UI_RECAP.vue = 'semaine'; UI_SEM.lundi = ''; go('recap'); },
  semVu() { try { localStorage.setItem('gomoto_sem_vu', todayISO()); } catch (e) { /* */ } render(); },
};
