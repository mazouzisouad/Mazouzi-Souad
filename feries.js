/* =====================================================================
   JOURS FÉRIÉS ET FERMETURES
   Grisés sur le planning ; impossible d'y poser une leçon par erreur.
   - Jours fériés français calculés tout seuls (Pâques, Ascension…),
     chacun peut être laissé ouvert dans Paramètres.
   - Fermetures de l'auto-école (vacances de Noël, pont…) : du … au …
   ===================================================================== */

// Dimanche de Pâques (algorithme de Meeus)
function paquesDe(an) {
  const a = an % 19, b = Math.floor(an / 100), c = an % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${an}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
}

const FERIES = [
  { cle: 'an', nom: 'Jour de l\'an', date: (an) => `${an}-01-01` },
  { cle: 'paques', nom: 'Lundi de Pâques', date: (an) => addDays(paquesDe(an), 1) },
  { cle: 'travail', nom: 'Fête du travail', date: (an) => `${an}-05-01` },
  { cle: 'victoire', nom: 'Victoire 1945', date: (an) => `${an}-05-08` },
  { cle: 'ascension', nom: 'Ascension', date: (an) => addDays(paquesDe(an), 39) },
  { cle: 'pentecote', nom: 'Lundi de Pentecôte', date: (an) => addDays(paquesDe(an), 50) },
  { cle: 'nationale', nom: 'Fête nationale', date: (an) => `${an}-07-14` },
  { cle: 'assomption', nom: 'Assomption', date: (an) => `${an}-08-15` },
  { cle: 'toussaint', nom: 'Toussaint', date: (an) => `${an}-11-01` },
  { cle: 'armistice', nom: 'Armistice 1918', date: (an) => `${an}-11-11` },
  { cle: 'noel', nom: 'Noël', date: (an) => `${an}-12-25` },
];

const reglesFermeture = () => Object.assign({ feries: true, ouverts: [], fermetures: [] }, DB.settings.fermeture);

const CACHE_FERIES = new Map();
function feriesDe(an) {
  if (!CACHE_FERIES.has(an)) CACHE_FERIES.set(an, new Map(FERIES.map((f) => [f.date(an), f])));
  return CACHE_FERIES.get(an);
}

// Fermé ce jour-là ? → { nom, ferie, id } ou null
function fermetureLe(date) {
  if (!date) return null;
  const r = reglesFermeture();
  const fx = r.fermetures.find((x) => x.du <= date && date <= (x.au || x.du));
  if (fx) return { nom: fx.nom || 'Fermeture', ferie: false, id: fx.id };
  if (r.feries) {
    const f = feriesDe(Number(date.slice(0, 4))).get(date);
    if (f && !r.ouverts.includes(f.cle)) return { nom: f.nom, ferie: true, cle: f.cle };
  }
  return null;
}

function messageFermeture(date, f) {
  return `Le ${fmtDate(date)}, l'auto-école est fermée (${f.nom}). Choisissez un autre jour, ou laissez ce jour ouvert dans Paramètres → Jours fériés et fermetures.`;
}

// Grand bloc gris sur toute la colonne du planning
function blocFermeture(c) {
  const f = fermetureLe(c.date);
  if (!f) return '';
  return `<div class="ag-ferme" title="${esc(f.nom)} : fermé"><span>${f.ferie ? '🎌' : '🔒'} ${esc(f.nom)}</span></div>`;
}

