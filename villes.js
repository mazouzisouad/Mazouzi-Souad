/* =====================================================================
   Code postal → ville, tout seul (fiche élève, auto-écoles, entreprise…)
   Source : la liste officielle des communes (geo.api.gouv.fr, service public
   gratuit). Seul le code postal est envoyé. Une seule commune : la ville se
   remplit ; plusieurs : on propose la liste sous le champ « Ville ».
   ===================================================================== */
'use strict';

const CACHE_VILLES_KEY = 'gomoto_villes_cp';
const villesCache = (() => { try { return JSON.parse(localStorage.getItem(CACHE_VILLES_KEY) || '{}'); } catch (e) { return {}; } })();

async function villesDuCodePostal(cp) {
  if (villesCache[cp]) return villesCache[cp];
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(cp)}&fields=nom&format=json`, { signal: ctl.signal });
    if (!r.ok) return [];
    const noms = [...new Set((await r.json()).map((c) => c.nom).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    if (noms.length) { villesCache[cp] = noms; try { localStorage.setItem(CACHE_VILLES_KEY, JSON.stringify(villesCache)); } catch (e) { /* */ } }
    return noms;
  } catch (e) { return []; } finally { clearTimeout(t); }
}

// le champ « Ville » qui va avec ce code postal (même formulaire / même bloc)
function champVille(cpInput) {
  const zone = cpInput.closest('form, .form-grid, .modal-body, .card') || document;
  return zone.querySelector('input[name="ville"]');
}

document.addEventListener('input', async (ev) => {
  const el = ev.target;
  if (!(el instanceof HTMLInputElement) || el.name !== 'cp') return;
  const cp = el.value.replace(/\s/g, '');
  if (!/^\d{5}$/.test(cp)) return;
  const v = champVille(el); if (!v) return;
  const noms = await villesDuCodePostal(cp);
  if (el.value.replace(/\s/g, '') !== cp || !noms.length) return; // tapé autre chose entre-temps
  // liste de choix sous « Ville »
  let dl = document.getElementById('dl-villes');
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'dl-villes'; document.body.appendChild(dl); }
  dl.innerHTML = noms.map((n) => `<option value="${esc(n)}"></option>`).join('');
  v.setAttribute('list', 'dl-villes');
  const auto = !v.value.trim() || v.dataset.auto === '1' || !noms.some((n) => nrmTxt(n) === nrmTxt(v.value));
  if (!auto) return;
  if (noms.length === 1) {
    v.value = noms[0]; v.dataset.auto = '1';
    v.dispatchEvent(new Event('input', { bubbles: true })); v.dispatchEvent(new Event('change', { bubbles: true }));
    v.classList.add('ville-auto'); setTimeout(() => v.classList.remove('ville-auto'), 1200);
  } else {
    v.value = ''; v.dataset.auto = '1';
    v.placeholder = `${noms.length} communes : choisissez…`;
    v.focus();
    if (typeof v.showPicker === 'function') { try { v.showPicker(); } catch (e) { /* */ } }
  }
});
// la ville tapée à la main n'est plus remplacée
document.addEventListener('input', (ev) => { const el = ev.target; if (el instanceof HTMLInputElement && el.name === 'ville' && ev.isTrusted) el.dataset.auto = ''; });