/* ---------- Paramètres ---------- */
function carteFermetures() {
  const r = reglesFermeture();
  const an = Number(todayISO().slice(0, 4));
  const prochains = (cle) => { const f = FERIES.find((x) => x.cle === cle); let d = f.date(an); if (d < todayISO()) d = f.date(an + 1); return d; };
  return `<div class="card">
    <h2>🎌 Jours fériés et fermetures</h2>
    <p class="muted small">Ces jours sont grisés sur le planning : on ne peut pas y poser de leçon par erreur.</p>
    <label class="row" style="gap:8px;margin:6px 0 10px"><input type="checkbox" style="width:auto" ${r.feries ? 'checked' : ''} data-on-change="ferFeries"> <b>Griser les jours fériés</b></label>
    ${r.feries ? `<div class="fer-liste">${FERIES.slice().sort((a, b) => prochains(a.cle).localeCompare(prochains(b.cle))).map((f) => {
      const ouvert = r.ouverts.includes(f.cle);
      return `<button type="button" class="fer-j ${ouvert ? 'ouvert' : ''}" data-action="ferOuvert" data-cle="${f.cle}" title="${ouvert ? 'Ouvert ce jour-là : toucher pour fermer' : 'Fermé : toucher si vous travaillez ce jour-là'}">
        <span>${esc(f.nom)}</span><small>${esc(fmtDayHead(prochains(f.cle)))}</small><b>${ouvert ? 'ouvert' : 'fermé'}</b></button>`;
    }).join('')}</div>
    <p class="small muted" style="margin-top:6px">Vous travaillez un jour férié (ex. lundi de Pentecôte) ? Touchez-le pour le passer en « ouvert ».</p>` : ''}
    <div class="lbl" style="margin:14px 0 6px">🔒 Fermetures de l'auto-école</div>
    ${r.fermetures.length ? `<div class="fer-fx">${r.fermetures.slice().sort((a, b) => a.du.localeCompare(b.du)).map((x) => `<div class="fer-f ${(x.au || x.du) < todayISO() ? 'passee' : ''}"><span><b>${esc(x.nom || 'Fermeture')}</b> · ${x.au && x.au !== x.du ? `du ${fmtDate(x.du)} au ${fmtDate(x.au)}` : `le ${fmtDate(x.du)}`}</span><button class="btn small ghost" data-action="ferSuppr" data-id="${x.id}" aria-label="Supprimer">🗑️</button></div>`).join('')}</div>` : '<p class="small muted" style="margin:0 0 6px">Aucune fermeture prévue.</p>'}
    <div class="fer-ajout">
      <label>Du<input type="date" id="fer-du"></label>
      <label>Au<input type="date" id="fer-au"></label>
      <label class="fer-nom">Motif<input id="fer-nom" placeholder="ex. Vacances de Noël"></label>
      <button class="btn" data-action="ferAjouter">+ Ajouter</button>
    </div>
  </div>`;
}

const FERIES_ACTIONS = {
  ferFeries(d, el) { DB.settings.fermeture = Object.assign(reglesFermeture(), { feries: el.checked }); save(); render(); },
  ferOuvert(d) {
    const r = reglesFermeture();
    r.ouverts = r.ouverts.includes(d.cle) ? r.ouverts.filter((x) => x !== d.cle) : r.ouverts.concat([d.cle]);
    DB.settings.fermeture = r; save(); render();
  },
  ferAjouter() {
    const du = $('#fer-du').value, au = $('#fer-au').value || du, nom = $('#fer-nom').value.trim();
    if (!du) return toast('Choisissez la date de début', true);
    if (au < du) return toast('La date de fin est avant le début', true);
    const r = reglesFermeture();
    r.fermetures = r.fermetures.concat([{ id: uid(), du, au, nom: nom || 'Fermeture' }]);
    DB.settings.fermeture = r; save(); render();
    const n = DB.seances.filter((s) => s.date >= du && s.date <= au && !s.annule).length;
    toast(n ? `🔒 Fermeture ajoutée · ⚠️ ${n} rendez-vous déjà prévu${n > 1 ? 's' : ''} ces jours-là : pensez à les déplacer` : '🔒 Fermeture ajoutée', !!n);
  },
  ferSuppr(d) {
    const r = reglesFermeture();
    r.fermetures = r.fermetures.filter((x) => x.id !== d.id);
    DB.settings.fermeture = r; save(); render();
  },
};
